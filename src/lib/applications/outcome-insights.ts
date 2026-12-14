import {
  effectiveApplicationEvents,
  normalizeApplicationEvent,
  statusForEventType,
  type ApplicationEventTimelineItem,
} from "@/lib/applications/event-history";

export const MINIMUM_OUTCOME_COHORT_SIZE = 10;

export const OUTCOME_RESPONSE_EVENT_TYPES = [
  "interview",
  "offer",
  "rejection",
  "response",
] as const;

export type OutcomeResponseEventType = (typeof OUTCOME_RESPONSE_EVENT_TYPES)[number];

export type OutcomeApplicationState =
  | "interview"
  | "offer"
  | "rejected"
  | "response"
  | "pending"
  | "unknown";

export interface OutcomeDateWindow {
  from?: Date | null;
  to?: Date | null;
}

export interface OutcomeRate {
  numerator: number;
  denominator: number;
  value: number;
}

export interface OutcomeApplicationRecord {
  id: string;
  jobId: string;
  status?: string | null;
  appliedAt?: Date | string | null;
  submittedAt?: Date | string | null;
  variantId?: string | null;
  job?: {
    company?: string | null;
    roleTitle?: string | null;
    source?: string | null;
  } | null;
  variant?: {
    id?: string | null;
    variantTitle?: string | null;
  } | null;
  events?: unknown[] | null;
}

export interface OutcomeCohortApplication {
  applicationId: string;
  jobId: string;
  company: string | null;
  roleTitle: string | null;
  status: string;
  variantId: string | null;
  variantTitle: string;
  submittedAt: string;
  outcome: OutcomeApplicationState;
  hadInterview: boolean;
  firstResponseAt: string | null;
  latestResponseAt: string | null;
  latestResponseEventType: OutcomeResponseEventType | null;
  correctionCount: number;
  duplicateEventsIgnored: number;
}

export interface OutcomeCohort {
  definition: {
    cohort: string;
    response: string;
    minimumSampleSize: number;
  };
  window: {
    from: string | null;
    to: string | null;
  };
  counts: {
    submitted: number;
    interviews: number;
    responses: number;
    pending: number;
    unknown: number;
    offers: number;
    rejections: number;
    employerResponses: number;
  };
  rates: {
    interview: OutcomeRate;
    response: OutcomeRate;
  };
  sample: {
    size: number;
    minimum: number;
    sufficient: boolean;
    trendsSuppressed: boolean;
  };
  excluded: {
    notSubmitted: number;
    missingSubmissionDate: number;
    synthetic: number;
    archived: number;
    outsideWindow: number;
  };
  applications: OutcomeCohortApplication[];
  insightNotes: string[];
}

export interface OutcomeVariantComparison {
  variantId: string | null;
  variantTitle: string;
  company: string | null;
  roleTitle: string | null;
  applications: number;
  interviews: number;
  offers: number;
  interviewRate: number;
}

const OUTCOME_DEFINITION = {
  cohort:
    "Submitted applications grouped by the effective applied event occurredAt, falling back to submittedAt or application.appliedAt.",
  response:
    "Only effective interview, offer, rejection, or explicit employer response events count. Exports and saved drafts never count.",
  minimumSampleSize: MINIMUM_OUTCOME_COHORT_SIZE,
} as const;

const RESPONSE_EVENT_TYPES = new Set<string>(OUTCOME_RESPONSE_EVENT_TYPES);

function timestampMs(value: Date | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = value instanceof Date ? value : new Date(value);
  const time = parsed.getTime();
  return Number.isNaN(time) ? null : time;
}

function isoFromTimestamp(time: number): string {
  return new Date(time).toISOString();
}

function rate(numerator: number, denominator: number): OutcomeRate {
  return {
    numerator,
    denominator,
    value: denominator === 0 ? 0 : numerator / denominator,
  };
}

function normalizeRecordEvents(record: OutcomeApplicationRecord): ApplicationEventTimelineItem[] {
  return (record.events ?? [])
    .map((event) => normalizeApplicationEvent(event, record.jobId))
    .filter((event): event is ApplicationEventTimelineItem => Boolean(event));
}

function snapshotSignature(event: ApplicationEventTimelineItem): string {
  const ref = event.snapshotRef;
  if (!ref) return "";
  return [ref.variantId ?? "", ref.packageHash ?? "", ref.revision ?? ""].join("\u001f");
}

