import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findFtsMatchingIngestedJobIds } from "@/lib/db/search-fts";
import { JobSource, Prisma, WorkplaceType } from "@prisma/client";
import { isWithinRadiusKm } from "@/lib/geo/geocoding";
import { calculateBlendedScore, type ScoreBreakdown } from "@/lib/scoring/blended-sort";
import {
  calculateJobCompatibility,
  prepareCandidateCompatibilityIndex,
  type CompatibilityResult,
} from "@/lib/scoring/compatibility-engine";
import { computeIngestedJobEnrichment } from "@/lib/connectors/enrichment";
import type {
  JobRequirements,
  ParsedIngestedRequirements,
} from "@/lib/jd-parser/types";
import { getRequestUserId } from "@/lib/security/auth-request";
import { jobMaxAgeDays } from "@/lib/jobs/expiry";
import { collapseDuplicateIngestedJobs } from "@/lib/jobs/posting-identity";
import { loadScoringEvidence } from "@/lib/scoring/user-evidence";
import { isDemoMode } from "@/lib/demo-mode";
import { DEMO_DISCOVER_JOBS } from "@/lib/demo-samples";

export const dynamic = "force-dynamic";

export interface ScoredIngestedJob {
  id: string;
  externalId: string;
  source: string;
  companyName: string;
  title: string;
  location: string;
  workplaceType: string;
  isCanadianEligible: boolean;
  description: string;
  descriptionHtml: string;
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
  scoreBreakdown: ScoreBreakdown;
  blendedScore: number;
  compatibility?: CompatibilityResult;
}

const EMPTY_PARSED_REQUIREMENTS: JobRequirements = {
  requiredSkills: [],
  preferredSkills: [],
  domainTerms: [],
};

function isStringArrayFast(value: unknown): value is string[] {
  return Array.isArray(value) && (value.length === 0 || typeof value[0] === "string");
}

/**
 * Lightweight structural guard for already-validated parsedRequirements JSON on read.
 * Avoids running deep Zod schema parsing 500 times per GET request.
 */
function readParsedIngestedRequirements(
  raw: unknown
): { parsed: ParsedIngestedRequirements } | { parseFailed: true; geoRemote: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.parseFailed === true) {
    return { parseFailed: true, geoRemote: Boolean(obj.geoRemote) };
  }
  if (typeof obj.geoRemote !== "boolean") return null;
  const reqs = obj.requirements;
  if (!reqs || typeof reqs !== "object") return null;
  const r = reqs as Record<string, unknown>;
  if (
    !isStringArrayFast(r.requiredSkills) ||
    !isStringArrayFast(r.preferredSkills) ||
    !isStringArrayFast(r.domainTerms)
  ) {
    return null;
  }
  return {
    parsed: {
      geoRemote: obj.geoRemote,
      requirements: r as unknown as JobRequirements,
    },
  };
}

interface ConnectorsJobsQuery {
  search: string;
  company: string;
  canadianOnly: boolean;
  workplace: string | undefined;
  source: string | undefined;
  city: string;
  radiusKm: number;
  minSalary: number;
  minScore: number;
  sort: string;
  page: number;
  limit: number;
  postedWithin: string;
}

