import { prisma } from "@/lib/prisma";
import {
  normalizeApplicationEvent,
  sortApplicationEvents,
  type ApplicationEventTimelineItem,
} from "@/lib/applications/event-history";
import {
  buildOutcomeCohort,
  buildOutcomeVariantComparisons,
  type OutcomeCohort,
  type OutcomeDateWindow,
  type OutcomeVariantComparison,
} from "@/lib/applications/outcome-insights";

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

export async function getDashboardStats(userId?: string): Promise<DashboardStats> {
  try {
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
      userId
        ? prisma.resume.findFirst({ where: { isMaster: true, userId }, select: { title: true } })
        : Promise.resolve(null),
      userId
        ? prisma.evidenceItem.count({ where: { status: { not: "archived" }, userId } })
        : Promise.resolve(0),
      userId
        ? prisma.evidenceItem.count({ where: { status: "verified", userId } })
        : Promise.resolve(0),
      userId
        ? prisma.job.findFirst({
            where: {
              OR: [
                { userId },
                { applications: { some: { userId } } },
              ],
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      userId
        ? prisma.jobApplication.count({ where: { userId } })
        : Promise.resolve(0),
      userId
        ? prisma.jobApplication.count({ where: { userId, status: "APPLIED" } })
        : Promise.resolve(0),
      userId
        ? prisma.resumeVariant.count({ where: { masterResume: { userId } } })
        : Promise.resolve(0),
      userId
        ? prisma.coverLetter.count({
            where: {
              OR: [{ userId }, { variant: { masterResume: { userId } } }],
            },
          })
        : Promise.resolve(0),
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

export type VariantOutcome = OutcomeVariantComparison;

export interface OutcomeStats {
  funnel: Record<(typeof FUNNEL)[number], number>;
  interviewRate: number;
  medianResponseDays: number | null;
  variants: VariantOutcome[];
  recentEvents: ApplicationEventTimelineItem[];
  cohort: OutcomeCohort;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export async function getOutcomeStats(
  userId: string,
  window: OutcomeDateWindow = {},
): Promise<OutcomeStats> {
  const apps = await prisma.jobApplication.findMany({
    where: { userId },
    include: {
      job: { select: { company: true, roleTitle: true, source: true } },
      variant: { select: { id: true, variantTitle: true } },
      events: { orderBy: { at: "asc" } },
    },
  });

  const cohort = buildOutcomeCohort(apps, window);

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

  const responseDays = cohort.applications.flatMap((application) => {
    if (!application.firstResponseAt) return [];
    const days = (
      new Date(application.firstResponseAt).getTime() - new Date(application.submittedAt).getTime()
    ) / 86_400_000;
    return days >= 0 ? [days] : [];
  });

  const recentEvents = sortApplicationEvents(
    apps.flatMap((app) =>
      app.events
        .map((event) => normalizeApplicationEvent(event, app.jobId))
        .filter((event): event is ApplicationEventTimelineItem => Boolean(event)),
    ),
  ).slice(-8).reverse();

  return {
    funnel,
    interviewRate: cohort.rates.interview.value,
    medianResponseDays: median(responseDays),
    variants: buildOutcomeVariantComparisons(cohort.applications),
    recentEvents,
    cohort,
  };
}
