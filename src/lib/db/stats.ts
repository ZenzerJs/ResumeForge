import { prisma } from "@/lib/prisma";

export interface DashboardStats {
  hasMasterResume: boolean;
  masterResumeTitle: string | null;
  evidenceCount: number;
  verifiedEvidenceCount: number;
  hasTargetJob: boolean;
  jobsCount: number;
  appliedJobsCount: number;
  variantsCount: number;
  coverLettersCount: number;
}

interface RawDashboardStatsRow {
  masterResumeTitle: string | null;
  evidenceCount: number;
  verifiedEvidenceCount: number;
  hasTargetJob: boolean;
  jobsCount: number;
  appliedJobsCount: number;
  variantsCount: number;
  coverLettersCount: number;
}

export async function getDashboardStats(userId?: string): Promise<DashboardStats> {
  if (!userId) {
    return emptyGuestStats();
  }

  try {
    if (typeof prisma.$queryRaw === "function") {
      try {
        const rows = await prisma.$queryRaw<RawDashboardStatsRow[]>`
          SELECT
            (SELECT "title" FROM "Resume" WHERE "isMaster" = true AND "userId" = ${userId} LIMIT 1) AS "masterResumeTitle",
            (SELECT COUNT(*)::int FROM "EvidenceItem" WHERE "userId" = ${userId} AND "status" <> 'archived') AS "evidenceCount",
            (SELECT COUNT(*)::int FROM "EvidenceItem" WHERE "userId" = ${userId} AND "status" = 'verified') AS "verifiedEvidenceCount",
            (
              EXISTS (SELECT 1 FROM "Job" WHERE "userId" = ${userId})
              OR EXISTS (SELECT 1 FROM "JobApplication" WHERE "userId" = ${userId})
            ) AS "hasTargetJob",
            (SELECT COUNT(*)::int FROM "JobApplication" WHERE "userId" = ${userId}) AS "jobsCount",
            (SELECT COUNT(*)::int FROM "JobApplication" WHERE "userId" = ${userId} AND "status" = 'APPLIED') AS "appliedJobsCount",
            (
              SELECT COUNT(*)::int
              FROM "ResumeVariant" rv
              INNER JOIN "Resume" r ON r."id" = rv."masterResumeId"
              WHERE r."userId" = ${userId}
            ) AS "variantsCount",
            (
              SELECT COUNT(*)::int
              FROM "CoverLetter" cl
              LEFT JOIN "ResumeVariant" rv ON rv."id" = cl."variantId"
              LEFT JOIN "Resume" r ON r."id" = rv."masterResumeId"
              WHERE cl."userId" = ${userId} OR r."userId" = ${userId}
            ) AS "coverLettersCount"
        `;
        const row = rows[0];
        if (row) {
          return {
            hasMasterResume: row.masterResumeTitle !== null,
            masterResumeTitle: row.masterResumeTitle ?? null,
            evidenceCount: Number(row.evidenceCount ?? 0),
            verifiedEvidenceCount: Number(row.verifiedEvidenceCount ?? 0),
            hasTargetJob: Boolean(row.hasTargetJob),
            jobsCount: Number(row.jobsCount ?? 0),
            appliedJobsCount: Number(row.appliedJobsCount ?? 0),
            variantsCount: Number(row.variantsCount ?? 0),
            coverLettersCount: Number(row.coverLettersCount ?? 0),
          };
        }
      } catch {
        // Fall back to Prisma queries when $queryRaw is unsupported (e.g., unit-test mocks).
      }
    }

    const [
      masterResume,
      evidenceCount,
      verifiedEvidenceCount,
      targetJob,
      jobsCount,
      appliedJobsCount,
      variantsCount,
      coverLettersCount,
    ] = await Promise.all([
      prisma.resume.findFirst({ where: { isMaster: true, userId }, select: { title: true } }),
      prisma.evidenceItem.count({ where: { status: { not: "archived" }, userId } }),
      prisma.evidenceItem.count({ where: { status: "verified", userId } }),
      prisma.job.findFirst({
        where: {
          OR: [{ userId }, { applications: { some: { userId } } }],
        },
        select: { id: true },
      }),
      prisma.jobApplication.count({ where: { userId } }),
      prisma.jobApplication.count({ where: { userId, status: "APPLIED" } }),
      prisma.resumeVariant.count({ where: { masterResume: { userId } } }),
      prisma.coverLetter.count({
        where: {
          OR: [{ userId }, { variant: { masterResume: { userId } } }],
        },
      }),
    ]);

    return {
      hasMasterResume: Boolean(masterResume),
      masterResumeTitle: masterResume?.title ?? null,
      evidenceCount,
      verifiedEvidenceCount,
      hasTargetJob: Boolean(targetJob),
      jobsCount,
      appliedJobsCount,
      variantsCount,
      coverLettersCount,
    };
  } catch (err) {
    console.warn("[getDashboardStats] Database unavailable, returning guest fallback:", err);
    return emptyGuestStats();
  }
}

