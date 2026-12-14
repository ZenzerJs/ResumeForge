"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  effectiveApplicationEvents,
  type ApplicationEventTimelineItem,
  type ApplicationEventType,
} from "@/lib/applications/event-history";
import {
  APPLICATION_EVENTS_CHANGED_EVENT,
  readClientApplicationEvents,
  recordClientApplicationEvent,
} from "@/lib/applications/event-history-client";
import { Button } from "@/components/ui/button";

const EVENT_LABELS: Record<ApplicationEventType, string> = {
  draft_saved: "Draft saved",
  exported: "Exported",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejection: "Rejection",
  response: "Employer response",
};

const ADDABLE_EVENT_TYPES: ApplicationEventType[] = ["interview", "response", "offer", "rejection"];

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function isoToDateTimeInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function dateTimeInputToIso(value: string): string {
  if (!value) return new Date().toISOString();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Choose a valid event date and time.");
  return parsed.toISOString();
}

function snapshotText(event: ApplicationEventTimelineItem): string | null {
  const ref = event.snapshotRef;
  if (!ref) return null;
  const parts = [
    ref.variantId ? `variant ${ref.variantId}` : null,
    ref.packageHash ? `package ${ref.packageHash.slice(0, 12)}…` : null,
    ref.revision ? `revision ${ref.revision}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function ApplicationTimeline({
  jobId,
  compact = false,
}: {
  jobId: string;
  compact?: boolean;
}) {
  const [allEvents, setAllEvents] = useState<ApplicationEventTimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [eventType, setEventType] = useState<ApplicationEventType>("interview");
  const [occurredAt, setOccurredAt] = useState("");
  const [correctingEvent, setCorrectingEvent] = useState<ApplicationEventTimelineItem | null>(null);
  const titleId = React.useId();

  const load = useCallback(async () => {
    try {
      setError(null);
      const events = await readClientApplicationEvents(jobId);
      setAllEvents(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load application events.");
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    setLoading(true);
    void load();
    const listener = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail as { jobId?: string } : null;
      if (!detail?.jobId || detail.jobId === jobId) void load();
    };
    window.addEventListener(APPLICATION_EVENTS_CHANGED_EVENT, listener);
    return () => window.removeEventListener(APPLICATION_EVENTS_CHANGED_EVENT, listener);
  }, [jobId, load]);

  const events = effectiveApplicationEvents(allEvents);
  const supersededCount = allEvents.length - events.length;

  const beginCorrection = (event: ApplicationEventTimelineItem) => {
    setCorrectingEvent(event);
    setEventType(event.eventType);
    setOccurredAt(isoToDateTimeInput(event.occurredAt));
    setActionError(null);
  };

  const resetEditor = () => {
    setCorrectingEvent(null);
    setOccurredAt("");
    setEventType("interview");
  };

  const submitEvent = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setActionError(null);
    try {
      const nextType = correctingEvent?.eventType ?? eventType;
      await recordClientApplicationEvent(jobId, {
        eventType: nextType,
        occurredAt: dateTimeInputToIso(occurredAt),
        ...(correctingEvent
          ? {
              correctedFromEventId: correctingEvent.id,
              correctionReason: "User-corrected occurrence time",
            }
          : {}),
      });
      resetEditor();
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save application event.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="application-timeline"
      className="min-w-0 space-y-3 rounded-[10px] border border-hairline bg-panel/60 p-3.5"
      aria-labelledby={titleId}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <h3
          id={titleId}
          className="font-section-label text-xs uppercase tracking-widest text-primary"
        >
          Application timeline
        </h3>
        {supersededCount > 0 && (
          <span className="font-mono text-xs text-text-muted">
            {supersededCount} superseded {supersededCount === 1 ? "entry" : "entries"} retained in corrections
          </span>
        )}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Loading timeline…
        </p>
      ) : error ? (
        <p role="alert" className="text-sm text-status-danger">{error}</p>
      ) : events.length === 0 ? (
        <p className="text-sm text-text-secondary" data-testid="application-timeline-empty">
          No application events yet. Downloads are recorded as exports only and never mark this job applied.
        </p>
      ) : (
        <ol className="space-y-2.5" data-testid="application-timeline-events">
          {events.map((event) => {
            const snapshot = snapshotText(event);
            return (
              <li
                key={event.id}
                data-testid={`application-event-${event.id}`}
                data-event-type={event.eventType}
                className="rounded-[6px] border border-hairline bg-inset p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground" data-testid="timeline-event-type">
                      {EVENT_LABELS[event.eventType]}
                    </p>
                    <p className="mt-1 font-mono text-xs text-text-secondary" data-testid="timeline-event-occurred-at">
                      occurred {formatTimestamp(event.occurredAt)}
                    </p>
                    <p className="font-mono text-xs text-text-muted" data-testid="timeline-event-recorded-at">
                      recorded {formatTimestamp(event.recordedAt)} · actor {event.actor}
                    </p>
                  </div>
                  {!compact && (
                    <button
                      type="button"
                      data-testid={`correct-event-${event.id}`}
                      onClick={() => beginCorrection(event)}
                      className="min-h-8 rounded-[6px] border border-control bg-panel px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      Correct time
                    </button>
                  )}
                </div>
                {snapshot && (
                  <p className="mt-2 break-all font-mono text-xs text-text-secondary" data-testid="timeline-event-snapshot">
                    snapshot {snapshot}
                  </p>
                )}
                {event.correction && (
                  <p className="mt-2 text-xs leading-relaxed text-status-warning" data-testid="timeline-event-correction">
                    Corrects superseded {EVENT_LABELS[event.correction.originalEventType]} from {formatTimestamp(event.correction.originalOccurredAt)}
                    {" "}recorded {formatTimestamp(event.correction.originalRecordedAt)}; correction recorded {formatTimestamp(event.correction.correctedAt)}.
                    {event.correction.reason ? ` ${event.correction.reason}.` : ""}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {!compact && (
        <form
          className="space-y-2 border-t border-hairline pt-3"
          data-testid="application-event-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void submitEvent();
          }}
        >
          <p className="text-xs text-text-secondary">
            {correctingEvent
              ? `Correcting ${EVENT_LABELS[correctingEvent.eventType]} without overwriting the original entry.`
              : "Add a dated interview, employer response, offer, or rejection. Submission is only recorded through explicit confirmation."}
          </p>
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
            <label className="text-xs font-semibold text-text-secondary">
              Event
              <select
                id={`${titleId}-event-type`} name="applicationEventType"
                value={eventType}
                disabled={Boolean(correctingEvent)}
                onChange={(change) => setEventType(change.target.value as ApplicationEventType)}
                className="mt-1 min-h-10 w-full rounded-[6px] border border-outline-variant bg-input px-2 py-1.5 text-xs font-mono-data text-on-surface"
                aria-label="Timeline event type"
                data-testid="timeline-event-type-select"
              >
                {ADDABLE_EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>{EVENT_LABELS[type]}</option>
                ))}
                {correctingEvent && !ADDABLE_EVENT_TYPES.includes(correctingEvent.eventType) && (
                  <option value={correctingEvent.eventType}>{EVENT_LABELS[correctingEvent.eventType]}</option>
                )}
              </select>
            </label>
            <label className="text-xs font-semibold text-text-secondary">
              Occurred at
              <input
                id={`${titleId}-occurred-at`} name="applicationEventOccurredAt"
                type="datetime-local"
                value={occurredAt}
                onChange={(change) => setOccurredAt(change.target.value)}
                className="mt-1 min-h-10 w-full rounded-[6px] border border-outline-variant bg-input px-2 py-1.5 text-xs font-mono-data text-on-surface"
                aria-label="Timeline event occurrence time"
                data-testid="timeline-event-occurred-input"
              />
            </label>
            <div className="flex items-end gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={isSaving}
                data-testid="save-timeline-event-btn"
                className="min-h-10"
              >
                {isSaving ? "Saving…" : correctingEvent ? "Save correction" : "Add event"}
              </Button>
              {correctingEvent && (
                <Button type="button" size="sm" variant="outline" onClick={resetEditor} className="min-h-10">
                  Cancel
                </Button>
              )}
            </div>
          </div>
          {actionError && <p role="alert" className="text-xs text-status-danger">{actionError}</p>}
        </form>
      )}
    </section>
  );
}
