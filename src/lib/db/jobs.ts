import { Prisma, type WorkplaceType } from "@prisma/client";
import { isBoardEligible, jobMaxAgeDays, postingTime } from "@/lib/jobs/expiry";
import { prisma } from "@/lib/prisma";
import { findFtsMatchingJobIds } from "@/lib/db/search-fts";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import {
  CURRENT_REQUIREMENTS_PARSER_VERSION,
  HydratedJobDetailSchema,
  JobRequirements,
  JobRequirementsMetaSchema,
  JobRequirementsSchema,
  type HydratedJobDetail,
  type JobRequirementsSource,
  type RequirementsExtractionStatus,
} from "@/lib/jd-parser/types";
import {
  extractApplyUrlFromNotes,
  extractLocationFromNotes,
  extractPostingDateFromNotes,
  extractSalaryFromNotes,
  isPlaceholderDescription,
  type WorkplaceFilter,
} from "@/lib/ingestion/helpers";
import { type PostedWithin } from "@/lib/jobs/posted-within";
import { collapseDuplicateTrackerJobs, extractRequisitionUrl } from "@/lib/jobs/posting-identity";

type DbClient = Prisma.TransactionClient | typeof prisma;

export class JobDeleteConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobDeleteConflictError";
  }
}

export function sharedOrSelfJobWhere(viewerUserId?: string | null): Prisma.JobWhereInput {
  return viewerUserId ? { OR: [{ userId: null }, { userId: viewerUserId }] } : { userId: null };
}

export type JobStatus = "SAVED" | "APPLIED" | "INTERVIEWING" | "OFFER" | "REJECTED" | "ARCHIVED";

export interface CreateJobInput {
  company?: string;
  roleTitle?: string;
  rawDescription: string;
  source?: "pasted" | "manual" | "simplify-jobs";
  extractedRequirements?: JobRequirements;
  status?: JobStatus;
  appliedAt?: Date | string | null;
  notes?: string | null;
  userId?: string | null;
}

export interface UpdateJobInput {
  company?: string;
  roleTitle?: string;
  rawDescription?: string;
  extractedRequirements?: JobRequirements;
  status?: JobStatus;
  appliedAt?: Date | string | null;
  notes?: string | null;
}

import { normalizeCompany } from "@/lib/company";

const WITHIN_DAYS: Record<Exclude<PostedWithin, "all">, number> = {
  "1d": 1,
  "3d": 3,
  "7d": 7,
  "30d": 30,
};

export function inferJobWorkplaceType(notes?: string | null): WorkplaceType {
  const loc = extractLocationFromNotes(notes).toLowerCase();
  const hay = `${loc} ${(notes ?? "").toLowerCase()}`;
  if (/\bremote\b/.test(hay)) return "REMOTE";
  if (/\bhybrid\b/.test(hay)) return "HYBRID";
  if (loc.length > 0) return "ON_SITE";
  return "UNSPECIFIED";
}

