"use client";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/design-system/app-shell";
import { PageHeader } from "@/components/design-system/page-header";
import { TrackerSubNav } from "@/components/tracker/tracker-sub-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDemoConfig } from "@/components/auth/session-user";

export interface OutcomePayload {
  funnel: Record<string, number>;
  interviewRate: number;
  medianResponseDays: number | null;
  variants: Array<{
    variantId: string | null;
    variantTitle: string;
    company: string | null;
    roleTitle: string | null;
    applications: number;
    interviews: number;
    offers: number;
    interviewRate: number;
  }>;
}

const FUNNEL = ["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED"] as const;

export function computeLocalOutcomePayload(
  jobs: Array<{ status?: string | null }>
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
  return {
    funnel,
    interviewRate: appliedTotal > 0 ? interviewsTotal / appliedTotal : 0,
    medianResponseDays: null,
    variants: [],
  };
}

const STAGE_TOP_RULE: Record<(typeof FUNNEL)[number], string> = {
  SAVED: "border-t-2 border-t-text-muted/70",
  APPLIED: "border-t-2 border-t-ember",
  INTERVIEWING: "border-t-2 border-t-signal",
  OFFER: "border-t-2 border-t-primary",
  REJECTED: "border-t-2 border-t-status-danger",
};

export function OutcomesPanel() {
  const [guest, setGuest] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [data, setData] = useState<OutcomePayload | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      fetch("/api/stats/outcomes", { signal: controller.signal }).then((res) =>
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
            let localJobs: Array<{ status?: string | null }> = [];
            try {
              const raw = workspaceStorage.getItem("resumeforge_guest_jobs");
              const parsed = raw ? JSON.parse(raw) : [];
              if (Array.isArray(parsed)) localJobs = parsed;
            } catch {
              localJobs = [];
            }
            setData(computeLocalOutcomePayload(localJobs));
          } else {
            setData(json.data);
          }
        }
      })
      .catch(() => {
        // Non-blocking: leave empty state on network or abort errors
      });
    return () => controller.abort();
  }, []);

  const max = data ? Math.max(1, ...FUNNEL.map((key) => data.funnel[key] ?? 0)) : 1;
  const totalTracked = data ? FUNNEL.reduce((sum, key) => sum + (data.funnel[key] ?? 0), 0) : 0;

  return (
    <AppShell variant="tracker" layout="page">
      <TrackerSubNav asHeading={false} />
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title={<>Pipeline <em className="title-emphasis">outcomes</em></>}
          description="See how your applications progress from saved roles to interviews and offers."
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

        {data && totalTracked === 0 && (
          <div className="flex flex-col items-center gap-3 py-12 text-center sm:py-20">
            <div aria-hidden="true" className="mb-3 h-28 w-44 bg-[url('/application-folder.svg')] bg-contain bg-center bg-no-repeat" />
            <h2 className="text-2xl font-bold tracking-tight">No applications yet.</h2>
            <p className="text-text-secondary">Mark a job <strong className="text-foreground">Applied</strong> in the tracker to see your progress here.</p>
            <Link href="/tracker" className="mt-3 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              Go to job tracker
            </Link>
          </div>
        )}

        {data && totalTracked > 0 && (
          <>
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
              <p className="border-t border-paper-ink/20 pt-4 text-base font-semibold tabular-nums">
                Interview rate {(data.interviewRate * 100).toFixed(0)}%
                {data.medianResponseDays !== null
                  ? ` · median ${data.medianResponseDays.toFixed(1)} days to a response`
                  : ""}
              </p>
            </section>

            {(!guest || data.variants.length > 0) && (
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
                        <td className="py-2 tabular-nums">{(row.interviewRate * 100).toFixed(0)}%</td>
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
