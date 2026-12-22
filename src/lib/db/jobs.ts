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

const AUTO_IMPORT_NOTE_SEGMENT_PG_RE =
  "^(tier\\s*\\d+\\s*bulk\\s*import|ingested\\s+from\\s+.+|(location|workplace|apply(\\s*link)?|(date\\s*)?posted|salary|status|source|external\\s*id|requisition\\s*id|tier\\s*\\d+[^:]*)\\s*:.*)$";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

interface Phase1PostgresRow {
  total: number;
  applied_count: number;
  interviewing_count: number;
  job_id: string | null;
}

interface Phase1PostgresParams {
  viewerUserId?: string | null;
  scope?: JobListScope;
  expiryCutoff: Date;
  withinCutoff: Date | null;
  trimmedQ?: string;
  qFtsIds: string[] | null;
  trimmedLoc?: string;
  locFtsIds: string[] | null;
  workplace: WorkplaceFilter;
  statuses: JobStatus[] | null;
  limit: number;
  start: number;
}

interface Phase1Result {
  total: number;
  appliedCount: number;
  interviewingCount: number;
  pageIds: string[];
}

async function queryJobsListPhase1Postgres(
  params: Phase1PostgresParams
): Promise<Phase1Result | null> {
  if (typeof prisma.$queryRaw !== "function") {
    return null;
  }

  const {
    viewerUserId,
    scope,
    expiryCutoff,
    withinCutoff,
    trimmedQ,
    qFtsIds,
    trimmedLoc,
    locFtsIds,
    workplace,
    statuses,
    limit,
    start,
  } = params;

  if (statuses && !viewerUserId && !statuses.includes("SAVED")) {
    return { total: 0, appliedCount: 0, interviewingCount: 0, pageIds: [] };
  }

  const viewerArtifactCteSql = viewerUserId
    ? Prisma.sql`viewer_artifact_jobs AS MATERIALIZED (
        SELECT DISTINCT rv."jobId" AS job_id
        FROM "ResumeVariant" rv
        INNER JOIN "Resume" r ON r."id" = rv."masterResumeId"
        WHERE r."userId" = ${viewerUserId}
        UNION
        SELECT DISTINCT cl."jobId" AS job_id
        FROM "CoverLetter" cl
        LEFT JOIN "ResumeVariant" rv ON rv."id" = cl."variantId"
        LEFT JOIN "Resume" r ON r."id" = rv."masterResumeId"
        WHERE cl."userId" = ${viewerUserId} OR r."userId" = ${viewerUserId}
        UNION
        SELECT DISTINCT ppb."jobId" AS job_id
        FROM "PatchProposalBatch" ppb
        WHERE ppb."userId" = ${viewerUserId}
      ),`
    : Prisma.empty;

  const appJoinSql = viewerUserId
    ? Prisma.sql`LEFT JOIN "JobApplication" ja ON ja."jobId" = j."id" AND ja."userId" = ${viewerUserId}
      LEFT JOIN viewer_artifact_jobs va ON va.job_id = j."id"`
    : Prisma.empty;

  const viewerStatusSql = viewerUserId
    ? Prisma.sql`COALESCE(ja."status", 'SAVED')`
    : Prisma.sql`'SAVED'::text`;

  const hasUserNotesOnFilteredSql = Prisma.sql`(
    f."notes" IS NOT NULL
    AND btrim(f."notes") <> ''
    AND EXISTS (
      SELECT 1
      FROM unnest(string_to_array(replace(f."notes", E'\\n', '|'), '|')) AS raw_seg
      CROSS JOIN LATERAL (SELECT lower(btrim(raw_seg)) AS s) AS t
      WHERE t.s <> ''
        AND t.s NOT LIKE 'location:%'
        AND t.s NOT LIKE 'apply link:%'
        AND t.s NOT LIKE 'apply:%'
        AND t.s NOT LIKE 'ingested from %'
        AND t.s NOT LIKE 'date posted:%'
        AND t.s NOT LIKE 'posted:%'
        AND t.s NOT LIKE 'salary:%'
        AND t.s NOT LIKE 'workplace:%'
        AND t.s NOT LIKE 'status:%'
        AND t.s NOT LIKE 'source:%'
        AND t.s NOT LIKE 'external id:%'
        AND t.s NOT LIKE 'requisition id:%'
        AND t.s <> 'tier 1 bulk import'
        AND position('tier 2 fetched' in t.s) = 0
        AND t.s !~ ${AUTO_IMPORT_NOTE_SEGMENT_PG_RE}
    )
  )`;

  const viewerArtifactCheckSql = viewerUserId
    ? Prisma.sql`(ja."id" IS NOT NULL OR va.job_id IS NOT NULL)`
    : null;

  const hasViewerArtifactBoolSql = viewerArtifactCheckSql ?? Prisma.sql`FALSE`;

  const notExpiredSql = Prisma.sql`(j."postedAt" >= ${expiryCutoff} OR (j."postedAt" IS NULL AND j."createdAt" >= ${expiryCutoff}))`;

  const whereClauses: Prisma.Sql[] = [
    viewerUserId
      ? Prisma.sql`(j."userId" IS NULL OR j."userId" = ${viewerUserId})`
      : Prisma.sql`j."userId" IS NULL`,
  ];

  if (scope === "tracked" && viewerUserId && viewerArtifactCheckSql) {
    whereClauses.push(Prisma.sql`(j."userId" = ${viewerUserId} OR ${viewerArtifactCheckSql})`);
  } else if (viewerUserId && viewerArtifactCheckSql) {
    whereClauses.push(
      Prisma.sql`(${notExpiredSql} OR j."userId" = ${viewerUserId} OR ${viewerArtifactCheckSql})`
    );
  } else {
    whereClauses.push(notExpiredSql);
  }

  if (trimmedQ) {
    const qLike = `%${escapeLikePattern(trimmedQ)}%`;
    const qOr: Prisma.Sql[] = [
      Prisma.sql`j."company" ILIKE ${qLike} ESCAPE '\\'`,
      Prisma.sql`j."roleTitle" ILIKE ${qLike} ESCAPE '\\'`,
      Prisma.sql`j."notes" ILIKE ${qLike} ESCAPE '\\'`,
    ];
    if (qFtsIds !== null) {
      if (qFtsIds.length > 0) {
        qOr.push(Prisma.sql`j."id" = ANY(${qFtsIds}::text[])`);
      }
    } else {
      qOr.push(Prisma.sql`j."rawDescription" ILIKE ${qLike} ESCAPE '\\'`);
    }
    whereClauses.push(Prisma.sql`(${Prisma.join(qOr, " OR ")})`);
  }

  let locCandidatesCteSql: Prisma.Sql = Prisma.empty;
  let locCandidatesJoinSql: Prisma.Sql = Prisma.empty;

  if (trimmedLoc) {
    const locLike = `%${escapeLikePattern(trimmedLoc)}%`;
    if (locFtsIds !== null) {
      if (locFtsIds.length > 0) {
        locCandidatesCteSql = Prisma.sql`loc_candidates AS (
          SELECT j_n."id" FROM "Job" j_n WHERE j_n."notes" ILIKE ${locLike} ESCAPE '\\'
          UNION
          SELECT j_d."id" FROM "Job" j_d
          WHERE j_d."id" = ANY(${locFtsIds}::text[])
            AND j_d."rawDescription" ILIKE ${locLike} ESCAPE '\\'
        ),`;
        locCandidatesJoinSql = Prisma.sql`INNER JOIN loc_candidates lc ON lc."id" = j."id"`;
      } else {
        whereClauses.push(Prisma.sql`j."notes" ILIKE ${locLike} ESCAPE '\\'`);
      }
    } else {
      whereClauses.push(
        Prisma.sql`(j."notes" ILIKE ${locLike} ESCAPE '\\' OR j."rawDescription" ILIKE ${locLike} ESCAPE '\\')`
      );
    }
  }

  if (withinCutoff) {
    whereClauses.push(
      Prisma.sql`(j."postedAt" >= ${withinCutoff} OR (j."postedAt" IS NULL AND j."createdAt" >= ${withinCutoff}))`
    );
  }

  if (workplace === "remote") {
    whereClauses.push(
      Prisma.sql`(j."workplaceType" = 'REMOTE'::"WorkplaceType" OR j."notes" ILIKE '%remote%')`
    );
  } else if (workplace === "hybrid") {
    whereClauses.push(
      Prisma.sql`(j."workplaceType" = 'HYBRID'::"WorkplaceType" OR j."notes" ILIKE '%hybrid%')`
    );
  } else if (workplace === "onsite") {
    whereClauses.push(
      Prisma.sql`(
        j."workplaceType" = 'ON_SITE'::"WorkplaceType"
        OR (
          j."workplaceType" = 'UNSPECIFIED'::"WorkplaceType"
          AND j."notes" ILIKE '%Location:%'
          AND j."notes" NOT ILIKE '%remote%'
          AND j."notes" NOT ILIKE '%hybrid%'
        )
      )`
    );
  }

  if (statuses && viewerUserId) {
    if (!statuses.includes("SAVED")) {
      whereClauses.push(Prisma.sql`ja."status" = ANY(${statuses}::text[])`);
    } else {
      whereClauses.push(Prisma.sql`COALESCE(ja."status", 'SAVED') = ANY(${statuses}::text[])`);
    }
  }

  const whereSql = Prisma.join(whereClauses, " AND ");

  const locBucketSql = Prisma.sql`CASE
    WHEN f."notes" IS NULL OR position('location:' in lower(f."notes")) = 0 THEN ''
    ELSE (
      CASE
        WHEN btrim(split_part(split_part(split_part(split_part(split_part(lower(f."notes"), 'location:', 2), '|', 1), E'\\n', 1), ';', 1), ',', 1), E' ()\\t\\r')
          IN ('', 'remote', 'hybrid', 'on-site', 'onsite', 'canada', 'usa', 'united states', 'us', 'north america', 'americas', 'worldwide', 'anywhere', 'global', 'unspecified', 'unknown', 'location unlisted', 'n/a', 'na', 'none')
        THEN ''
        ELSE btrim(split_part(split_part(split_part(split_part(split_part(lower(f."notes"), 'location:', 2), '|', 1), E'\\n', 1), ';', 1), ',', 1), E' ()\\t\\r')
      END
    )
  END`;

  let rows: Phase1PostgresRow[];
  try {
    rows = await prisma.$queryRaw<Phase1PostgresRow[]>`
      WITH ${viewerArtifactCteSql}
      ${locCandidatesCteSql}
      filtered AS MATERIALIZED (
        SELECT
          j."id",
          j."createdAt",
          j."dedupeKey",
          j."notes",
          j."source",
          j."userId",
          j."isPlaceholder" AS is_placeholder,
          ${viewerStatusSql} AS viewer_status,
          ${hasViewerArtifactBoolSql} AS has_viewer_artifact,
          COUNT(*) OVER (
            PARTITION BY COALESCE(NULLIF(NULLIF(j."dedupeKey", ''), '::'), 'row:' || j."id")
          ) AS dk_count
        FROM "Job" j
        ${locCandidatesJoinSql}
        ${appJoinSql}
        WHERE ${whereSql}
      ),
      dup_enriched AS MATERIALIZED (
        SELECT
          f."id",
          f."createdAt",
          f."dedupeKey",
          f.viewer_status,
          (f.has_viewer_artifact OR ${hasUserNotesOnFilteredSql}) AS has_history,
          (lower(btrim(COALESCE(f."source", ''))) IN ('pasted', 'manual') OR f."userId" IS NOT NULL) AS is_user_created,
          f.is_placeholder,
          ${locBucketSql} AS loc_bucket
        FROM filtered f
        WHERE f.dk_count > 1
      ),
      scored AS (
        SELECT
          d."id",
          d."createdAt",
          d.viewer_status,
          d.has_history,
          (
            (CASE WHEN d.has_history THEN 1000 ELSE 0 END)
            + (CASE WHEN d.is_user_created THEN 300 ELSE 0 END)
            + (CASE WHEN NOT d.is_placeholder THEN 100 ELSE 0 END)
          ) AS candidate_rank,
          CASE
            WHEN d."dedupeKey" LIKE 'req:%' OR d."dedupeKey" LIKE 'http%' THEN 'req:' || d."dedupeKey" || '::' || d.loc_bucket
            WHEN d.has_history OR d.is_user_created THEN 'row:' || d."id"
            ELSE 'ct:' || d."dedupeKey" || '::' || d.loc_bucket
          END AS dedupe_group,
          CASE
            WHEN (d."dedupeKey" LIKE 'req:%' OR d."dedupeKey" LIKE 'http%') AND d.has_history THEN 'hist:' || d."id"
            WHEN d."dedupeKey" LIKE 'req:%' OR d."dedupeKey" LIKE 'http%' THEN 'req:' || d."dedupeKey" || '::' || d.loc_bucket
            WHEN d.has_history OR d.is_user_created THEN 'row:' || d."id"
            ELSE 'ct:' || d."dedupeKey" || '::' || d.loc_bucket
          END AS partition_key
        FROM dup_enriched d
      ),
      grouped AS (
        SELECT
          s."id",
          s."createdAt",
          s.viewer_status,
          s.has_history,
          s.candidate_rank,
          s.partition_key,
          BOOL_OR(s.has_history) OVER (PARTITION BY s.dedupe_group) AS group_has_history
        FROM scored s
      ),
      deduped_dups AS (
        SELECT DISTINCT ON (g.partition_key)
          g."id",
          g."createdAt",
          g.viewer_status
        FROM grouped g
        WHERE g.has_history OR NOT g.group_has_history
        ORDER BY g.partition_key, g.candidate_rank DESC, g."createdAt" DESC, g."id" DESC
      ),
      deduped AS MATERIALIZED (
        SELECT f."id", f."createdAt", f.viewer_status
        FROM filtered f
        WHERE f.dk_count = 1
        UNION ALL
        SELECT d."id", d."createdAt", d.viewer_status
        FROM deduped_dups d
      ),
      agg AS (
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE viewer_status IN ('APPLIED', 'INTERVIEWING', 'OFFER'))::int AS applied_count,
          COUNT(*) FILTER (WHERE viewer_status = 'INTERVIEWING')::int AS interviewing_count
        FROM deduped
      ),
      paged AS (
        SELECT d."id", d."createdAt"
        FROM deduped d
        ORDER BY d."createdAt" DESC, d."id" DESC
        LIMIT ${limit} OFFSET ${start}
      )
      SELECT
        a.total,
        a.applied_count,
        a.interviewing_count,
        p."id" AS job_id
      FROM agg a
      LEFT JOIN paged p ON TRUE
      ORDER BY p."createdAt" DESC NULLS LAST, p."id" DESC NULLS LAST
    `;
  } catch {
    return null;
  }

  if (!Array.isArray(rows)) {
    return null;
  }

  const first = rows[0];
  const total = Number(first?.total ?? 0);
  const appliedCount = Number(first?.applied_count ?? 0);
  const interviewingCount = Number(first?.interviewing_count ?? 0);
  const pageIds = rows
    .map((r) => r.job_id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  return { total, appliedCount, interviewingCount, pageIds };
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

  const now = new Date();
  const postedWithin = query.postedWithin ?? "all";
  const workplace = query.workplace ?? "all";
  const expiryCutoff = new Date(now.getTime() - jobMaxAgeDays() * 86_400_000);
  const withinCutoff =
    postedWithin !== "all"
      ? new Date(now.getTime() - WITHIN_DAYS[postedWithin] * 86_400_000)
      : null;

  const trimmedQ = query.q?.trim();
  const trimmedLoc = query.location?.trim();

  const [qFtsIds, locFtsIds] = await Promise.all([
    trimmedQ
      ? findFtsMatchingJobIds(trimmedQ, { userId: query.userId ?? undefined })
      : Promise.resolve(null),
    trimmedLoc
      ? findFtsMatchingJobIds(trimmedLoc, { userId: query.userId ?? undefined })
      : Promise.resolve(null),
  ]);

  const rawStatus = query.status;
  const isAllStatus =
    !rawStatus ||
    rawStatus === "ALL" ||
    (Array.isArray(rawStatus) && (rawStatus.length === 0 || (rawStatus as string[]).includes("ALL")));

  const statuses: JobStatus[] | null =
    !isAllStatus && rawStatus
      ? (Array.isArray(rawStatus) ? rawStatus : [rawStatus]).filter(
          (s) => (s as string) !== "ALL"
        )
      : null;

  const start = (page - 1) * limit;

  // Phase 1 (PostgreSQL): Filter, deduplicate, aggregate counts, and paginate in Postgres
  // so only <= limit Job IDs cross the wire.
  let phase1 = await queryJobsListPhase1Postgres({
    viewerUserId: query.userId,
    scope: query.scope,
    expiryCutoff,
    withinCutoff,
    trimmedQ,
    qFtsIds,
    trimmedLoc,
    locFtsIds,
    workplace,
    statuses,
    limit,
    start,
  });

  if (!phase1) {
    // Fallback path when prisma.$queryRaw is unavailable (unit-test mocks).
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
      const locOr: Prisma.JobWhereInput[] = [
        { notes: { contains: trimmedLoc, mode: "insensitive" } },
      ];
      if (locFtsIds !== null) {
        if (locFtsIds.length > 0) {
          locOr.push({
            AND: [
              { id: { in: locFtsIds } },
              { rawDescription: { contains: trimmedLoc, mode: "insensitive" } },
            ],
          });
        }
      } else {
        locOr.push({ rawDescription: { contains: trimmedLoc, mode: "insensitive" } });
      }
      andFilters.push({ OR: locOr });
    }

    if (withinCutoff) {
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

    if (statuses) {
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

    const pageIds = allDeduped.slice(start, start + limit).map((job) => job.id);
    phase1 = { total, appliedCount, interviewingCount, pageIds };
  }

  const { total, appliedCount, interviewingCount, pageIds } = phase1;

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
  const orderedHydrated = pageIds
    .map((id) => hydratedById.get(id))
    .filter((row): row is (typeof hydratedRows)[number] => Boolean(row))
    .map((job) => ({
      ...withViewerOutcome(job, query.userId),
      applications: job.applications ?? [],
    }));
  const deduped = collapseDuplicateTrackerJobs(orderedHydrated);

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
  const cutoffMs = now.getTime() - maxAgeDays * 86_400_000;
  const cutoffDate = new Date(cutoffMs).toISOString();
  // Stored timestamps have millisecond precision; ceil before a strict < query
  // to match the legacy numeric eligibility test even at a fractional cutoff.
  const cutoff = new Date(Math.ceil(cutoffMs));
  const pageSize = 500;

  const auditJobs = async () => {
    // The original audit used dates in notes, or createdAt if none was usable.
    // Non-null postedAt does not certify a parse: the historical migration
    // backfilled relative dates as createdAt and truncated ISO timestamps to a day.
    const expiredNoNotesWhere: Prisma.JobWhereInput = {
      notes: null,
      createdAt: { lt: cutoff },
    };

    const auditJobsWithNotes = async () => {
      let jobs = 0;
      let applications = 0;
      let variants = 0;
      let coverLetters = 0;
      let proposalBatches = 0;
      for (let cursorId: string | undefined; ;) {
        const rows = await prisma.job.findMany({
          where: {
            notes: { not: null },
            ...(cursorId ? { id: { gt: cursorId } } : {}),
          },
          orderBy: { id: "asc" },
          take: pageSize,
          select: { id: true, notes: true, createdAt: true },
        });
        const expiredIds = rows
          .filter((j) => !isBoardEligible(extractPostingDateFromNotes(j.notes), j.createdAt, now, maxAgeDays))
          .map((j) => j.id);
        jobs += expiredIds.length;
        // Count relationships before advancing so neither the rows nor their IDs accumulate.
        if (expiredIds.length > 0) {
          const pageWhere = { id: { in: expiredIds } };
          const [pageApps, pageVariants, pageLetters, pageBatches] = await Promise.all([
            prisma.job.count({ where: { ...pageWhere, applications: { some: {} } } }),
            prisma.job.count({ where: { ...pageWhere, variants: { some: {} } } }),
            prisma.job.count({ where: { ...pageWhere, coverLetters: { some: {} } } }),
            prisma.job.count({ where: { ...pageWhere, patchProposalBatches: { some: {} } } }),
          ]);
          applications += pageApps;
          variants += pageVariants;
          coverLetters += pageLetters;
          proposalBatches += pageBatches;
        }
        if (rows.length < pageSize) break;
        cursorId = rows[rows.length - 1].id;
      }
      return { jobs, applications, variants, coverLetters, proposalBatches };
    };

    const [
      indexedExpired,
      indexedApplications,
      indexedVariants,
      indexedCoverLetters,
      indexedProposalBatches,
      legacy,
    ] = await Promise.all([
      prisma.job.count({ where: expiredNoNotesWhere }),
      prisma.job.count({ where: { AND: [expiredNoNotesWhere, { applications: { some: {} } }] } }),
      prisma.job.count({ where: { AND: [expiredNoNotesWhere, { variants: { some: {} } }] } }),
      prisma.job.count({ where: { AND: [expiredNoNotesWhere, { coverLetters: { some: {} } }] } }),
      prisma.job.count({ where: { AND: [expiredNoNotesWhere, { patchProposalBatches: { some: {} } }] } }),
      auditJobsWithNotes(),
    ]);

    return {
      jobs: indexedExpired + legacy.jobs,
      applications: indexedApplications + legacy.applications,
      variants: indexedVariants + legacy.variants,
      coverLetters: indexedCoverLetters + legacy.coverLetters,
      proposalBatches: indexedProposalBatches + legacy.proposalBatches,
    };
  };

  const auditIngestedJobs = async () => {
    const expiredWhere: Prisma.IngestedJobWhereInput = {
      OR: [
        { postedAt: { lt: cutoff, lte: now } },
        {
          AND: [
            { OR: [{ postedAt: null }, { postedAt: { gt: now } }] },
            { createdAt: { lt: cutoff } },
          ],
        },
      ],
    };

    const [ingestedJobs, linkedIngestedJobs] = await Promise.all([
      prisma.ingestedJob.count({ where: expiredWhere }),
      prisma.ingestedJob.count({ where: { AND: [expiredWhere, { trackedJobId: { not: null } }] } }),
    ]);

    return { ingestedJobs, linkedIngestedJobs };
  };

  const auditDiscoveredJobs = async () => {
    // Use the raw listing date whenever present, including when a promoted
    // date exists. Only absent raw dates have an unambiguous createdAt fallback.
    const expiredNoRawDateWhere: Prisma.DiscoveredJobWhereInput = {
      datePosted: null,
      createdAt: { lt: cutoff },
    };

    const countExpiredWithRawDate = async (): Promise<number> => {
      let legacyExpired = 0;
      for (let cursorId: string | undefined; ;) {
        const rows = await prisma.discoveredJob.findMany({
          where: {
            datePosted: { not: null },
            ...(cursorId ? { id: { gt: cursorId } } : {}),
          },
          orderBy: { id: "asc" },
          take: pageSize,
          select: { id: true, datePosted: true, createdAt: true },
        });
        for (const j of rows) {
          if (!isBoardEligible(j.datePosted, j.createdAt, now, maxAgeDays)) legacyExpired++;
        }
        if (rows.length < pageSize) break;
        cursorId = rows[rows.length - 1].id;
      }
      return legacyExpired;
    };

    const [indexedExpired, legacyExpired] = await Promise.all([
      prisma.discoveredJob.count({ where: expiredNoRawDateWhere }),
      countExpiredWithRawDate(),
    ]);

    return { discoveredJobs: indexedExpired + legacyExpired };
  };

  const [jobAudit, ingestedAudit, discoveredAudit] = await Promise.all([
    auditJobs(),
    auditIngestedJobs(),
    auditDiscoveredJobs(),
  ]);

  return {
    dryRun: options.dryRun ?? false,
    maxAgeDays,
    cutoffDate,
    expired: {
      jobs: jobAudit.jobs,
      ingestedJobs: ingestedAudit.ingestedJobs,
      discoveredJobs: discoveredAudit.discoveredJobs,
    },
    preserved: {
      applications: jobAudit.applications,
      variants: jobAudit.variants,
      coverLetters: jobAudit.coverLetters,
      proposalBatches: jobAudit.proposalBatches,
      linkedIngestedJobs: ingestedAudit.linkedIngestedJobs,
    },
    deletedJobs: 0,
    deletedIngestedJobs: 0,
    deletedDiscoveredJobs: 0,
    totalDeleted: 0,
  };
}