export function computeJobDedupeKey(
  company?: string | null,
  roleTitle?: string | null,
  notes?: string | null
): string | null {
  const reqUrl = extractRequisitionUrl(extractApplyUrlFromNotes(notes));
  if (reqUrl) return `req:${reqUrl}`;
  const normCompany = (company ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const normTitle = (roleTitle ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (normCompany && normTitle) return `ct:${normCompany}::${normTitle}`;
  return null;
}

export function computeJobDerivedColumns(input: {
  company?: string | null;
  roleTitle?: string | null;
  rawDescription?: string | null;
  notes?: string | null;
  createdAt?: Date;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const capturedAt = input.createdAt ?? now;
  const rawPosted = extractPostingDateFromNotes(input.notes)?.trim() || null;
  const cleanedPosted = rawPosted && !/^apply$/i.test(rawPosted) ? rawPosted : null;
  return {
    postedAt: postingTime(cleanedPosted, capturedAt, now),
    workplaceType: inferJobWorkplaceType(input.notes),
    isPlaceholder: isPlaceholderDescription(input.rawDescription),
    salaryLabel: extractSalaryFromNotes(input.notes, input.rawDescription),
    dedupeKey: computeJobDedupeKey(input.company, input.roleTitle, input.notes),
  };
}

export async function createJob(input: CreateJobInput) {
  const derived = computeJobDerivedColumns({
    company: input.company,
    roleTitle: input.roleTitle,
    rawDescription: input.rawDescription,
    notes: input.notes,
  });

  const reqsJson = input.extractedRequirements
    ? serializeRequirementsWithMeta(input.extractedRequirements, "manual")
    : !derived.isPlaceholder
      ? serializeRequirementsWithMeta(parseJobDescription(input.rawDescription), "auto")
      : JSON.stringify({ requiredSkills: [], preferredSkills: [], domainTerms: [] });

  let dossierId: string | null = null;
  if (input.company) {
    const slug = normalizeCompany(input.company);
    if (slug) {
      const existingDossier = await prisma.companyDossier.findUnique({
        where: { companySlug: slug },
        select: { id: true },
      });
      if (existingDossier) {
        dossierId = existingDossier.id;
      }
    }
  }

  const job = await prisma.job.create({
    data: {
      company: input.company || null,
      roleTitle: input.roleTitle || null,
      rawDescription: input.rawDescription,
      source: input.source || "pasted",
      extractedRequirements: reqsJson,
      status: input.status || "SAVED",
      appliedAt: input.appliedAt ? new Date(input.appliedAt) : null,
      notes: input.notes || null,
      userId: input.userId ?? null,
      dossierId,
      ...derived,
    },
    include: {
      variants: {
        select: { id: true, variantTitle: true, status: true, createdAt: true },
      },
      coverLetters: {
        select: { id: true, title: true, status: true, createdAt: true },
      },
    },
  });

  const reqState = parseRequirementsState(
    job.extractedRequirements,
    job.rawDescription,
    job.extractFailure,
    derived.isPlaceholder
  );

  return {
    ...job,
    extractedRequirements: reqState.extractedRequirements,
    requirementsStatus: reqState.requirementsStatus,
    requirementsSource: reqState.requirementsSource,
    isPlaceholder: derived.isPlaceholder,
    hasFullDescription: !derived.isPlaceholder,
  };
}

export async function updateJob(
  id: string,
  input: UpdateJobInput,
  viewerUserId?: string | null,
  db: DbClient = prisma
) {
  if (!viewerUserId) return null;

  const existing = await db.job.findFirst({
    where: { id, userId: viewerUserId },
  });
  if (!existing) return null;

  const dataToUpdate: Prisma.JobUpdateManyMutationInput = {};
  if (input.company !== undefined) dataToUpdate.company = input.company;
  if (input.roleTitle !== undefined) dataToUpdate.roleTitle = input.roleTitle;
  if (input.notes !== undefined) dataToUpdate.notes = input.notes;
  if (input.rawDescription !== undefined) dataToUpdate.rawDescription = input.rawDescription;
  if (
    input.company !== undefined ||
    input.roleTitle !== undefined ||
    input.notes !== undefined ||
    input.rawDescription !== undefined
  ) {
    const derived = computeJobDerivedColumns({
      company: input.company !== undefined ? input.company : existing.company,
      roleTitle: input.roleTitle !== undefined ? input.roleTitle : existing.roleTitle,
      rawDescription: input.rawDescription !== undefined ? input.rawDescription : existing.rawDescription,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      createdAt: existing.createdAt,
    });
    dataToUpdate.postedAt = derived.postedAt;
    dataToUpdate.workplaceType = derived.workplaceType;
    dataToUpdate.isPlaceholder = derived.isPlaceholder;
    dataToUpdate.salaryLabel = derived.salaryLabel;
    dataToUpdate.dedupeKey = derived.dedupeKey;
  }
  if (input.extractedRequirements !== undefined) {
    dataToUpdate.extractedRequirements = serializeRequirementsWithMeta(
      input.extractedRequirements,
      "manual"
    );
  } else if (
    input.rawDescription !== undefined &&
    !isManuallyEditedRequirements(existing.extractedRequirements) &&
    !isPlaceholderDescription(input.rawDescription)
  ) {
    dataToUpdate.extractedRequirements = serializeRequirementsWithMeta(
      parseJobDescription(input.rawDescription),
      "auto"
    );
  }

  if (Object.keys(dataToUpdate).length > 0) {
    const updatedCount = await db.job.updateMany({
      where: { id, userId: viewerUserId },
      data: dataToUpdate,
    });
    if (updatedCount.count === 0) return null;
  }

  const updated = await db.job.findFirst({
    where: { id, userId: viewerUserId },
    include: jobIncludeForViewer(viewerUserId),
  });
  if (!updated) return null;

  const reqState = parseRequirementsState(
    updated.extractedRequirements,
    updated.rawDescription,
    updated.extractFailure
  );
  const isPlaceholder = isPlaceholderDescription(updated.rawDescription);

  return {
    ...withViewerOutcome(updated, viewerUserId),
    extractedRequirements: reqState.extractedRequirements,
    requirementsStatus: reqState.requirementsStatus,
    requirementsSource: reqState.requirementsSource,
    isPlaceholder,
    hasFullDescription: !isPlaceholder,
    salaryLabel: extractSalaryFromNotes(updated.notes, updated.rawDescription),
  };
}

const outcomeSelect = { status: true, appliedAt: true, variantId: true } as const;

function applicationInclude(viewerUserId?: string | null) {
  return {
    where: { userId: viewerUserId || "__none__" },
    select: outcomeSelect,
  };
}

function withViewerOutcome<T extends { applications?: { status: string; appliedAt: Date | null; variantId: string | null }[] }>(
  job: T,
  viewerUserId?: string | null
) {
  const { applications, ...rest } = job;
  const app = viewerUserId ? applications?.[0] : undefined;
  return {
    ...rest,
    status: (app?.status ?? "SAVED") as JobStatus,
    appliedAt: app?.appliedAt ?? null,
    appliedVariantId: app?.variantId ?? null,
  };
}

const jobListInclude = {
  variants: {
    select: { id: true, variantTitle: true, status: true, createdAt: true },
  },
  coverLetters: {
    select: { id: true, title: true, status: true, createdAt: true },
  },
  applications: applicationInclude(),
} as const;

function jobIncludeForViewer(viewerUserId?: string | null): Prisma.JobInclude {
  if (viewerUserId === undefined) {
    return jobListInclude;
  }
  const hide = { id: "__none__" };
  return {
    variants: {
      where: viewerUserId ? { masterResume: { userId: viewerUserId } } : hide,
      select: { id: true, variantTitle: true, status: true, createdAt: true },
    },
    coverLetters: {
      where: viewerUserId
        ? {
            OR: [
              { userId: viewerUserId },
              { variant: { masterResume: { userId: viewerUserId } } },
            ],
          }
        : hide,
      select: { id: true, title: true, status: true, createdAt: true },
    },
    applications: applicationInclude(viewerUserId),
  };
}

export type { WorkplaceFilter };

export type JobListScope = "all" | "tracked";

export interface JobListQuery {
  page?: number;
  limit?: number;
  q?: string;
  location?: string;
  workplace?: WorkplaceFilter;
  status?: JobStatus | JobStatus[] | "ALL";
  postedWithin?: PostedWithin;
  scope?: JobListScope;
  /** Viewer id — scopes nested variants/cover letters, not the job catalog. */
  userId?: string | null;
}

export async function getJobsList(query: JobListQuery = {}) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 40));

  if (query.scope === "tracked" && !query.userId) {
    return {
      data: [],
      meta: {
        page,
        limit,
        total: 0,
        totalPages: 1,
        counts: { applied: 0, interviewing: 0 },
      },
    };
  }

  const personalHistoryWhere = (uid: string): Prisma.JobWhereInput => ({
    OR: [
      { userId: uid },
      { applications: { some: { userId: uid } } },
      { variants: { some: { masterResume: { userId: uid } } } },
      {
        coverLetters: {
          some: {
            OR: [
              { userId: uid },
              { variant: { masterResume: { userId: uid } } },
            ],
          },
        },
      },
      { patchProposalBatches: { some: { userId: uid } } },
    ],
  });

  const now = new Date();
  const postedWithin = query.postedWithin ?? "all";
  const workplace = query.workplace ?? "all";
  const expiryCutoff = new Date(now.getTime() - jobMaxAgeDays() * 86_400_000);
  const notExpiredFilter: Prisma.JobWhereInput = {
    OR: [
      { postedAt: { gte: expiryCutoff } },
      { AND: [{ postedAt: null }, { createdAt: { gte: expiryCutoff } }] },
    ],
  };

  const andFilters: Prisma.JobWhereInput[] = [sharedOrSelfJobWhere(query.userId)];

  if (query.scope === "tracked" && query.userId) {
    andFilters.push(personalHistoryWhere(query.userId));
  } else if (query.userId) {
    andFilters.push({ OR: [personalHistoryWhere(query.userId), notExpiredFilter] });
  } else {
    andFilters.push(notExpiredFilter);
  }

  const trimmedQ = query.q?.trim();
  const trimmedLoc = query.location?.trim();

  const qFtsIds = trimmedQ
    ? await findFtsMatchingJobIds(trimmedQ, { userId: query.userId ?? undefined })
    : null;

  if (trimmedQ) {
    const qOr: Prisma.JobWhereInput[] = [
      { company: { contains: trimmedQ, mode: "insensitive" } },
      { roleTitle: { contains: trimmedQ, mode: "insensitive" } },
      { notes: { contains: trimmedQ, mode: "insensitive" } },
    ];
    if (qFtsIds !== null) {
      if (qFtsIds.length > 0) {
        qOr.push({ id: { in: qFtsIds } });
      }
    } else {
      qOr.push({ rawDescription: { contains: trimmedQ, mode: "insensitive" } });
    }
    andFilters.push({ OR: qOr });
  }

  if (trimmedLoc) {
    // Location matches notes metadata and rawDescription (never company or roleTitle,
    // avoiding city-in-company false positives while still matching pasted jobs).
    andFilters.push({
      OR: [
        { notes: { contains: trimmedLoc, mode: "insensitive" } },
        { rawDescription: { contains: trimmedLoc, mode: "insensitive" } },
      ],
    });
  }

  if (postedWithin !== "all") {
    const withinCutoff = new Date(now.getTime() - WITHIN_DAYS[postedWithin] * 86_400_000);
    andFilters.push({
      OR: [
        { postedAt: { gte: withinCutoff } },
        { AND: [{ postedAt: null }, { createdAt: { gte: withinCutoff } }] },
      ],
    });
  }

  if (workplace !== "all") {
    if (workplace === "remote") {
      andFilters.push({
        OR: [
          { workplaceType: "REMOTE" },
          { notes: { contains: "remote", mode: "insensitive" } },
        ],
      });
    } else if (workplace === "hybrid") {
      andFilters.push({
        OR: [
          { workplaceType: "HYBRID" },
          { notes: { contains: "hybrid", mode: "insensitive" } },
        ],
      });
    } else if (workplace === "onsite") {
      andFilters.push({
        OR: [
          { workplaceType: "ON_SITE" },
          {
            AND: [
              { workplaceType: "UNSPECIFIED" },
              { notes: { contains: "Location:", mode: "insensitive" } },
              { NOT: { notes: { contains: "remote", mode: "insensitive" } } },
              { NOT: { notes: { contains: "hybrid", mode: "insensitive" } } },
            ],
          },
        ],
      });
    }
  }

  const rawStatus = query.status;
  const isAllStatus =
    !rawStatus ||
    rawStatus === "ALL" ||
    (Array.isArray(rawStatus) && (rawStatus.length === 0 || rawStatus.includes("ALL" as any)));

  if (!isAllStatus && rawStatus) {
    const statuses = (Array.isArray(rawStatus) ? rawStatus : [rawStatus]).filter(
      (s) => (s as string) !== "ALL"
    );
    const includesSaved = statuses.includes("SAVED");
    if (!query.userId) {
      if (!includesSaved) {
        andFilters.push({ id: "__none__" });
      }
    } else {
      const statusCondition: Prisma.JobWhereInput = !includesSaved
        ? {
            applications: {
              some: {
                userId: query.userId,
                status: { in: statuses },
              },
            },
          }
        : {
            OR: [
              {
                applications: {
                  some: {
                    userId: query.userId,
                    status: { in: statuses },
                  },
                },
              },
              {
                applications: {
                  none: {
                    userId: query.userId,
                  },
                },
              },
            ],
          };
      andFilters.push(statusCondition);
    }
  }

  const where: Prisma.JobWhereInput = { AND: andFilters };
  const start = (page - 1) * limit;

  // Phase 1: Fetch lightweight dedupe & ranking keys across matching rows (no rawDescription,
  // normalized, formattedJd, or full relation payloads) so cross-page deduplication, totals,
  // and proposal-batch history ranking stay 100% exact.
  const lightweightRows = await prisma.job.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      userId: true,
      company: true,
      roleTitle: true,
      source: true,
      notes: true,
      isPlaceholder: true,
      createdAt: true,
      extractedRequirements: true,
      applications: {
        where: query.userId ? { userId: query.userId } : { id: "__none__" },
        select: { status: true, appliedAt: true, variantId: true },
      },
      variants: {
        where: query.userId ? { masterResume: { userId: query.userId } } : { id: "__none__" },
        select: { id: true },
      },
      coverLetters: {
        where: query.userId
          ? {
              OR: [
                { userId: query.userId },
                { variant: { masterResume: { userId: query.userId } } },
              ],
            }
          : { id: "__none__" },
        select: { id: true },
      },
      patchProposalBatches: {
        where: query.userId ? { userId: query.userId } : { id: "__none__" },
        select: { id: true },
      },
    },
  });

  const allCandidates = lightweightRows.map((job) => ({
    ...withViewerOutcome(job, query.userId),
    applications: job.applications ?? [],
  }));

  const allDeduped = collapseDuplicateTrackerJobs(allCandidates);
  const total = allDeduped.length;
  let appliedCount = 0;
  let interviewingCount = 0;
  for (const job of allDeduped) {
    if (job.status === "APPLIED" || job.status === "INTERVIEWING" || job.status === "OFFER") {
      appliedCount += 1;
    }
    if (job.status === "INTERVIEWING") {
      interviewingCount += 1;
    }
  }

  const pageSlice = allDeduped.slice(start, start + limit);
  const pageIds = pageSlice.map((job) => job.id);

  // Phase 2: Hydrate full list-view relations ONLY for the current page (<= limit rows),
  // still omitting rawDescription, normalized, and formattedJd.
  const hydratedRows =
    pageIds.length > 0
      ? await prisma.job.findMany({
          where: { id: { in: pageIds } },
          omit: {
            rawDescription: true,
            normalized: true,
            formattedJd: true,
          },
          include: jobIncludeForViewer(query.userId),
        })
      : [];

  const hydratedById = new Map(hydratedRows.map((row) => [row.id, row]));
  const deduped = pageIds
    .map((id) => hydratedById.get(id))
    .filter((row): row is (typeof hydratedRows)[number] => Boolean(row))
    .map((job) => ({
      ...withViewerOutcome(job, query.userId),
      applications: job.applications ?? [],
    }));

  const data: Array<
    Omit<
      Prisma.JobGetPayload<{ include: typeof jobListInclude }>,
      "applications" | "extractedRequirements" | "status" | "rawDescription" | "normalized" | "formattedJd"
    > & {
      status: JobStatus;
      appliedAt: Date | null;
      appliedVariantId: string | null;
      extractedRequirements: JobRequirements;
      requirementsStatus: RequirementsExtractionStatus;
      requirementsSource: JobRequirementsSource;
      isPlaceholder: boolean;
      hasFullDescription: boolean;
      salaryLabel: string | null;
    }
  > = [];

  for (const entry of deduped) {
    const {
      applications: _applications,
      rawDescription: _rawDescription,
      normalized: _normalized,
      formattedJd: _formattedJd,
      extractedRequirements,
      ...visible
    } = entry as typeof entry & {
      rawDescription?: string;
      normalized?: unknown;
      formattedJd?: unknown;
    };
    void _applications;
    void _rawDescription;
    void _normalized;
    void _formattedJd;
    const isPlaceholder = Boolean(entry.isPlaceholder);
    const reqState = parseRequirementsState(
      extractedRequirements,
      undefined,
      entry.extractFailure,
      isPlaceholder
    );
    data.push({
      ...visible,
      extractedRequirements: reqState.extractedRequirements,
      requirementsStatus: reqState.requirementsStatus,
      requirementsSource: reqState.requirementsSource,
      isPlaceholder,
      hasFullDescription: !isPlaceholder,
      salaryLabel: entry.salaryLabel ?? extractSalaryFromNotes(entry.notes, null),
    });
  }

  return {
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts: { applied: appliedCount, interviewing: interviewingCount },
    },
  };
}