export function emptyGuestStats(): DashboardStats {
  return {
    hasMasterResume: false,
    masterResumeTitle: null,
    evidenceCount: 0,
    verifiedEvidenceCount: 0,
    hasTargetJob: false,
    jobsCount: 0,
    appliedJobsCount: 0,
    variantsCount: 0,
    coverLettersCount: 0,
  };
}

const FUNNEL = ["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED"] as const;

export interface VariantOutcome {
  variantId: string | null;
  variantTitle: string;
  company: string | null;
  roleTitle: string | null;
  applications: number;
  interviews: number;
  offers: number;
  interviewRate: number;
}

export interface OutcomeStats {
  funnel: Record<(typeof FUNNEL)[number], number>;
  interviewRate: number;
  medianResponseDays: number | null;
  variants: VariantOutcome[];
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export async function getOutcomeStats(userId: string): Promise<OutcomeStats> {
  if (typeof prisma.$queryRaw === "function") {
    try {
      const [funnelRows, medianRows, variantRows] = await Promise.all([
        prisma.$queryRaw<Array<{ status: string; count: number }>>`
          SELECT "status", COUNT(*)::int AS "count"
          FROM "JobApplication"
          WHERE "userId" = ${userId}
          GROUP BY "status"
        `,
        prisma.$queryRaw<Array<{ medianDays: number | null }>>`
          WITH per_app AS (
            SELECT
              COALESCE(
                MIN(CASE WHEN e."toStatus" = 'APPLIED' THEN e."at" END),
                a."appliedAt"
              ) AS applied_at,
              MIN(
                CASE
                  WHEN e."toStatus" IN ('INTERVIEWING', 'OFFER', 'REJECTED') THEN e."at"
                END
              ) AS response_at
            FROM "JobApplication" a
            LEFT JOIN "ApplicationEvent" e ON e."applicationId" = a."id"
            WHERE a."userId" = ${userId}
            GROUP BY a."id", a."appliedAt"
          )
          SELECT
            PERCENTILE_CONT(0.5) WITHIN GROUP (
              ORDER BY EXTRACT(EPOCH FROM (response_at - applied_at)) / 86400.0
            ) AS "medianDays"
          FROM per_app
          WHERE applied_at IS NOT NULL
            AND response_at IS NOT NULL
            AND response_at >= applied_at
        `,
        prisma.$queryRaw<
          Array<{
            variantId: string | null;
            variantTitle: string;
            company: string | null;
            roleTitle: string | null;
            applications: number;
            interviews: number;
            offers: number;
          }>
        >`
          SELECT
            a."variantId" AS "variantId",
            COALESCE(MAX(v."variantTitle"), 'No variant sent') AS "variantTitle",
            CASE
              WHEN a."variantId" IS NOT NULL AND COUNT(DISTINCT j."company") = 1
                THEN MAX(j."company")
              ELSE NULL
            END AS "company",
            CASE
              WHEN a."variantId" IS NOT NULL AND COUNT(DISTINCT j."roleTitle") = 1
                THEN MAX(j."roleTitle")
              ELSE NULL
            END AS "roleTitle",
            COUNT(*)::int AS "applications",
            COUNT(*) FILTER (WHERE a."status" IN ('INTERVIEWING', 'OFFER'))::int AS "interviews",
            COUNT(*) FILTER (WHERE a."status" = 'OFFER')::int AS "offers"
          FROM "JobApplication" a
          INNER JOIN "Job" j ON j."id" = a."jobId"
          LEFT JOIN "ResumeVariant" v ON v."id" = a."variantId"
          WHERE a."userId" = ${userId}
            AND a."status" NOT IN ('SAVED', 'ARCHIVED')
          GROUP BY a."variantId"
          ORDER BY "applications" DESC
        `,
      ]);

      const funnel = {
        SAVED: 0,
        APPLIED: 0,
        INTERVIEWING: 0,
        OFFER: 0,
        REJECTED: 0,
      };
      for (const row of funnelRows) {
        if (row.status in funnel) {
          funnel[row.status as keyof typeof funnel] = Number(row.count ?? 0);
        }
      }
      const pastSaved = funnel.APPLIED + funnel.INTERVIEWING + funnel.OFFER + funnel.REJECTED;
      const interviewed = funnel.INTERVIEWING + funnel.OFFER;
      const interviewRate = pastSaved === 0 ? 0 : interviewed / pastSaved;

      const medianRaw = medianRows[0]?.medianDays;
      const medianResponseDays =
        medianRaw !== null && medianRaw !== undefined && Number.isFinite(Number(medianRaw))
          ? Number(medianRaw)
          : null;

      const variants: VariantOutcome[] = variantRows.map((row) => {
        const applications = Number(row.applications ?? 0);
        const interviews = Number(row.interviews ?? 0);
        const offers = Number(row.offers ?? 0);
        return {
          variantId: row.variantId,
          variantTitle: row.variantTitle || "No variant sent",
          company: row.company ?? null,
          roleTitle: row.roleTitle ?? null,
          applications,
          interviews,
          offers,
          interviewRate: applications === 0 ? 0 : interviews / applications,
        };
      });

      return { funnel, interviewRate, medianResponseDays, variants };
    } catch {
      // Fall back to narrow Prisma select when $queryRaw is unsupported (e.g., unit-test mocks).
    }
  }

  const apps = await prisma.jobApplication.findMany({
    where: { userId },
    select: {
      status: true,
      appliedAt: true,
      variantId: true,
      job: { select: { company: true, roleTitle: true } },
      variant: { select: { id: true, variantTitle: true } },
      events: { select: { toStatus: true, at: true }, orderBy: { at: "asc" } },
    },
  });

  const funnel = {
    SAVED: 0,
    APPLIED: 0,
    INTERVIEWING: 0,
    OFFER: 0,
    REJECTED: 0,
  };
  for (const app of apps) {
    if (app.status in funnel) funnel[app.status as keyof typeof funnel] += 1;
  }
  const pastSaved = funnel.APPLIED + funnel.INTERVIEWING + funnel.OFFER + funnel.REJECTED;
  const interviewed = funnel.INTERVIEWING + funnel.OFFER;
  const interviewRate = pastSaved === 0 ? 0 : interviewed / pastSaved;

  const responseDays: number[] = [];
  for (const app of apps) {
    const appliedEvent = app.events.find((event) => event.toStatus === "APPLIED");
    const appliedAt = appliedEvent?.at ?? app.appliedAt;
    const response = app.events.find((event) =>
      event.toStatus === "INTERVIEWING" || event.toStatus === "OFFER" || event.toStatus === "REJECTED"
    );
    if (!appliedAt || !response) continue;
    const days = (response.at.getTime() - new Date(appliedAt).getTime()) / 86_400_000;
    if (days >= 0) responseDays.push(days);
  }

  const groups = new Map<string, VariantOutcome>();
  for (const app of apps) {
    if (app.status === "SAVED" || app.status === "ARCHIVED") continue;
    const key = app.variantId ?? "none";
    const current = groups.get(key) ?? {
      variantId: app.variantId,
      variantTitle: app.variant?.variantTitle ?? "No variant sent",
      company: app.variantId ? app.job.company : null,
      roleTitle: app.variantId ? app.job.roleTitle : null,
      applications: 0,
      interviews: 0,
      offers: 0,
      interviewRate: 0,
    };
    if (current.applications > 0) {
      if (current.company && current.company !== app.job.company) current.company = null;
      if (current.roleTitle && current.roleTitle !== app.job.roleTitle) current.roleTitle = null;
    }
    current.applications += 1;
    if (app.status === "INTERVIEWING" || app.status === "OFFER") current.interviews += 1;
    if (app.status === "OFFER") current.offers += 1;
    current.interviewRate = current.applications === 0 ? 0 : current.interviews / current.applications;
    groups.set(key, current);
  }

  return {
    funnel,
    interviewRate,
    medianResponseDays: median(responseDays),
    variants: [...groups.values()].sort((a, b) => b.applications - a.applications),
  };
}
