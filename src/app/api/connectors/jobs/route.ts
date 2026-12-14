import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { JobSource, Prisma, WorkplaceType } from "@prisma/client";
import { isWithinRadiusKm } from "@/lib/geo/geocoding";
import { calculateBlendedScore, type ScoreBreakdown } from "@/lib/scoring/blended-sort";
import {
  createCompatibilityScorer,
  discoverFit,
  meetsFitThreshold,
  type DiscoverCompatibility,
  type FitStatus,
} from "@/lib/scoring/compatibility-engine";
import { computeIngestedJobEnrichment } from "@/lib/connectors/enrichment";
import {
  ParsedIngestedRequirementsSchema,
  type ParsedIngestedRequirements,
} from "@/lib/jd-parser/types";
import { getRequestUserId } from "@/lib/security/auth-request";
import { jobMaxAgeDays } from "@/lib/jobs/expiry";
import { collapseDuplicateIngestedJobs, matchesCuratedCompany } from "@/lib/jobs/posting-identity";
import { loadScoringEvidence } from "@/lib/scoring/user-evidence";

export const dynamic = "force-dynamic";

const CANDIDATE_LIMIT = 500;

function positiveInteger(value: string | null, fallback: number) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

export interface ScoredIngestedJob {
  id: string;
  externalId: string;
  source: string;
  companyName: string;
  title: string;
  location: string;
  workplaceType: string;
  isCanadianEligible: boolean;
  description?: string;
  descriptionHtml?: string;
  applyUrl: string;
  postedAt: Date | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  createdAt: Date;
  lat?: number | null;
  lng?: number | null;
  cityNorm?: string | null;
  trackedJob?: { id: string; status: string } | null;
  fitStatus: FitStatus;
  requirements?: { requiredSkills: string[]; preferredSkills: string[] };
  scoreBreakdown?: ScoreBreakdown;
  blendedScore?: number;
  compatibility?: DiscoverCompatibility;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || searchParams.get("q") || "").trim();
    const company = (searchParams.get("company") || "").trim();
    const canadianOnly = searchParams.get("canadianOnly") === "true";
    const workplace = searchParams.get("workplace")?.toUpperCase();
    const source = searchParams.get("source")?.toUpperCase();
    const city = searchParams.get("city") || "all";
    const radiusKm = Number(searchParams.get("radiusKm") || "100");
    const minSalary = Number(searchParams.get("minSalary") || "0");
    const minScore = Number(searchParams.get("minScore") || "0");
    const sortParam = searchParams.get("sort") || "blended";
    const requestedSort = ["auto", "newest", "salary", "ats", "blended"].includes(sortParam)
      ? sortParam : "blended";
    const page = positiveInteger(searchParams.get("page"), 1);
    const limit = Math.min(100, positiveInteger(searchParams.get("limit"), 40));
    const view = searchParams.get("view");
    const postedWithin = searchParams.get("postedWithin");
    const days = new Map([["1d", 1], ["3d", 3], ["7d", 7], ["30d", 30]]).get(postedWithin ?? "");
    const now = new Date();
    const cutoff = new Date(now.getTime() - Math.min(days ?? Infinity, jobMaxAgeDays()) * 86_400_000);
    const active: Prisma.IngestedJobWhereInput = { OR: [
      { postedAt: { gte: cutoff, lte: now } },
      { AND: [{ OR: [{ postedAt: null }, { postedAt: { gt: now } }] }, { createdAt: { gte: cutoff } }] },
    ] };

    if (searchParams.has("id")) {
      const id = searchParams.get("id")!.trim();
      const row = await prisma.ingestedJob.findFirst({
        where: { id, AND: [active] },
        select: { id: true, description: true, descriptionHtml: true },
      });
      if (!row) return NextResponse.json({ success: false, error: "Posting not found" }, { status: 404 });
      const { description, descriptionHtml } = row;
      return NextResponse.json({ success: true, data: { id, description, descriptionHtml } });
    }

    const andConditions: Prisma.IngestedJobWhereInput[] = [active];

    if (canadianOnly) {
      andConditions.push({ isCanadianEligible: true });
    }

    if (workplace && workplace in WorkplaceType) {
      andConditions.push({ workplaceType: workplace as WorkplaceType });
    }

    const validSources = Object.values(JobSource) as string[];
    if (source && source !== "ALL") {
      if (!validSources.includes(source)) {
        return NextResponse.json({ error: "Invalid source parameter" }, { status: 400 });
      }
      andConditions.push({ source: source as JobSource });
    }

    if (company) {
      andConditions.push({
        companyName: { contains: company, mode: "insensitive" },
      });
    }

    if (search) {
      andConditions.push({
        OR: [
          { companyName: { contains: search, mode: "insensitive" } },
          { title: { contains: search, mode: "insensitive" } },
          { location: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    if (minSalary > 0) {
      andConditions.push({
        OR: [
          { salaryMax: { gte: minSalary } },
          { AND: [{ salaryMax: null }, { salaryMin: { gte: minSalary } }] },
        ],
      });
    }

    const where: Prisma.IngestedJobWhereInput = { AND: andConditions };

    // Pass 1: Fetch filtering/scoring inputs for the 500-candidate window in parallel with user scoring evidence
    const [rows, { viewerUserId, candidateSkills, evidenceItemsForMatching }] = await Promise.all([
      prisma.ingestedJob.findMany({
        where,
        take: CANDIDATE_LIMIT + 1,
        orderBy: [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          externalId: true,
          source: true,
          companyName: true,
          title: true,
          location: true,
          workplaceType: true,
          salaryCurrency: true,
          isCanadianEligible: true,
          applyUrl: true,
          trackedJobId: true,
          postedAt: true,
          createdAt: true,
          salaryMin: true,
          salaryMax: true,
          lat: true,
          lng: true,
          cityNorm: true,
          parsedRequirements: true,
        },
      }),
      getRequestUserId(req).then(async (viewerUserId) => ({
        viewerUserId,
        ...(await loadScoringEvidence(viewerUserId)),
      })),
    ]);
    const capped = rows.length > CANDIDATE_LIMIT;
    const candidateJobs = rows.slice(0, CANDIDATE_LIMIT)
      .filter((job) => !company || matchesCuratedCompany(job.companyName, company));
    const hasEvidence = candidateSkills.some((skill) => skill.trim());
    const scoreCompatibility = createCompatibilityScorer(candidateSkills, evidenceItemsForMatching);
    const sort = requestedSort === "auto" ? (hasEvidence ? "blended" : "newest") : requestedSort;

    const targetCityKey = city.toLowerCase();
    const hasCityFilter = targetCityKey !== "all" && targetCityKey !== "all canada" && targetCityKey !== "";

    const parsedByJobId = new Map<string, ParsedIngestedRequirements>();
    const unprocessedIds: string[] = [];
    for (const job of candidateJobs) {
      const parsed = ParsedIngestedRequirementsSchema.safeParse(job.parsedRequirements);
      if (parsed.success && !parsed.data.parseFailed) {
        parsedByJobId.set(job.id, parsed.data);
      } else {
        unprocessedIds.push(job.id);
      }
    }

    const fallbackEnrichmentById = new Map<
      string,
      ReturnType<typeof computeIngestedJobEnrichment>
    >();
    if (unprocessedIds.length > 0) {
      const legacyRows = await prisma.ingestedJob.findMany({
        where: { id: { in: unprocessedIds } },
        select: { id: true, description: true, location: true },
      });
      for (const row of legacyRows) {
        fallbackEnrichmentById.set(
          row.id,
          computeIngestedJobEnrichment({
            description: row.description,
            location: row.location,
          }),
        );
      }
    }

    // Score and geo-filter in memory
    interface ScoredCandidate extends ScoredIngestedJob {
      trackedJobId: string | null;
      hasParsedRequirements: boolean;
    }

    const scoredJobs: ScoredCandidate[] = [];

    for (const job of candidateJobs) {
      const precomputed = parsedByJobId.get(job.id);
      const fallback = precomputed ? undefined : fallbackEnrichmentById.get(job.id);

      const jobLat = fallback ? fallback.lat : (job.lat ?? null);
      const jobLng = fallback ? fallback.lng : (job.lng ?? null);
      const geoRemote = precomputed
        ? precomputed.geoRemote
        : (fallback?.parsedRequirements.geoRemote ?? false);
      const isJobRemote = job.workplaceType === WorkplaceType.REMOTE || geoRemote;

      // Geo-radius filtering
      if (hasCityFilter && !isJobRemote) {
        if (!isWithinRadiusKm(jobLat, jobLng, targetCityKey, radiusKm)) {
          continue;
        }
      }

      const isCityMatch = hasCityFilter && (
        (jobLat != null && jobLng != null && isWithinRadiusKm(jobLat, jobLng, targetCityKey, 40)) ||
        job.location.toLowerCase().includes(targetCityKey)
      );

      const parsed = precomputed ?? fallback?.parsedRequirements;
      const reqs = parsed ? {
        ...parsed.requirements,
        requiredSkills: parsed.requirements.requiredSkills.filter(skill => skill.trim()),
        preferredSkills: parsed.requirements.preferredSkills.filter(skill => skill.trim()),
      } : null;
      const { fitStatus, compatibility } = discoverFit(reqs, hasEvidence, scoreCompatibility, parsed?.parseFailed);
      const postedAt = job.postedAt && new Date(job.postedAt) <= now ? job.postedAt : null;
      const scoreBreakdown = compatibility && calculateBlendedScore({
        atsScore: compatibility.overallScore,
        postedAt,
        createdAt: job.createdAt,
        isRemote: isJobRemote,
        isCityMatch,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        targetMinSalary: minSalary,
      });

      if (!meetsFitThreshold(fitStatus, minScore, compatibility?.overallScore, scoreBreakdown?.finalScore)) continue;

      const hasParsedRequirements = Boolean(
        reqs &&
          reqs.requiredSkills.length + reqs.preferredSkills.length + reqs.domainTerms.length > 0
      );

      scoredJobs.push({
        workplaceType: job.workplaceType,
        salaryCurrency: job.salaryCurrency,
        isCanadianEligible: job.isCanadianEligible,
        cityNorm: fallback ? fallback.cityNorm : job.cityNorm,
        id: job.id,
        externalId: job.externalId,
        source: job.source,
        companyName: job.companyName,
        title: job.title,
        location: job.location,
        applyUrl: job.applyUrl,
        trackedJobId: job.trackedJobId ?? null,
        hasParsedRequirements,
        lat: jobLat,
        lng: jobLng,
        postedAt,
        createdAt: job.createdAt,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        scoreBreakdown,
        fitStatus,
        requirements: !hasEvidence && reqs && view === "text"
          ? { requiredSkills: reqs.requiredSkills, preferredSkills: reqs.preferredSkills } : undefined,
        blendedScore: scoreBreakdown?.finalScore,
        compatibility,
      });
    }

    // Only a viewer's own saves should affect which copy represents a posting.
    const savedStatusByJobId = new Map<string, string>();
    const trackedJobIds = [...new Set(scoredJobs.flatMap(({ trackedJobId }) =>
      trackedJobId ? [trackedJobId] : []
    ))];
    if (viewerUserId && trackedJobIds.length > 0) {
      const [trackedJobs, savedApplications] = await Promise.all([
        prisma.job.findMany({
          where: { id: { in: trackedJobIds }, OR: [{ userId: viewerUserId }, { userId: null }] },
          select: { id: true, userId: true, status: true },
        }),
        prisma.jobApplication.findMany({
          where: { userId: viewerUserId, jobId: { in: trackedJobIds } },
          select: { jobId: true, status: true },
        }),
      ]);
      const applicationStatus = new Map(savedApplications.map(({ jobId, status }) => [jobId, status]));
      for (const job of trackedJobs) {
        const status = job.userId === viewerUserId ? job.status : applicationStatus.get(job.id);
        if (status) savedStatusByJobId.set(job.id, status);
      }
    }
    for (const candidate of scoredJobs) {
      if (candidate.trackedJobId && !savedStatusByJobId.has(candidate.trackedJobId)) {
        candidate.trackedJobId = null;
      }
    }
    const dedupedJobs = collapseDuplicateIngestedJobs(scoredJobs);

    // Sort scored records
    if (sort === "blended") {
      dedupedJobs.sort((a, b) => (b.blendedScore ?? -1) - (a.blendedScore ?? -1));
    } else if (sort === "ats") {
      dedupedJobs.sort((a, b) => (b.scoreBreakdown?.atsScore ?? -1) - (a.scoreBreakdown?.atsScore ?? -1));
    } else if (sort === "newest") {
      dedupedJobs.sort((a, b) => {
        const timeA = new Date(a.postedAt || a.createdAt).getTime();
        const timeB = new Date(b.postedAt || b.createdAt).getTime();
        return timeB - timeA;
      });
    } else if (sort === "salary") {
      dedupedJobs.sort((a, b) => (b.salaryMax || b.salaryMin || 0) - (a.salaryMax || a.salaryMin || 0));
    }

    const total = dedupedJobs.length;
    const skip = (page - 1) * limit;
    const paginatedMeta = dedupedJobs.slice(skip, skip + limit);

    // Summary cards need no second read. Fetch text only for the visible page.
    const pageIds = paginatedMeta.map((item) => item.id);
    const descriptions = view !== "summary" && pageIds.length
      ? await prisma.ingestedJob.findMany({
          where: { id: { in: pageIds } },
          select: { id: true, description: true, descriptionHtml: view !== "text" },
        })
      : [];
    const byId = new Map(descriptions.map((row) => [row.id, row]));
    const visible = view === "summary" ? paginatedMeta : paginatedMeta.filter(({ id }) => byId.has(id));
    const paginated: ScoredIngestedJob[] = visible.map((meta) => {
      const { trackedJobId, hasParsedRequirements: _hasParsedRequirements, ...card } = meta;
      const status = trackedJobId ? savedStatusByJobId.get(trackedJobId) : undefined;
      const row = byId.get(meta.id);
      return {
        ...card,
        trackedJob: trackedJobId && status ? { id: trackedJobId, status } : null,
        ...(row && { description: row.description }),
        ...(row && view !== "text" && { descriptionHtml: row.descriptionHtml }),
      };
    });

    return NextResponse.json({
      success: true,
      data: paginated,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        capped,
        sort,
      },
      hasEvidence,
    });
  } catch (err: unknown) {
    console.error("[API connectors/jobs] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch ingested jobs" },
      { status: 500 }
    );
  }
}