export async function getJobById(
  id: string,
  viewerUserId?: string | null,
  db: DbClient = prisma
) {
  const job = await db.job.findFirst({
    where: { id, ...sharedOrSelfJobWhere(viewerUserId) },
    include: jobIncludeForViewer(viewerUserId),
  });

  if (!job) return null;

  const reqState = parseRequirementsState(
    job.extractedRequirements,
    job.rawDescription,
    job.extractFailure
  );
  const isPlaceholder = isPlaceholderDescription(job.rawDescription);

  return {
    ...withViewerOutcome(job, viewerUserId),
    extractedRequirements: reqState.extractedRequirements,
    requirementsStatus: reqState.requirementsStatus,
    requirementsSource: reqState.requirementsSource,
    isPlaceholder,
    hasFullDescription: !isPlaceholder,
    salaryLabel: extractSalaryFromNotes(job.notes, job.rawDescription),
  };
}

export async function deleteJob(id: string, userId?: string) {
  if (!userId) {
    throw new Error("Job not found");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.job.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new Error("Job not found");
    }

    const [otherProposalBatch, otherApps, variants, coverLetters] = await Promise.all([
      tx.patchProposalBatch.findFirst({
        where: { jobId: id, userId: { not: userId } },
        select: { id: true },
      }),
      tx.jobApplication.findFirst({
        where: { jobId: id, userId: { not: userId } },
        select: { id: true },
      }),
      tx.resumeVariant.findMany({
        where: { jobId: id },
        include: { masterResume: { select: { userId: true } } },
      }),
      tx.coverLetter.findMany({
        where: { jobId: id },
        select: { id: true, userId: true, variantId: true },
      }),
    ]);

    const ownedVariantIds = new Set<string>();
    let hasOtherVariants = false;
    for (const v of variants) {
      if (v.masterResume?.userId === userId) {
        ownedVariantIds.add(v.id);
      } else {
        hasOtherVariants = true;
      }
    }

    const ownedLetterIds: string[] = [];
    let hasOtherLetters = false;
    for (const cl of coverLetters) {
      const ownedDirect = cl.userId === userId;
      const ownedViaVariant =
        cl.userId == null && cl.variantId != null && ownedVariantIds.has(cl.variantId);
      if (ownedDirect || ownedViaVariant) {
        ownedLetterIds.push(cl.id);
      } else {
        hasOtherLetters = true;
      }
    }

    if (otherProposalBatch || otherApps || hasOtherVariants || hasOtherLetters) {
      throw new JobDeleteConflictError(
        "Cannot delete job posting because it has dependent proposal history or external references."
      );
    }

    await tx.patchProposalBatch.deleteMany({ where: { jobId: id, userId } });
    await tx.jobApplication.deleteMany({ where: { jobId: id, userId } });
    if (ownedLetterIds.length > 0) {
      await tx.coverLetter.deleteMany({
        where: { id: { in: ownedLetterIds } },
      });
    }
    if (ownedVariantIds.size > 0) {
      await tx.resumeVariant.deleteMany({
        where: { id: { in: Array.from(ownedVariantIds) }, masterResume: { userId } },
      });
    }

    const deleted = await tx.job.deleteMany({
      where: { id, userId },
    });
    if (deleted.count === 0) {
      throw new Error("Job not found");
    }
    return existing;
  });
}

