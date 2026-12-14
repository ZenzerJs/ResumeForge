import { z } from "zod";
import { workspaceStorage } from "@/lib/workspace-storage";

export const APPLICATION_EVENT_TYPES = [
  "draft_saved",
  "exported",
  "applied",
  "interview",
  "offer",
  "rejection",
  "response",
] as const;

export type ApplicationEventType = (typeof APPLICATION_EVENT_TYPES)[number];

const applicationEventTypeSet = new Set<string>(APPLICATION_EVENT_TYPES);

export const ApplicationEventSnapshotRefSchema = z
  .object({
    variantId: z.string().trim().min(1).max(128).optional(),
    packageHash: z.string().trim().min(8).max(128).optional(),
    revision: z.string().trim().min(1).max(256).optional(),
  })
  .refine((value) => Boolean(value.variantId || value.packageHash || value.revision), {
    message: "snapshotRef must include a variantId, packageHash, or revision",
  });

export type ApplicationEventSnapshotRef = z.infer<typeof ApplicationEventSnapshotRefSchema>;

export const ApplicationEventInputSchema = z
  .object({
    eventType: z.enum(APPLICATION_EVENT_TYPES),
    occurredAt: z.iso.datetime().optional(),
    snapshotRef: ApplicationEventSnapshotRefSchema.optional(),
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
    correctedFromEventId: z.string().trim().min(1).max(128).optional(),
    correctionReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export type ApplicationEventInput = z.infer<typeof ApplicationEventInputSchema>;

export interface ApplicationEventCorrection {
  originalEventId: string;
  originalEventType: ApplicationEventType;
  originalOccurredAt: string;
  originalRecordedAt: string;
  correctedAt: string;
  reason?: string;
}

export interface ApplicationEventTimelineItem {
  id: string;
  actor: string;
  eventType: ApplicationEventType;
  applicationId: string;
  jobId: string;
  occurredAt: string;
  recordedAt: string;
  snapshotRef?: ApplicationEventSnapshotRef;
  idempotencyKey?: string;
  correctedFromEventId?: string;
  correction?: ApplicationEventCorrection;
}

export interface ApplicationEventWriteInput {
  eventType: ApplicationEventType;
  occurredAt?: string | Date;
  snapshotRef?: ApplicationEventSnapshotRef;
  idempotencyKey?: string;
  correctedFromEventId?: string;
  correctionReason?: string;
}

export function isApplicationEventType(value: unknown): value is ApplicationEventType {
  return typeof value === "string" && applicationEventTypeSet.has(value);
}

export function eventTypeForStatus(status: unknown): ApplicationEventType | null {
  switch (status) {
    case "SAVED":
      return "draft_saved";
    case "APPLIED":
      return "applied";
    case "INTERVIEWING":
      return "interview";
    case "OFFER":
      return "offer";
    case "REJECTED":
      return "rejection";
    default:
      return null;
  }
}

export function statusForEventType(eventType: ApplicationEventType): "SAVED" | "APPLIED" | "INTERVIEWING" | "OFFER" | "REJECTED" | null {
  switch (eventType) {
    case "draft_saved":
      return "SAVED";
    case "applied":
      return "APPLIED";
    case "interview":
      return "INTERVIEWING";
    case "offer":
      return "OFFER";
    case "rejection":
      return "REJECTED";
    case "exported":
    case "response":
      return null;
  }
}

function toIsoString(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

function parseSnapshotRef(value: unknown): ApplicationEventSnapshotRef | undefined {
  const parsed = ApplicationEventSnapshotRefSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function parseCorrection(value: unknown): ApplicationEventCorrection | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const originalEventId = typeof raw.originalEventId === "string" ? raw.originalEventId : null;
  const originalEventType = isApplicationEventType(raw.originalEventType) ? raw.originalEventType : null;
  const originalOccurredAt = toIsoString(raw.originalOccurredAt);
  const originalRecordedAt = toIsoString(raw.originalRecordedAt);
  const correctedAt = toIsoString(raw.correctedAt);
  if (!originalEventId || !originalEventType || !originalOccurredAt || !originalRecordedAt || !correctedAt) {
    return undefined;
  }
  return {
    originalEventId,
    originalEventType,
    originalOccurredAt,
    originalRecordedAt,
    correctedAt,
    ...(typeof raw.reason === "string" && raw.reason.trim() ? { reason: raw.reason } : {}),
  };
}

export function normalizeApplicationEvent(raw: unknown, fallbackJobId?: string): ApplicationEventTimelineItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  let eventType = isApplicationEventType(row.eventType) ? row.eventType : null;
  if (!eventType && row.eventType === "rejected") eventType = "rejection";
  if (!eventType) eventType = eventTypeForStatus(row.toStatus);
  if (!eventType) return null;

  const id = typeof row.id === "string" ? row.id : null;
  const applicationId = typeof row.applicationId === "string" ? row.applicationId : null;
  const jobId = typeof row.jobId === "string" ? row.jobId : fallbackJobId;
  const occurredAt = toIsoString(row.occurredAt) ?? toIsoString(row.at);
  const recordedAt = toIsoString(row.recordedAt) ?? occurredAt;
  if (!id || !applicationId || !jobId || !occurredAt || !recordedAt) return null;
  const snapshotRef = parseSnapshotRef(row.snapshotRef);
  const correction = parseCorrection(row.correction);

  return {
    id,
    actor: typeof row.actor === "string" && row.actor.trim() ? row.actor : "unknown",
    eventType,
    applicationId,
    jobId,
    occurredAt,
    recordedAt,
    ...(snapshotRef ? { snapshotRef } : {}),
    ...(typeof row.idempotencyKey === "string" && row.idempotencyKey
      ? { idempotencyKey: row.idempotencyKey }
      : {}),
    ...(typeof row.correctedFromEventId === "string" && row.correctedFromEventId
      ? { correctedFromEventId: row.correctedFromEventId }
      : {}),
    ...(correction ? { correction } : {}),
  };
}

function timestampValue(value: string): number {
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function compareApplicationEvents(
  a: ApplicationEventTimelineItem,
  b: ApplicationEventTimelineItem,
): number {
  const occurred = timestampValue(a.occurredAt) - timestampValue(b.occurredAt);
  if (occurred !== 0) return occurred;
  const recorded = timestampValue(a.recordedAt) - timestampValue(b.recordedAt);
  if (recorded !== 0) return recorded;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

export function sortApplicationEvents<T extends ApplicationEventTimelineItem>(events: readonly T[]): T[] {
  return [...events].sort(compareApplicationEvents);
}

export function effectiveApplicationEvents<T extends ApplicationEventTimelineItem>(events: readonly T[]): T[] {
  const supersededIds = new Set(
    events
      .map((event) => event.correctedFromEventId)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  return sortApplicationEvents(events.filter((event) => !supersededIds.has(event.id)));
}

export function guestApplicationId(jobId: string): string {
  return `guest-application:${jobId}`;
}

const GUEST_APPLICATION_EVENTS_KEY = "resumeforge_application_events";

function normalizeGuestEvent(raw: unknown): ApplicationEventTimelineItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (row.actor !== "guest" || typeof row.jobId !== "string") return null;
  return normalizeApplicationEvent(
    {
      ...row,
      applicationId: typeof row.applicationId === "string" ? row.applicationId : guestApplicationId(row.jobId),
    },
    row.jobId,
  );
}

export function readGuestApplicationEvents(jobId?: string): ApplicationEventTimelineItem[] {
  try {
    const raw = workspaceStorage.getItem(GUEST_APPLICATION_EVENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const events = parsed
      .map(normalizeGuestEvent)
      .filter((event): event is ApplicationEventTimelineItem => Boolean(event));
    return sortApplicationEvents(jobId ? events.filter((event) => event.jobId === jobId) : events);
  } catch {
    return [];
  }
}

function writeGuestApplicationEvents(events: ApplicationEventTimelineItem[]) {
  workspaceStorage.setItem(GUEST_APPLICATION_EVENTS_KEY, JSON.stringify(sortApplicationEvents(events)));
}

function newEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `event-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function validOccurredAt(value: string | Date | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  const iso = toIsoString(value);
  if (!iso) throw new Error("Invalid event occurrence time");
  return iso;
}

export function appendGuestApplicationEvent(
  input: ApplicationEventWriteInput & { jobId: string },
): { event: ApplicationEventTimelineItem; replayed: boolean } {
  const applicationId = guestApplicationId(input.jobId);
  const events = readGuestApplicationEvents();
  if (input.idempotencyKey) {
    const existing = events.find(
      (event) => event.applicationId === applicationId && event.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return { event: existing, replayed: true };
  }

  const recordedAt = new Date().toISOString();
  const occurredAt = validOccurredAt(input.occurredAt, recordedAt);
  let correction: ApplicationEventCorrection | undefined;
  if (input.correctedFromEventId) {
    const original = events.find(
      (event) => event.applicationId === applicationId && event.id === input.correctedFromEventId,
    );
    if (!original) throw new Error("Cannot correct an event outside this application timeline");
    if (original.eventType !== input.eventType) throw new Error("A correction must keep the original event type");
    correction = {
      originalEventId: original.id,
      originalEventType: original.eventType,
      originalOccurredAt: original.occurredAt,
      originalRecordedAt: original.recordedAt,
      correctedAt: recordedAt,
      ...(input.correctionReason ? { reason: input.correctionReason } : {}),
    };
  }

  const event: ApplicationEventTimelineItem = {
    id: newEventId(),
    actor: "guest",
    eventType: input.eventType,
    applicationId,
    jobId: input.jobId,
    occurredAt,
    recordedAt,
    ...(input.snapshotRef ? { snapshotRef: input.snapshotRef } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.correctedFromEventId ? { correctedFromEventId: input.correctedFromEventId } : {}),
    ...(correction ? { correction } : {}),
  };
  writeGuestApplicationEvents([...events, event]);
  return { event, replayed: false };
}

export function setGuestJobApplicationStatus(
  jobId: string,
  status: "SAVED" | "APPLIED" | "INTERVIEWING" | "OFFER" | "REJECTED" | "ARCHIVED",
  appliedAt?: string | null,
): boolean {
  try {
    const raw = workspaceStorage.getItem("resumeforge_guest_jobs");
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return false;
    let changed = false;
    const next = parsed.map((job) => {
      if (!job || job.id !== jobId) return job;
      changed = true;
      return {
        ...job,
        status,
        applicationUpdatedAt: new Date().toISOString(),
        ...(status === "APPLIED"
          ? { appliedAt: appliedAt ?? new Date().toISOString() }
          : appliedAt !== undefined
            ? { appliedAt }
            : {}),
      };
    });
    if (changed) workspaceStorage.setItem("resumeforge_guest_jobs", JSON.stringify(next));
    return changed;
  } catch {
    return false;
  }
}