export function dedupeOutcomeEvents(events: readonly ApplicationEventTimelineItem[]): {
  events: ApplicationEventTimelineItem[];
  duplicatesIgnored: number;
} {
  const effective = effectiveApplicationEvents(events);
  const seenIdempotencyKeys = new Map<string, number>();
  const seenOccurrences = new Map<string, number>();
  const deduped: ApplicationEventTimelineItem[] = [];
  let duplicatesIgnored = 0;

  const preferCorrection = (index: number, event: ApplicationEventTimelineItem) => {
    if (!deduped[index].correctedFromEventId && event.correctedFromEventId) {
      deduped[index] = event;
    }
  };

  for (const event of effective) {
    if (event.idempotencyKey) {
      const existingIndex = seenIdempotencyKeys.get(event.idempotencyKey);
      if (existingIndex !== undefined) {
        preferCorrection(existingIndex, event);
        duplicatesIgnored += 1;
        continue;
      }
    }

    const occurrenceKey = [
      event.eventType,
      event.occurredAt,
      snapshotSignature(event),
    ].join("\u001e");
    const existingOccurrenceIndex = seenOccurrences.get(occurrenceKey);
    if (existingOccurrenceIndex !== undefined) {
      preferCorrection(existingOccurrenceIndex, event);
      duplicatesIgnored += 1;
      continue;
    }

    const index = deduped.length;
    if (event.idempotencyKey) seenIdempotencyKeys.set(event.idempotencyKey, index);
    seenOccurrences.set(occurrenceKey, index);
    deduped.push(event);
  }

  return { events: deduped, duplicatesIgnored };
}

export function isSyntheticOutcomeApplication(record: OutcomeApplicationRecord): boolean {
  const source = record.job?.source?.trim().toLowerCase() ?? "";
  if (/^(?:synthetic|test|fixture|demo)(?:[-_\s].*)?$/.test(source)) return true;

  const ids = [record.id, record.jobId].filter(Boolean).join("\n");
  if (/(?:^|[-_])(?:synthetic|fixture|demo-sample|test)(?:[-_]|$)/i.test(ids)) return true;

  const company = record.job?.company?.trim() ?? "";
  const roleTitle = record.job?.roleTitle?.trim() ?? "";
  const descriptiveText = `${company}\n${roleTitle}`;
  if (/\b(?:synthetic|fictional|fixture)\b/i.test(descriptiveText)) return true;
  return /^test(?:\s+(?:co|company|corp|corporation|inc|job|application))?[.!?]?$/i.test(company);
}

export function parseOutcomeDateBoundary(value: string, boundary: "start" | "end"): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const validCalendarDate = (year: number, month: number, day: number) => {
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split("-").map(Number);
    if (!validCalendarDate(year, month, day)) throw new Error("Invalid outcome cohort date");
    return new Date(`${trimmed}T${boundary === "end" ? "23:59:59.999" : "00:00:00.000"}Z`);
  }

  const isoMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i,
  );
  if (!isoMatch) throw new Error("Invalid outcome cohort date");
  const [, year, month, day, hour, minute, second] = isoMatch;
  if (
    !validCalendarDate(Number(year), Number(month), Number(day))
    || Number(hour) > 23
    || Number(minute) > 59
    || Number(second ?? "0") > 59
  ) {
    throw new Error("Invalid outcome cohort date");
  }

  const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const parsed = new Date(hasExplicitZone ? trimmed : `${trimmed}Z`);
  if (Number.isNaN(parsed.getTime())) throw new Error("Invalid outcome cohort date");
  return parsed;
}

function outcomeStateForEvent(eventType: OutcomeResponseEventType): OutcomeApplicationState {
  return eventType === "rejection" ? "rejected" : eventType;
}

function normalizeStatus(status: string | null | undefined): string {
  return typeof status === "string" && status.trim() ? status.trim().toUpperCase() : "SAVED";
}

function effectiveTimelineStatus(
  events: readonly ApplicationEventTimelineItem[],
  fallbackStatus: string,
): string {
  let status = fallbackStatus;
  for (const event of events) {
    const nextStatus = statusForEventType(event.eventType);
    if (nextStatus) status = nextStatus;
  }
  return status;
}