const EMPTY_REQUIREMENTS: JobRequirements = {
  requiredSkills: [],
  preferredSkills: [],
  domainTerms: [],
};

function parseRawRequirementsObject(jsonStr: string): {
  extractedRequirements: JobRequirements;
  meta: { source: JobRequirementsSource; version?: number } | null;
} {
  try {
    const raw = JSON.parse(jsonStr) as Record<string, unknown> | null;
    const extractedRequirements = JobRequirementsSchema.parse(raw ?? {});
    const metaParsed = JobRequirementsMetaSchema.safeParse(raw?._meta);
    return {
      extractedRequirements,
      meta: metaParsed.success ? metaParsed.data : null,
    };
  } catch {
    return { extractedRequirements: { ...EMPTY_REQUIREMENTS }, meta: null };
  }
}

export function serializeRequirementsWithMeta(
  reqs: JobRequirements,
  source: JobRequirementsSource
): string {
  const validated = JobRequirementsSchema.parse(reqs);
  return JSON.stringify({
    ...validated,
    _meta: { source, version: CURRENT_REQUIREMENTS_PARSER_VERSION },
  });
}

export function isManuallyEditedRequirements(jsonStr: string): boolean {
  return parseRawRequirementsObject(jsonStr).meta?.source === "manual";
}

