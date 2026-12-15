"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/design-system/app-shell";
import { JobsMast } from "./jobs-mast";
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

const stageBars = {
  SAVED: "bg-text-muted",
  APPLIED: "bg-[#d69b72]",
  INTERVIEWING: "bg-signal",
  OFFER: "bg-[#93c5fd]",
  REJECTED: "bg-status-danger",
};

export function OutcomesPanel() {
  const [failed, setFailed] = useState(false);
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
        if (!json?.success) {
          setFailed(true);
          return;
        }
        const isGuest = Boolean(json.guest);
        setGuest(isGuest);
        if (isGuest) {
          let localJobs: Array<{ status?: string | null }> = [];
          try {
            const raw = localStorage.getItem("resumeforge_guest_jobs");
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) localJobs = parsed;
          } catch {
            localJobs = [];
          }
          setData(computeLocalOutcomePayload(localJobs));
        } else {
          setData(json.data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const max = data ? Math.max(1, ...FUNNEL.map((key) => data.funnel[key] ?? 0)) : 1;
  const totalTracked = data ? FUNNEL.reduce((sum, key) => sum + (data.funnel[key] ?? 0), 0) : 0;

  return (
    <AppShell variant="tracker" layout="page">
      <div className="jobsBoard">
        <JobsMast title={<>Pipeline <em>Outcomes</em></>} description="See where applications stand and which resumes lead to interviews.">
          <span>Tracked</span>
          <strong>{data ? totalTracked : failed ? "–" : "..."}</strong>
        </JobsMast>
        <TrackerSubNav />

        {guest && demoMode && (
          <div
            data-testid="outcomes-demo-mode-notice"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline py-4 text-sm text-text-secondary"
          >
            <span>
              This demo uses jobs saved in this browser. Resume comparisons and response times require a self-hosted account.
            </span>
            <Link
              href="/tracker"
              className="shrink-0 font-semibold text-primary underline underline-offset-2"
            >
              Open Job Tracker
            </Link>
          </div>
        )}

        {guest && !demoMode && (
          <div
            data-testid="outcomes-guest-mode-notice"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline py-4 text-sm text-text-secondary"
          >
            <span>
              Counts reflect jobs saved in this browser.{" "}
              <Link href="/login" className="font-semibold text-primary underline underline-offset-2">
                Sign in
              </Link>{" "}
              to see which resume variants get interviews.
            </span>
            <Link
              href="/tracker"
              className="shrink-0 font-semibold text-primary underline underline-offset-2"
            >
              Open Job Tracker
            </Link>
          </div>
        )}

        {failed && (
          <div className="jobsEmpty jobsBlank" role="alert">
            <h2 className="font-serif text-3xl">We couldn&apos;t load your outcomes.</h2>
            <button className="studio-secondary rounded-md px-4" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}

        {!data && !failed && (
          <div className="space-y-5 py-8" aria-busy="true" aria-label="Loading pipeline outcomes">
            {FUNNEL.map(stage => <Skeleton key={stage} className="h-5 w-full" />)}
          </div>
        )}

        {data && totalTracked === 0 && (
          <div className="jobsEmpty jobsBlank">
            <h2 className="font-serif text-3xl text-foreground">No applications yet</h2>
            <p>Save your first job to see it here. Update its stage as you hear back.</p>
            <Link href="/tracker/feed" className="rounded-md bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground">Discover jobs</Link>
          </div>
        )}

        {data && totalTracked > 0 && (
          <>
            <section className="grid items-center gap-8 border-b border-hairline py-8 md:grid-cols-[minmax(0,1fr)_2fr]" data-testid="outcome-funnel">
              <div className="md:border-r md:border-hairline md:pr-6">
                <h2 className="font-mono text-xs uppercase tracking-wider text-text-secondary">Interview rate</h2>
                <p className="my-2 font-serif text-6xl tabular-nums text-status-success-soft">
                  {totalTracked > (data.funnel.SAVED ?? 0) ? (data.interviewRate * 100).toFixed(0) + "%" : "—"}
                </p>
                <p className="text-sm text-text-secondary">
                  {data.medianResponseDays !== null
                    ? `Median response time of ${data.medianResponseDays.toFixed(1)} days`
                    : totalTracked === data.funnel.SAVED ? "Mark a job as Applied to start measuring." : "Based on submitted applications."}
                </p>
              </div>
              <div className="space-y-4" data-testid="outcome-stage-tiles">
                <h2 className="font-mono text-xs uppercase tracking-wider text-text-secondary">Jobs by stage</h2>
                {FUNNEL.map(status => {
                  const count = data.funnel[status] ?? 0;
                  return (
                    <div key={status} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-2 text-sm">
                      <span className="capitalize">{status.toLowerCase()}</span>
                      <div className="h-2 rounded bg-elevated">
                        <div className={`h-2 rounded ${stageBars[status]}`} style={{ width: `${100 * count / max}%` }} />
                      </div>
                      <span className="text-right font-mono tabular-nums">{count}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            {(!guest || data.variants.length > 0) && (
              <section className="overflow-x-auto py-6" data-testid="outcome-variants">
                <table className="w-full min-w-[460px] text-left text-sm text-text-secondary">
                  <caption className="pb-4 text-left text-xl font-semibold text-foreground">Resume performance</caption>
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
                    {!data.variants.length && <tr><td colSpan={5} className="border-t border-hairline py-4">No resume variants to compare yet.</td></tr>}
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