export function buildOutcomeCohort(
  records: readonly OutcomeApplicationRecord[],
  window: OutcomeDateWindow = {},
): OutcomeCohort {
  const fromMs = timestampMs(window.from);
  const toMs = timestampMs(window.to);
  const applications: OutcomeCohortApplication[] = [];
  const excluded = {
    notSubmitted: 0,
    missingSubmissionDate: 0,
    synthetic: 0,
    archived: 0,
    outsideWindow: 0,
  };

  for (const record of records) {
    if (isSyntheticOutcomeApplication(record)) {
      excluded.synthetic += 1;
      continue;
    }
    const recordStatus = normalizeStatus(record.status);
    if (recordStatus === "ARCHIVED") {
      excluded.archived += 1;
      continue;
    }

    const normalizedEvents = normalizeRecordEvents(record);
    const correctionCount = normalizedEvents.filter((event) => Boolean(event.correctedFromEventId)).length;
    const timeline = dedupeOutcomeEvents(normalizedEvents);
    const appliedEvent = timeline.events.find((event) => event.eventType === "applied");
    const appliedEventMs = appliedEvent ? timestampMs(appliedEvent.occurredAt) : null;
    const explicitSubmittedMs = timestampMs(record.submittedAt);
    const fallbackAppliedMs = timestampMs(record.appliedAt);
    const submittedMs = appliedEventMs ?? explicitSubmittedMs ?? fallbackAppliedMs;

    if (submittedMs === null) {
      if (recordStatus === "APPLIED" || recordStatus === "INTERVIEWING" || recordStatus === "OFFER" || recordStatus === "REJECTED") {
        excluded.missingSubmissionDate += 1;
      } else {
        excluded.notSubmitted += 1;
      }
      continue;
    }
    if ((fromMs !== null && submittedMs < fromMs) || (toMs !== null && submittedMs > toMs)) {
      excluded.outsideWindow += 1;
      continue;
    }

    const responseEvents = timeline.events.filter((event) => RESPONSE_EVENT_TYPES.has(event.eventType));
    const validResponseEvents = responseEvents.filter((event) => {
      const responseMs = timestampMs(event.occurredAt);
      return responseMs !== null && responseMs >= submittedMs;
    }) as Array<ApplicationEventTimelineItem & { eventType: OutcomeResponseEventType }>;
    const firstResponse = validResponseEvents[0] ?? null;
    const latestResponse = validResponseEvents[validResponseEvents.length - 1] ?? null;
    const timelineStatus = effectiveTimelineStatus(timeline.events, recordStatus);
    const hasTimelineConflict = responseEvents.length !== validResponseEvents.length;

    let outcome: OutcomeApplicationState;
    if (latestResponse) {
      outcome = outcomeStateForEvent(latestResponse.eventType);
    } else if (timelineStatus === "APPLIED" && recordStatus === "APPLIED" && !hasTimelineConflict) {
      outcome = "pending";
    } else {
      outcome = "unknown";
    }

    applications.push({
      applicationId: record.id,
      jobId: record.jobId,
      company: record.job?.company ?? null,
      roleTitle: record.job?.roleTitle ?? null,
      status: recordStatus,
      variantId: record.variantId ?? null,
      variantTitle: record.variant?.variantTitle ?? (record.variantId ? "Unknown variant" : "No variant sent"),
      submittedAt: isoFromTimestamp(submittedMs),
      outcome,
      hadInterview: validResponseEvents.some((event) => event.eventType === "interview"),
      firstResponseAt: firstResponse ? firstResponse.occurredAt : null,
      latestResponseAt: latestResponse ? latestResponse.occurredAt : null,
      latestResponseEventType: latestResponse ? latestResponse.eventType : null,
      correctionCount,
      duplicateEventsIgnored: timeline.duplicatesIgnored,
    });
  }

  applications.sort((a, b) => {
    const bySubmitted = b.submittedAt.localeCompare(a.submittedAt);
    if (bySubmitted !== 0) return bySubmitted;
    return a.applicationId.localeCompare(b.applicationId);
  });

  const counts = {
    submitted: applications.length,
    interviews: applications.filter((application) => application.hadInterview).length,
    responses: applications.filter((application) => application.firstResponseAt !== null).length,
    pending: applications.filter((application) => application.outcome === "pending").length,
    unknown: applications.filter((application) => application.outcome === "unknown").length,
    offers: applications.filter((application) => application.outcome === "offer").length,
    rejections: applications.filter((application) => application.outcome === "rejected").length,
    employerResponses: applications.filter((application) => application.outcome === "response").length,
  };
  const sufficient = counts.submitted >= MINIMUM_OUTCOME_COHORT_SIZE;

  return {
    definition: { ...OUTCOME_DEFINITION },
    window: {
      from: fromMs === null ? null : isoFromTimestamp(fromMs),
      to: toMs === null ? null : isoFromTimestamp(toMs),
    },
    counts,
    rates: {
      interview: rate(counts.interviews, counts.submitted),
      response: rate(counts.responses, counts.submitted),
    },
    sample: {
      size: counts.submitted,
      minimum: MINIMUM_OUTCOME_COHORT_SIZE,
      sufficient,
      trendsSuppressed: !sufficient,
    },
    excluded,
    applications,
    insightNotes: sufficient
      ? [
          "This cohort meets the minimum sample size for descriptive comparisons. Comparisons summarize tracked outcomes only and are not recommendations.",
        ]
      : [],
  };
}

export function emptyOutcomeCohort(window: OutcomeDateWindow = {}): OutcomeCohort {
  return buildOutcomeCohort([], window);
}

export function buildOutcomeVariantComparisons(
  applications: readonly OutcomeCohortApplication[],
): OutcomeVariantComparison[] {
  const groups = new Map<string, OutcomeVariantComparison>();

  for (const application of applications) {
    const key = application.variantId ?? "none";
    const current = groups.get(key) ?? {
      variantId: application.variantId,
      variantTitle: application.variantTitle,
      company: application.variantId ? application.company : null,
      roleTitle: application.variantId ? application.roleTitle : null,
      applications: 0,
      interviews: 0,
      offers: 0,
      interviewRate: 0,
    };

    if (current.applications > 0) {
      if (current.company && current.company !== application.company) current.company = null;
      if (current.roleTitle && current.roleTitle !== application.roleTitle) current.roleTitle = null;
    }
    current.applications += 1;
    if (application.hadInterview) current.interviews += 1;
    if (application.outcome === "offer") current.offers += 1;
    current.interviewRate = current.applications === 0 ? 0 : current.interviews / current.applications;
    groups.set(key, current);
  }

  return [...groups.values()].sort((a, b) => b.applications - a.applications);
}