export function parseRequirementsState(
  jsonStr: string,
  rawDescription?: string | null,
  extractFailure?: string | null,
  isPlaceholderOverride?: boolean
): {
  extractedRequirements: JobRequirements;
  requirementsStatus: RequirementsExtractionStatus;
  requirementsSource: JobRequirementsSource;
  needsReparse: boolean;
  isManual: boolean;
} {
  const { extractedRequirements, meta } = parseRawRequirementsObject(jsonStr);
  const hasAny =
    extractedRequirements.requiredSkills.length +
      extractedRequirements.preferredSkills.length +
      extractedRequirements.domainTerms.length >
    0;
  const isPlaceholder =
    isPlaceholderOverride !== undefined
      ? isPlaceholderOverride
      : isPlaceholderDescription(rawDescription);
  const requirementsSource: JobRequirementsSource = meta
    ? meta.source
    : hasAny
      ? "auto"
      : "unparsed";
  const isManual = requirementsSource === "manual";

  const isStale =
    !isManual &&
    meta !== null &&
    (meta.source === "auto" || meta.source === "ingested") &&
    (meta.version ?? 0) < CURRENT_REQUIREMENTS_PARSER_VERSION;

  const needsReparse =
    !isManual &&
    !isPlaceholder &&
    (requirementsSource === "unparsed" || isStale);

  let requirementsStatus: RequirementsExtractionStatus;
  if (isManual) {
    requirementsStatus = "ready";
  } else if (isPlaceholder) {
    requirementsStatus = extractFailure ? "unavailable" : hasAny ? "ready" : "unparsed";
  } else if (needsReparse) {
    requirementsStatus = "unparsed";
  } else {
    requirementsStatus = "ready";
  }

  return {
    extractedRequirements,
    requirementsStatus,
    requirementsSource,
    needsReparse,
    isManual,
  };
}