function buildDemoJobsResponse(query: ConnectorsJobsQuery) {
  const nowMs = Date.now();
  const targetCityKey = query.city.toLowerCase();
  const hasCityFilter =
    targetCityKey !== "all" && targetCityKey !== "all canada" && targetCityKey !== "";
  const searchLower = query.search.toLowerCase();
  const companyLower = query.company.toLowerCase();
  const postedDays =
    query.postedWithin === "1d"
      ? 1
      : query.postedWithin === "3d"
      ? 3
      : query.postedWithin === "7d"
      ? 7
      : query.postedWithin === "30d"
      ? 30
      : null;

  const preparedCompatibilityIndex = prepareCandidateCompatibilityIndex([], []);
  const scored: ScoredIngestedJob[] = [];

  for (const fixture of DEMO_DISCOVER_JOBS) {
    if (query.canadianOnly && !fixture.isCanadianEligible) continue;
    if (query.workplace && query.workplace in WorkplaceType && fixture.workplaceType !== query.workplace) {
      continue;
    }
    if (query.source && query.source !== "ALL" && fixture.source !== query.source) {
      continue;
    }
    if (companyLower && !fixture.companyName.toLowerCase().includes(companyLower)) {
      continue;
    }
    if (searchLower) {
      const haystack = `${fixture.companyName} ${fixture.title} ${fixture.location} ${fixture.description}`.toLowerCase();
      if (!haystack.includes(searchLower)) continue;
    }
    if (postedDays !== null && fixture.daysAgo > postedDays) {
      continue;
    }
    if (query.minSalary > 0) {
      const topSalary = fixture.salaryMax ?? fixture.salaryMin ?? 0;
      if (topSalary < query.minSalary) continue;
    }

    const isJobRemote = fixture.workplaceType === WorkplaceType.REMOTE || fixture.geoRemote;
    if (hasCityFilter && !isJobRemote) {
      if (!isWithinRadiusKm(fixture.lat, fixture.lng, targetCityKey, query.radiusKm)) {
        continue;
      }
    }

    const isCityMatch =
      hasCityFilter &&
      ((fixture.lat != null &&
        fixture.lng != null &&
        isWithinRadiusKm(fixture.lat, fixture.lng, targetCityKey, 40)) ||
        fixture.location.toLowerCase().includes(targetCityKey));

    const postedAt = new Date(nowMs - fixture.daysAgo * 86_400_000);
    const createdAt = postedAt;

    const compatibility = calculateJobCompatibility(
      fixture.requirements,
      [],
      [],
      preparedCompatibilityIndex
    );
    const scoreBreakdown = calculateBlendedScore({
      atsScore: compatibility.overallScore,
      postedAt,
      createdAt,
      isRemote: isJobRemote,
      isCityMatch,
      salaryMin: fixture.salaryMin,
      salaryMax: fixture.salaryMax,
      targetMinSalary: query.minSalary,
    });

    if (
      query.minScore > 0 &&
      compatibility.overallScore < query.minScore &&
      scoreBreakdown.finalScore < query.minScore
    ) {
      continue;
    }

    scored.push({
      id: fixture.id,
      externalId: fixture.externalId,
      source: fixture.source,
      companyName: fixture.companyName,
      title: fixture.title,
      location: fixture.location,
      workplaceType: fixture.workplaceType,
      isCanadianEligible: fixture.isCanadianEligible,
      description: fixture.description,
      descriptionHtml: fixture.descriptionHtml,
      // Omit external applyUrl for fictional demo fixtures so Discover hides "Open Original Posting"
      applyUrl: "",
      postedAt,
      salaryMin: fixture.salaryMin,
      salaryMax: fixture.salaryMax,
      salaryCurrency: fixture.salaryCurrency,
      createdAt,
      lat: fixture.lat,
      lng: fixture.lng,
      cityNorm: fixture.cityNorm,
      trackedJob: null,
      scoreBreakdown,
      blendedScore: scoreBreakdown.finalScore,
      compatibility,
    });
  }

  if (query.sort === "blended") {
    scored.sort((a, b) => b.blendedScore - a.blendedScore);
  } else if (query.sort === "ats") {
    scored.sort((a, b) => b.scoreBreakdown.atsScore - a.scoreBreakdown.atsScore);
  } else if (query.sort === "newest") {
    scored.sort(
      (a, b) =>
        new Date(b.postedAt || b.createdAt).getTime() -
        new Date(a.postedAt || a.createdAt).getTime()
    );
  } else if (query.sort === "salary") {
    scored.sort((a, b) => (b.salaryMax || b.salaryMin || 0) - (a.salaryMax || a.salaryMin || 0));
  }

  const total = scored.length;
  const skip = (query.page - 1) * query.limit;
  const paginated = scored.slice(skip, skip + query.limit);

  return NextResponse.json(
    {
      success: true,
      data: paginated,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
        capped: false,
      },
      hasEvidence: false,
      demoFallback: true,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        Vary: "Cookie",
      },
    }
  );
}

