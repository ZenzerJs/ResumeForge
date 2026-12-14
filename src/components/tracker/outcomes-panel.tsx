"use client";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/design-system/app-shell";
import { PageHeader } from "@/components/design-system/page-header";
import { TrackerSubNav } from "@/components/tracker/tracker-sub-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDemoConfig } from "@/components/auth/session-user";
import {
  guestApplicationId,
  readGuestApplicationEvents,
  type ApplicationEventTimelineItem,
  type ApplicationEventType,
} from "@/lib/applications/event-history";
import {
  buildOutcomeCohort,
  parseOutcomeDateBoundary,
  type OutcomeApplicationState,
  type OutcomeCohort,
  type OutcomeDateWindow,
  type OutcomeRate,
  type OutcomeVariantComparison,
} from "@/lib/applications/outcome-insights";

export interface OutcomePayload {
  funnel: Record<string, number>;
  interviewRate: number;
  medianResponseDays: number | null;
  variants: OutcomeVariantComparison[];
  recentEvents?: ApplicationEventTimelineItem[];
  cohort?: OutcomeCohort | null;
}

const FUNNEL = ["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED"] as const;

const EVENT_LABELS: Record<ApplicationEventType, string> = {
  draft_saved: "Draft saved",
  exported: "Exported",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejection: "Rejection",
  response: "Employer response",
};

const OUTCOME_LABELS: Record<OutcomeApplicationState, string> = {
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  response: "Employer response",
  pending: "Pending",
  unknown: "Unknown",
};

function formatEventTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatDate(value: string | null): string {
  if (!value) return "Open";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function formatOutcomeRate(rate: OutcomeRate): string {
  return `${rate.numerator}/${rate.denominator} · ${(rate.value * 100).toFixed(0)}%`;
}

function formatWindowDate(value: string | null): string {
  if (!value) return "Open";
  const datePart = value.slice(0, 10);
  const date = new Date(`${datePart}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

type LocalOutcomeJob = {
  id?: string;
  status?: string | null;
  appliedAt?: string | null;
  appliedVariantId?: string | null;
  company?: string | null;
  roleTitle?: string | null;
  source?: string | null;
  variants?: Array<{ id?: string; variantTitle?: string }>;
};

export function computeLocalOutcomePayload(
  jobs: LocalOutcomeJob[],
  events: ApplicationEventTimelineItem[] = [],
  window: OutcomeDateWindow = {},
): OutcomePayload {
  const funnel: Record<string, number> = {
    SAVED: 0,
    APPLIED: 0,
    INTERVIEWING: 0,
    OFFER: 0,
    REJECTED: 0,
  };
  for (const job of jobs) {
    const status = (job.status || "SAVED").toUpperCase();
    if (status in funnel) {
      funnel[status] += 1;
    }
  }
  const appliedTotal =
    funnel.APPLIED + funnel.INTERVIEWING + funnel.OFFER + funnel.REJECTED;
  const interviewsTotal = funnel.INTERVIEWING + funnel.OFFER;

  const records = jobs.map((job, index) => {
    const applicationId = job.id ? guestApplicationId(job.id) : `guest-application:local-${index}`;
    const variantId = job.appliedVariantId ?? null;
    const variant = job.variants?.find((candidate) => candidate.id === variantId) ?? null;
    return {
      id: applicationId,
      jobId: job.id ?? applicationId,
      status: job.status ?? "SAVED",
      appliedAt: job.appliedAt ?? null,
      variantId,
      job: {
        company: job.company ?? null,
        roleTitle: job.roleTitle ?? null,
        source: job.source ?? null,
      },
      variant,
      events: events.filter((event) => event.jobId === job.id || event.applicationId === applicationId),
    };
  });
  const cohort = buildOutcomeCohort(records, window);
  const responseDays = cohort.applications.flatMap((application) => {
    if (!application.firstResponseAt) return [];
    const days = (
      new Date(application.firstResponseAt).getTime() - new Date(application.submittedAt).getTime()
    ) / 86_400_000;
    return days >= 0 ? [days] : [];
  });

  return {
    funnel,
    interviewRate: appliedTotal > 0 ? interviewsTotal / appliedTotal : 0,
    medianResponseDays: median(responseDays),
    variants: [],
    cohort,
  };
}

const STAGE_TOP_RULE: Record<(typeof FUNNEL)[number], string> = {
  SAVED: "border-t-2 border-t-text-muted/70",
  APPLIED: "border-t-2 border-t-ember",
  INTERVIEWING: "border-t-2 border-t-signal",
  OFFER: "border-t-2 border-t-primary",
  REJECTED: "border-t-2 border-t-status-danger",
};

function safeWindowFromInputs(from: string, to: string): OutcomeDateWindow {
  try {
    return {
      from: from ? parseOutcomeDateBoundary(from, "start") : null,
      to: to ? parseOutcomeDateBoundary(to, "end") : null,
    };
  } catch {
    return {};
  }
}

function isCompleteOutcomeCohort(value: OutcomePayload["cohort"]): value is OutcomeCohort {
  if (!value) return false;
  const candidate = value as Partial<OutcomeCohort>;
  return Boolean(
    candidate.definition
      && candidate.window
      && candidate.counts
      && candidate.rates?.interview
      && candidate.rates?.response
      && candidate.sample
      && Array.isArray(candidate.applications),
  );
}

export function OutcomesPanel() {
  const [guest, setGuest] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [data, setData] = useState<OutcomePayload | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [appliedWindow, setAppliedWindow] = useState({ from: "", to: "" });

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (appliedWindow.from) query.set("from", appliedWindow.from);
    if (appliedWindow.to) query.set("to", appliedWindow.to);
    const querySuffix = query.toString();
    const localWindow = safeWindowFromInputs(appliedWindow.from, appliedWindow.to);

    void Promise.all([
      fetch(`/api/stats/outcomes${querySuffix ? `?${querySuffix}` : ""}`, { signal: controller.signal }).then((res) =>
        res.json()
      ),
      fetchDemoConfig().catch(() => ({ demoMode: false })),
    ])
      .then(([json, demoConfig]) => {
        if (controller.signal.aborted) return;
        const isDemo = Boolean(demoConfig?.demoMode);
        setDemoMode(isDemo);
        if (json?.success) {
          const isGuest = Boolean(json.guest);
          setGuest(isGuest);
          if (isGuest) {
            let localJobs: LocalOutcomeJob[] = [];
            try {
              const raw = workspaceStorage.getItem("resumeforge_guest_jobs");
              const parsed = raw ? JSON.parse(raw) : [];
              if (Array.isArray(parsed)) localJobs = parsed;
            } catch {
              localJobs = [];
            }
            const guestEvents = readGuestApplicationEvents();
            setData({
              ...computeLocalOutcomePayload(localJobs, guestEvents, localWindow),
              recentEvents: guestEvents.slice(-8).reverse(),
            });
          } else {
            setData(json.data);
          }
        }
      })
      .catch(() => {
        // Non-blocking: leave empty state on network or abort errors
      });
    return () => controller.abort();
  }, [appliedWindow]);

  const max = data ? Math.max(1, ...FUNNEL.map((key) => data.funnel[key] ?? 0)) : 1;
  const totalTracked = data ? FUNNEL.reduce((sum, key) => sum + (data.funnel[key] ?? 0), 0) : 0;
  const rawCohort = data?.cohort ?? null;
  const cohort = isCompleteOutcomeCohort(rawCohort) ? rawCohort : null;
  const hasOutcomeData = totalTracked > 0 || (cohort?.counts.submitted ?? 0) > 0;
  const comparisonsSuppressed = Boolean(cohort?.sample.trendsSuppressed);
  const cohortWindow = cohort?.window ?? null;
  const activeWindowLabel = cohortWindow?.from || cohortWindow?.to
    ? `${formatWindowDate(cohortWindow.from ?? null)} to ${formatWindowDate(cohortWindow.to ?? null)}`
    : "All submission dates";

  const applyDateWindow = (event: React.FormEvent) => {
    event.preventDefault();
    setAppliedWindow({ from: dateFrom, to: dateTo });
  };

  const clearDateWindow = () => {
    setDateFrom("");
    setDateTo("");
    setAppliedWindow({ from: "", to: "" });
  };

  return (
    <AppShell variant="tracker" layout="page">
      <TrackerSubNav asHeading={false} />
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title={<>Pipeline <em className="title-emphasis">outcomes</em></>}
          description="See how submitted applications progress to employer responses, interviews, and offers."
        />

        {guest && demoMode && (
          <div
            data-testid="outcomes-demo-mode-notice"
            className="flex flex-wrap items-center justify-between gap-3 text-sm leading-relaxed text-text-secondary"
          >
            <span>
              The public demo counts jobs saved in this browser. A self-hosted account unlocks interview rates by resume and response times.
            </span>
            {totalTracked > 0 && <Link
              href="/tracker"
              className="shrink-0 font-semibold text-primary underline underline-offset-2"
            >
              Open Job Tracker
            </Link>}
          </div>
        )}

        {guest && !demoMode && (
          <div
            data-testid="outcomes-guest-mode-notice"
            className="flex flex-wrap items-center justify-between gap-3 text-sm leading-relaxed text-text-secondary"
          >
            <span>
              Your guest session counts jobs saved in this browser.{" "}
              <Link href="/login" className="font-semibold text-primary underline underline-offset-2">
                Sign in
              </Link>{" "}
              to see which resume variants get interviews.
            </span>
            {totalTracked > 0 && <Link
              href="/tracker"
              className="shrink-0 font-semibold text-primary underline underline-offset-2"
            >
              Open Job Tracker
            </Link>}
          </div>
        )}

        {!data && (
          <div className="space-y-6" aria-busy="true" aria-label="Loading pipeline outcomes">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="space-y-2 rounded-xl surface-raised p-3.5">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-7 w-12" />
                </div>
              ))}
            </div>
            <div className="space-y-3 rounded-xl surface-raised p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[6.5rem_1fr_2rem] sm:grid-cols-[8rem_1fr_2rem] items-center gap-2">
                  <Skeleton className="h-3 w-20 sm:w-24" />
                  <Skeleton className="h-2 w-full rounded" />
                  <Skeleton className="h-3 w-6 justify-self-end" />
                </div>
              ))}
              <Skeleton className="mt-2 h-3 w-56 max-w-full" />
            </div>
          </div>
        )}

        {data && !hasOutcomeData && (
          <div className="flex flex-col items-center gap-3 py-12 text-center sm:py-20">
            <div aria-hidden="true" className="mb-3 h-28 w-44 bg-[url('/application-folder.svg')] bg-contain bg-center bg-no-repeat" />
            <h2 className="text-2xl font-bold tracking-tight">No applications yet.</h2>
            <p className="text-text-secondary">Mark a job <strong className="text-foreground">Applied</strong> in the tracker to see your progress here.</p>
            <Link href="/tracker" className="mt-3 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              Go to job tracker
            </Link>
          </div>
        )}

        {data && hasOutcomeData && (
          <>
            {cohort && (
              <section className="rounded-lg border border-hairline bg-panel p-4 sm:p-5" data-testid="outcome-cohort">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="max-w-2xl">
                    <h2 className="text-xl font-bold tracking-tight">Submission cohort</h2>
                    <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                      Rates use the effective applied event date, falling back to the recorded submission or application date. Exports and saved drafts never count as employer responses.
                    </p>
                  </div>
                  <form
                    className="flex flex-wrap items-end gap-2"
                    data-testid="outcome-date-filter"
                    onSubmit={applyDateWindow}
                  >
                    <label className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      From
                      <input
                        id="outcomes-date-from" name="outcomesDateFrom"
                        type="date"
                        value={dateFrom}
                        onChange={(event) => setDateFrom(event.target.value)}
                        className="mt-1 block h-10 rounded-md border border-control bg-inset px-3 text-sm normal-case tracking-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="outcome-date-from"
                      />
                    </label>
                    <label className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      To
                      <input
                        id="outcomes-date-to" name="outcomesDateTo"
                        type="date"
                        value={dateTo}
                        onChange={(event) => setDateTo(event.target.value)}
                        className="mt-1 block h-10 rounded-md border border-control bg-inset px-3 text-sm normal-case tracking-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="outcome-date-to"
                      />
                    </label>
                    <button
                      type="submit"
                      className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      data-testid="outcome-apply-window"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={clearDateWindow}
                      className="h-10 rounded-md border border-control bg-panel px-4 text-sm font-semibold text-foreground transition-colors hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      data-testid="outcome-clear-window"
                    >
                      Clear
                    </button>
                  </form>
                </div>

                <p className="mt-4 rounded-md border border-hairline bg-inset px-3 py-2 text-sm text-text-secondary" data-testid="outcome-active-window">
                  Active window: <span className="font-semibold text-foreground">{activeWindowLabel}</span>
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="outcome-cohort-counts">
                  <div className="rounded-md border border-hairline bg-inset p-3">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">Submitted</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground" data-testid="outcome-submitted-count">{cohort.counts.submitted}</p>
                  </div>
                  <div className="rounded-md border border-hairline bg-inset p-3">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">Interviews</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground" data-testid="outcome-interview-count">{formatOutcomeRate(cohort.rates.interview)}</p>
                  </div>
                  <div className="rounded-md border border-hairline bg-inset p-3">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">Responses</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground" data-testid="outcome-response-count">{formatOutcomeRate(cohort.rates.response)}</p>
                  </div>
                  <div className="rounded-md border border-hairline bg-inset p-3">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">Pending</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground" data-testid="outcome-pending-count">{cohort.counts.pending}</p>
                  </div>
                  <div className="rounded-md border border-hairline bg-inset p-3">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">Unknown</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground" data-testid="outcome-unknown-count">{cohort.counts.unknown}</p>
                  </div>
                </div>

                {cohort.sample.trendsSuppressed ? (
                  <p className="mt-4 rounded-md border border-hairline bg-inset p-3 text-sm leading-relaxed text-text-secondary" data-testid="outcome-small-cohort-notice">
                    Trend and comparison notes are suppressed for this filtered cohort: it has {cohort.counts.submitted} submitted {cohort.counts.submitted === 1 ? "application" : "applications"}, and at least {cohort.sample.minimum} are required. Exact counts and contributing rows remain visible.
                  </p>
                ) : (
                  <p className="mt-4 rounded-md border border-hairline bg-inset p-3 text-sm leading-relaxed text-text-secondary" data-testid="outcome-trend-note">
                    This cohort meets the {cohort.sample.minimum}-application minimum for descriptive comparisons. Comparisons summarize tracked outcomes only and are not recommendations.
                  </p>
                )}

                <details className="mt-3 text-sm text-text-secondary" data-testid="outcome-definition">
                  <summary className="cursor-pointer font-semibold text-foreground">Cohort and response definition</summary>
                  <p className="mt-2 leading-relaxed">{cohort.definition.cohort}</p>
                  <p className="mt-1 leading-relaxed">{cohort.definition.response}</p>
                </details>

                <div className="mt-4 overflow-x-auto" data-testid="outcome-cohort-rows">
                  <h3 className="mb-2 text-lg font-semibold tracking-tight">Contributing applications</h3>
                  <table className="w-full min-w-[680px] text-left text-sm text-on-surface-variant">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 whitespace-nowrap">Application</th>
                        <th className="py-2 pr-3 whitespace-nowrap">Submitted</th>
                        <th className="py-2 pr-3 whitespace-nowrap">Interview recorded</th>
                        <th className="py-2 pr-3 whitespace-nowrap">Latest outcome</th>
                        <th className="py-2 whitespace-nowrap">First response</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cohort.applications.length === 0 ? (
                        <tr className="border-t border-border">
                          <td colSpan={5} className="py-3 text-text-secondary">No submitted applications inside the active window.</td>
                        </tr>
                      ) : cohort.applications.map((row) => (
                        <tr key={row.applicationId} className="border-t border-border" data-testid="outcome-cohort-row">
                          <td className="py-2 pr-3">
                            <span className="font-semibold text-foreground">{[row.roleTitle, row.company].filter(Boolean).join(" · ") || row.jobId}</span>
                          </td>
                          <td className="py-2 pr-3 font-mono text-xs tabular-nums">{formatDate(row.submittedAt)}</td>
                          <td className="py-2 pr-3">{row.hadInterview ? "Yes" : "No"}</td>
                          <td className="py-2 pr-3">{OUTCOME_LABELS[row.outcome]}</td>
                          <td className="py-2 font-mono text-xs tabular-nums">{row.firstResponseAt ? formatDate(row.firstResponseAt) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <div className="grid grid-cols-2 gap-x-4 gap-y-5 pt-4 sm:grid-cols-5" data-testid="outcome-stage-tiles">
              {FUNNEL.map((status) => {
                const count = data.funnel[status] ?? 0;
                return (
                  <div
                    key={status}
                    className={`${STAGE_TOP_RULE[status]} pt-3`}
                  >
                    <div className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      {status}
                    </div>
                    <div className="mt-1 text-4xl font-bold tabular-nums text-foreground">
                      {count}
                    </div>
                  </div>
                );
              })}
            </div>

            <section className="paper-reading space-y-4 rounded-sm p-5 sm:p-8" data-testid="outcome-funnel">
              <h2 className="text-xl font-bold tracking-tight">Applications by stage</h2>
              {FUNNEL.map((status) => {
                const count = data.funnel[status] ?? 0;
                return (
                  <div key={status} className="grid grid-cols-[6.5rem_1fr_2rem] sm:grid-cols-[8rem_1fr_2rem] items-center gap-2 text-xs">
                    <span className="truncate font-semibold">{status}</span>
                    <div className="h-2 rounded-sm bg-paper-ink/10">
                      <div className="h-2 rounded-sm bg-paper-ink" style={{ width: `${(count / max) * 100}%` }} />
                    </div>
                    <span className="text-right font-mono tabular-nums">{count}</span>
                  </div>
                );
              })}
              <p className="border-t border-paper-ink/20 pt-4 text-base font-semibold tabular-nums" data-testid="outcome-rate-summary">
                {cohort
                  ? `Interviews ${formatOutcomeRate(cohort.rates.interview)} · responses ${formatOutcomeRate(cohort.rates.response)} · pending ${cohort.counts.pending}`
                  : `Interview rate ${(data.interviewRate * 100).toFixed(0)}%`}
                {data.medianResponseDays !== null
                  ? ` · median ${data.medianResponseDays.toFixed(1)} days to a response`
                  : ""}
              </p>
              {cohort && (
                <p className="text-sm text-paper-ink/70">
                  Stage bars show current tracker statuses. Rates use the filtered submission cohort above.
                </p>
              )}
            </section>

            {(data.recentEvents?.length ?? 0) > 0 && (
              <section className="rounded-sm border border-hairline bg-panel p-4" data-testid="outcome-recent-events">
                <h2 className="text-xl font-bold tracking-tight">Recent application events</h2>
                <ol className="mt-3 space-y-2">
                  {data.recentEvents?.map((event) => (
                    <li key={event.id} className="rounded-sm border border-hairline bg-inset p-3 text-xs">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-mono font-semibold uppercase tracking-wider text-foreground">
                          {EVENT_LABELS[event.eventType]}
                        </span>
                        <span className="font-mono text-text-muted">job {event.jobId}</span>
                      </div>
                      <p className="mt-1 font-mono text-text-secondary">
                        occurred {formatEventTime(event.occurredAt)} · recorded {formatEventTime(event.recordedAt)}
                      </p>
                      {event.snapshotRef && (
                        <p className="mt-1 break-all font-mono text-text-secondary">
                          snapshot {[
                            event.snapshotRef.variantId ? `variant ${event.snapshotRef.variantId}` : null,
                            event.snapshotRef.packageHash ? `package ${event.snapshotRef.packageHash.slice(0, 12)}…` : null,
                            event.snapshotRef.revision ? `revision ${event.snapshotRef.revision}` : null,
                          ].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {event.correction && (
                        <p className="mt-1 text-status-warning">
                          Corrects superseded {EVENT_LABELS[event.correction.originalEventType]} from {formatEventTime(event.correction.originalOccurredAt)}
                          {" "}(correction recorded {formatEventTime(event.correction.correctedAt)}).
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {(!guest || data.variants.length > 0) && !comparisonsSuppressed && (
              <section className="overflow-x-auto pt-4" data-testid="outcome-variants">
                <h2 className="mb-3 text-xl font-bold tracking-tight">Resume variants</h2>
                <table className="w-full min-w-[460px] text-left text-sm text-on-surface-variant">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 whitespace-nowrap">Variant</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Job</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Sent</th>
                      <th className="py-2 pr-3 whitespace-nowrap">Interviews</th>
                      <th className="py-2 whitespace-nowrap">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.variants.map((row) => (
                      <tr key={row.variantId ?? "none"} className="border-t border-border">
                        <td className="py-2 pr-3">{row.variantTitle}</td>
                        <td className="py-2 pr-3">{[row.roleTitle, row.company].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.applications}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.interviews}</td>
                        <td className="py-2 tabular-nums">{row.interviews}/{row.applications} · {(row.interviewRate * 100).toFixed(0)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