export function buildHydratedJobDetail(
  job: {
    id: string;
    rawDescription: string;
    extractedRequirements: string;
    extractFailure?: string | null;
    notes?: string | null;
    company?: string | null;
    roleTitle?: string | null;
  },
  overrides?: {
    requirementsStatus?: RequirementsExtractionStatus;
    extractFailure?: string | null;
  }
): HydratedJobDetail {
  const isPlaceholder = isPlaceholderDescription(job.rawDescription);
  const extractFailure =
    overrides?.extractFailure !== undefined
      ? overrides.extractFailure
      : (job.extractFailure ?? null);
  const reqState = parseRequirementsState(
    job.extractedRequirements,
    job.rawDescription,
    extractFailure
  );
  const requirementsStatus = overrides?.requirementsStatus ?? reqState.requirementsStatus;

  return HydratedJobDetailSchema.parse({
    id: job.id,
    rawDescription: job.rawDescription,
    isPlaceholder,
    hasFullDescription: !isPlaceholder,
    extractedRequirements: reqState.extractedRequirements,
    requirementsStatus,
    requirementsSource: reqState.requirementsSource,
    extractFailure,
    notes: job.notes ?? null,
    salaryLabel: extractSalaryFromNotes(job.notes, job.rawDescription),
    company: job.company ?? null,
    roleTitle: job.roleTitle ?? null,
    location: extractLocationFromNotes(job.notes) || null,
    datePosted: extractPostingDateFromNotes(job.notes) || null,
    applyUrl: extractApplyUrlFromNotes(job.notes) || null,
  });
}