export async function GET(req: NextRequest) {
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
  const sort = searchParams.get("sort") || "blended";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || "40")));
  const postedWithin = searchParams.get("postedWithin") || "all";

  const validSources = Object.values(JobSource) as string[];
  if (source && source !== "ALL" && !validSources.includes(source)) {
    return NextResponse.json({ error: "Invalid source parameter" }, { status: 400 });
  }

  const queryParams: ConnectorsJobsQuery = {
    search,
    company,
    canadianOnly,
    workplace,
    source,
    city,
    radiusKm,
    minSalary,
    minScore,
    sort,
    page,
    limit,
    postedWithin,
  };

  try {
    const andConditions: Prisma.IngestedJobWhereInput[] = [];

    const cutoff = new Date(Date.now() - jobMaxAgeDays() * 86_400_000);
    const now = new Date();
    andConditions.push({ OR: [
      { postedAt: { gte: cutoff, lte: now } },
      { AND: [{ OR: [{ postedAt: null }, { postedAt: { gt: now } }] }, { createdAt: { gte: cutoff } }] },
    ] });

    if (canadianOnly) {
      andConditions.push({ isCanadianEligible: true });
    }

    if (workplace && workplace in WorkplaceType) {
      andConditions.push({ workplaceType: workplace as WorkplaceType });
    }

    if (source && source !== "ALL") {
      andConditions.push({ source: source as JobSource });
    }

    if (company) {
      andConditions.push({
        companyName: { contains: company, mode: "insensitive" },
      });
    }

    if (search) {
      const ftsIds = await findFtsMatchingIngestedJobIds(search, {
        source: source && source !== "ALL" ? source : undefined,
        workplaceType: workplace && workplace in WorkplaceType ? workplace : undefined,
      });
      const searchOr: Prisma.IngestedJobWhereInput[] = [
        { companyName: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { location: { contains: search, mode: "insensitive" } },
      ];
      if (ftsIds !== null) {
        if (ftsIds.length > 0) {
          searchOr.push({ id: { in: ftsIds } });
        }
      } else {
        searchOr.push({ description: { contains: search, mode: "insensitive" } });
      }
      andConditions.push({ OR: searchOr });
    }

    if (postedWithin && postedWithin !== "all") {
      const days =
        postedWithin === "1d"
          ? 1
          : postedWithin === "3d"
          ? 3
          : postedWithin === "7d"
          ? 7
          : postedWithin === "30d"
          ? 30
          : null;
      if (days) {
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        andConditions.push({
          OR: [
            { postedAt: { gte: since } },
            { AND: [{ postedAt: null }, { createdAt: { gte: since } }] },
          ],
        });
      }
    }

    if (minSalary > 0) {
      andConditions.push({
        OR: [
          { salaryMax: { gte: minSalary } },
          { AND: [{ salaryMax: null }, { salaryMin: { gte: minSalary } }] },
        ],
      });
    }

    const where: Prisma.IngestedJobWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const candidateOrderBy: Prisma.IngestedJobOrderByWithRelationInput[] =
      sort === "salary"
        ? [
            { salaryMax: { sort: "desc", nulls: "last" } },
            { salaryMin: { sort: "desc", nulls: "last" } },
            { postedAt: { sort: "desc", nulls: "last" } },
            { createdAt: "desc" },
          ]
        : [{ postedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }];

    // Pass 1: Fetch filtering/scoring inputs for the 500-candidate window in parallel with user scoring evidence
    const [candidateJobs, authEvidence] = await Promise.all([
      prisma.ingestedJob.findMany({
        where,
        take: 500,
        orderBy: candidateOrderBy,
        select: {
          id: true,
          externalId: true,
          source: true,
          companyName: true,
          title: true,
          location: true,
          workplaceType: true,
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
      getRequestUserId(req).then(async (userId) => ({
        userId,
        ...(await loadScoringEvidence(userId)),
      })),
    ]);
    const { userId, candidateSkills, evidenceItemsForMatching } = authEvidence;
    if (isDemoMode() && candidateJobs.length === 0) {
      const totalInDb = await prisma.ingestedJob.count();
      if (totalInDb === 0) {
        return buildDemoJobsResponse(queryParams);
      }
    }
    const hasEvidence = candidateSkills.length > 0 || evidenceItemsForMatching.length > 0;
    const preparedCompatibilityIndex = prepareCandidateCompatibilityIndex(
      candidateSkills,
      evidenceItemsForMatching
    );

    const targetCityKey = city.toLowerCase();
    const hasCityFilter = targetCityKey !== "all" && targetCityKey !== "all canada" && targetCityKey !== "";

    const parsedByJobId = new Map<string, ParsedIngestedRequirements>();
    const unprocessedIds: string[] = [];
    for (const job of candidateJobs) {
      const checked = readParsedIngestedRequirements(job.parsedRequirements);
      if (checked && "parsed" in checked) {
        parsedByJobId.set(job.id, checked.parsed);
      } else if (checked && "parseFailed" in checked) {
        // Already failed enrichment on write — do not re-parse synchronously on GET
        parsedByJobId.set(job.id, {
          geoRemote: checked.geoRemote,
          requirements: EMPTY_PARSED_REQUIREMENTS,
        });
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

    // Score all candidates before deduplication so ingestedCandidateRank always sees accurate scores
    // (prepareCandidateCompatibilityIndex makes per-job scoring O(R + P) with O(1) Set lookups).
    const needsScoreForAllCandidates = true;

    // Score and geo-filter in memory
    interface ScoredCandidate {
      id: string;
      externalId: string;
      source: string;
      companyName: string;
      title: string;
      location: string;
      applyUrl: string;
      trackedJobId: string | null;
      hasParsedRequirements: boolean;
      lat: number | null;
      lng: number | null;
      postedAt: Date | null;
      createdAt: Date;
      salaryMin: number | null;
      salaryMax: number | null;
      isJobRemote: boolean;
      isCityMatch: boolean;
      reqs: JobRequirements | null;
      scoreBreakdown?: ScoreBreakdown;
      blendedScore?: number;
      compatibility?: CompatibilityResult;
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

      const reqs = precomputed
        ? precomputed.requirements
        : (fallback?.parsedRequirements.requirements ?? null);

      let compatibility: CompatibilityResult | undefined;
      let scoreBreakdown: ScoreBreakdown | undefined;
      let blendedScore: number | undefined;

      if (needsScoreForAllCandidates) {
        compatibility = calculateJobCompatibility(
          reqs,
          candidateSkills,
          evidenceItemsForMatching,
          preparedCompatibilityIndex
        );

        scoreBreakdown = calculateBlendedScore({
          atsScore: compatibility.overallScore,
          postedAt: job.postedAt,
          createdAt: job.createdAt,
          isRemote: isJobRemote,
          isCityMatch,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          targetMinSalary: minSalary,
        });
        blendedScore = scoreBreakdown.finalScore;

        if (minScore > 0 && compatibility.overallScore < minScore && scoreBreakdown.finalScore < minScore) {
          continue;
        }
      }

      const hasParsedRequirements = Boolean(
        reqs &&
          reqs.requiredSkills.length + reqs.preferredSkills.length + reqs.domainTerms.length > 0
      );

      scoredJobs.push({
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
        postedAt: job.postedAt,
        createdAt: job.createdAt,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        isJobRemote,
        isCityMatch,
        reqs,
        scoreBreakdown,
        blendedScore,
        compatibility,
      });
    }

    const dedupedJobs = collapseDuplicateIngestedJobs(scoredJobs);

    // Sort scored records
    if (sort === "blended") {
      dedupedJobs.sort((a, b) => (b.blendedScore ?? 0) - (a.blendedScore ?? 0));
    } else if (sort === "ats") {
      dedupedJobs.sort((a, b) => (b.scoreBreakdown?.atsScore ?? 0) - (a.scoreBreakdown?.atsScore ?? 0));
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

    // Compute deferred compatibility/blended scores only for the selected page when sort is newest/salary
    if (!needsScoreForAllCandidates) {
      for (const meta of paginatedMeta) {
        const compatibility = calculateJobCompatibility(
          meta.reqs,
          candidateSkills,
          evidenceItemsForMatching,
          preparedCompatibilityIndex
        );
        const scoreBreakdown = calculateBlendedScore({
          atsScore: compatibility.overallScore,
          postedAt: meta.postedAt,
          createdAt: meta.createdAt,
          isRemote: meta.isJobRemote,
          isCityMatch: meta.isCityMatch,
          salaryMin: meta.salaryMin,
          salaryMax: meta.salaryMax,
          targetMinSalary: minSalary,
        });
        meta.compatibility = compatibility;
        meta.scoreBreakdown = scoreBreakdown;
        meta.blendedScore = scoreBreakdown.finalScore;
      }
    }

    // Pass 2: Fetch full response fields only for the selected page
    const pageIds = paginatedMeta.map((item) => item.id);
    const pageRows = pageIds.length > 0
      ? await prisma.ingestedJob.findMany({
          where: { id: { in: pageIds } },
          select: {
            id: true,
            externalId: true,
            source: true,
            companyName: true,
            title: true,
            location: true,
            workplaceType: true,
            isCanadianEligible: true,
            description: true,
            descriptionHtml: true,
            applyUrl: true,
            postedAt: true,
            salaryMin: true,
            salaryMax: true,
            salaryCurrency: true,
            createdAt: true,
            lat: true,
            lng: true,
            cityNorm: true,
            trackedJob: {
              select: { id: true, status: true },
            },
          },
        })
      : [];
    const rowById = new Map(pageRows.map((row) => [row.id, row]));
    const paginated: ScoredIngestedJob[] = paginatedMeta
      .map((meta): ScoredIngestedJob | null => {
        const row = rowById.get(meta.id);
        if (!row) return null;
        return {
          ...row,
          lat: meta.lat,
          lng: meta.lng,
          scoreBreakdown: meta.scoreBreakdown!,
          blendedScore: meta.blendedScore!,
          compatibility: meta.compatibility,
        };
      })
      .filter((item): item is ScoredIngestedJob => item !== null);

    const headers: Record<string, string> = userId
      ? { "Cache-Control": "private, no-store", Vary: "Cookie" }
      : { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300", Vary: "Cookie" };

    return NextResponse.json(
      {
        success: true,
        data: paginated,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
          capped: false,
        },
        hasEvidence,
      },
      { headers }
    );
  } catch (err: unknown) {
    if (isDemoMode()) {
      console.warn("[API connectors/jobs] Postgres unavailable in DEMO_MODE; serving demo fixtures");
      return buildDemoJobsResponse(queryParams);
    }
    console.error("[API connectors/jobs] Error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch ingested jobs" },
      { status: 500 }
    );
  }
}
