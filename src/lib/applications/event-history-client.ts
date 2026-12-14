"use client";

import {
  appendGuestApplicationEvent,
  normalizeApplicationEvent,
  readGuestApplicationEvents,
  setGuestJobApplicationStatus,
  sortApplicationEvents,
  statusForEventType,
  type ApplicationEventTimelineItem,
  type ApplicationEventWriteInput,
} from "@/lib/applications/event-history";
import { readApiResponse } from "@/lib/api-error";
import { fetchSessionPayload } from "@/components/auth/session-user";

export const APPLICATION_EVENTS_CHANGED_EVENT = "resumeforge_application_events_changed";

export function announceApplicationEventsChanged(jobId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(APPLICATION_EVENTS_CHANGED_EVENT, { detail: { jobId } }));
}

async function isGuestViewer(): Promise<boolean> {
  const session = await fetchSessionPayload();
  return session.guest === true;
}

export interface ClientApplicationEventWriteResult {
  event: ApplicationEventTimelineItem;
  replayed: boolean;
  application?: {
    id: string;
    status: string;
    appliedAt?: string | Date | null;
    variantId?: string | null;
    updatedAt?: string | Date;
  };
}

export async function readClientApplicationEvents(jobId: string): Promise<ApplicationEventTimelineItem[]> {
  if (await isGuestViewer()) {
    return readGuestApplicationEvents(jobId);
  }
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/events`, { cache: "no-store" });
  const { ok, data, error } = await readApiResponse<{
    success?: boolean;
    data?: { events?: unknown[] };
  }>(res, "Failed to load application events.");
  if (!ok || !data?.success) throw new Error(error || "Failed to load application events.");
  return sortApplicationEvents(
    (data.data?.events ?? [])
      .map((event) => normalizeApplicationEvent(event, jobId))
      .filter((event): event is ApplicationEventTimelineItem => Boolean(event)),
  );
}

export async function recordClientApplicationEvent(
  jobId: string,
  input: ApplicationEventWriteInput,
): Promise<ClientApplicationEventWriteResult> {
  if (await isGuestViewer()) {
    const result = appendGuestApplicationEvent({ ...input, jobId });
    const nextStatus = statusForEventType(result.event.eventType);
    if (nextStatus && !input.correctedFromEventId && !result.replayed) {
      setGuestJobApplicationStatus(
        jobId,
        nextStatus,
        result.event.eventType === "applied" ? result.event.occurredAt : undefined,
      );
    }
    announceApplicationEventsChanged(jobId);
    return result;
  }

  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const { ok, data, error } = await readApiResponse<{
    success?: boolean;
    data?: ClientApplicationEventWriteResult;
  }>(res, "Failed to record application event.");
  if (!ok || !data?.success || !data.data?.event) {
    throw new Error(error || "Failed to record application event.");
  }
  announceApplicationEventsChanged(jobId);
  return data.data;
}