export interface CleanupStalePositionsOptions {
  maxAgeDays?: number;
  now?: Date;
  dryRun?: boolean;
}

/** A non-destructive visibility audit. Identity and all linked history stay intact. */
export async function cleanupStalePositions(options: CleanupStalePositionsOptions = {}) {
  const now = options.now ?? new Date();
  const maxAgeDays = options.maxAgeDays ?? jobMaxAgeDays();
  // Bounded pages keep memory independent of catalog and history size.
  const expired = { jobs: 0, ingestedJobs: 0, discoveredJobs: 0 };
  const preserved = { applications: 0, variants: 0, coverLetters: 0, proposalBatches: 0, linkedIngestedJobs: 0 };
  const pageSize = 500;
  for (let cursor: string | undefined; ;) {
    const rows = await prisma.job.findMany({
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: pageSize,
      select: {
        id: true,
        notes: true,
        createdAt: true,
        _count: { select: { applications: true, variants: true, coverLetters: true, patchProposalBatches: true } },
      },
    });
    for (const j of rows) {
      if (isBoardEligible(extractPostingDateFromNotes(j.notes), j.createdAt, now, maxAgeDays)) continue;
      expired.jobs++;
      if (j._count?.applications) preserved.applications++;
      if (j._count?.variants) preserved.variants++;
      if (j._count?.coverLetters) preserved.coverLetters++;
      if (j._count?.patchProposalBatches) preserved.proposalBatches++;
    }
    if (rows.length < pageSize) break;
    cursor = rows[rows.length - 1].id;
  }
  for (let cursor: string | undefined; ;) {
    const rows = await prisma.ingestedJob.findMany({
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: pageSize,
      select: { id: true, postedAt: true, createdAt: true, trackedJobId: true },
    });
    for (const j of rows) {
      if (isBoardEligible(j.postedAt ? new Date(j.postedAt).toISOString() : null, j.createdAt, now, maxAgeDays)) continue;
      expired.ingestedJobs++;
      if (j.trackedJobId) preserved.linkedIngestedJobs++;
    }
    if (rows.length < pageSize) break;
    cursor = rows[rows.length - 1].id;
  }
  for (let cursor: string | undefined; ;) {
    const rows = await prisma.discoveredJob.findMany({
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: pageSize,
      select: { id: true, datePosted: true, createdAt: true },
    });
    for (const j of rows) {
      if (!isBoardEligible(j.datePosted, j.createdAt, now, maxAgeDays)) expired.discoveredJobs++;
    }
    if (rows.length < pageSize) break;
    cursor = rows[rows.length - 1].id;
  }
  return {
    dryRun: options.dryRun ?? false,
    maxAgeDays,
    cutoffDate: new Date(now.getTime() - maxAgeDays * 86_400_000).toISOString(),
    expired,
    preserved,
    deletedJobs: 0,
    deletedIngestedJobs: 0,
    deletedDiscoveredJobs: 0,
    totalDeleted: 0,
  };
}
