"use client";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Briefcase, Sparkles } from "lucide-react";
import { ALL_QUESTIONS, COMPANY_LOGOS } from "@/lib/interview/questionDatabase";
import { AppShell } from "@/components/design-system/app-shell";
import { PageHeader } from "@/components/design-system/page-header";
import { PracticeCards } from "@/components/design-system/workspace-art";
import { BrandIcon, hasBrandIcon } from "@/components/design-system/brand-icon";
import { InterviewHub } from "@/components/interview/interview-hub";
import { ClaimQuestionsPanel } from "@/components/practice/claim-questions-panel";
import { getPracticeProgressSummary } from "@/lib/practice/progression";
import { extractLocationFromNotes } from "@/lib/ingestion/helpers";
import {
  buildTrackerDisambiguators,
  collapseDuplicateTrackerJobs,
} from "@/lib/jobs/posting-identity";
import { cn } from "@/lib/utils";

const DsaWorkspace = dynamic(
  () => import("@/components/interview/dsa-workspace").then((m) => m.DsaWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center p-8 text-xs font-mono text-muted-foreground">
        Loading DSA runner…
      </div>
    ),
  }
);

export interface TrackedJobOption {
  id: string;
  company: string;
  roleTitle: string;
  status?: string;
  rawDescription?: string;
  notes?: string | null;
  source?: string | null;
  appliedAt?: string | null;
  appliedVariantId?: string | null;
  variants?: Array<{ id: string; variantTitle: string }>;
  createdAt?: string;
}

export function resolvePracticeJobSelection(
  jobs: TrackedJobOption[],
  params: { jobId?: string | null; company?: string | null; role?: string | null }
): { jobs: TrackedJobOption[]; selectedJobId: string } {
  const paramJobId = params.jobId?.trim() || "";
  const paramCompany = params.company?.trim() || "";
  const paramRole = params.role?.trim() || "";

  let deduped = collapseDuplicateTrackerJobs(jobs);
  if (paramJobId) {
    const exact = jobs.find((j) => j.id === paramJobId);
    if (exact && !deduped.some((j) => j.id === paramJobId)) {
      deduped = [exact, ...deduped];
    }
    if (deduped.some((j) => j.id === paramJobId)) {
      return { jobs: deduped, selectedJobId: paramJobId };
    }
    if (paramCompany || paramRole) {
      const synthetic: TrackedJobOption = {
        id: paramJobId,
        company: paramCompany || "Target Company",
        roleTitle: paramRole || "Target Role",
      };
      return { jobs: [synthetic, ...deduped], selectedJobId: paramJobId };
    }
    return { jobs: deduped, selectedJobId: "" };
  }

  if (paramCompany) {
    const normCompany = paramCompany.toLowerCase();
    if (paramRole) {
      const normRole = paramRole.toLowerCase();
      const matched = deduped.find(
        (j) =>
          j.company.toLowerCase() === normCompany &&
          j.roleTitle.toLowerCase() === normRole
      );
      return { jobs: deduped, selectedJobId: matched?.id ?? "" };
    }
    const matched = deduped.find((j) => j.company.toLowerCase() === normCompany);
    return { jobs: deduped, selectedJobId: matched?.id ?? "" };
  }

  return { jobs: deduped, selectedJobId: "" };
}

export function formatPracticeJobOptionLabel(
  job: TrackedJobOption,
  disambiguator?: string
): string {
  const loc = extractLocationFromNotes(job.notes || "");
  const suffixParts = [loc, disambiguator].filter(Boolean);
  const base = `${job.company} — ${job.roleTitle}`;
  return suffixParts.length > 0 ? `${base} (${suffixParts.join(" · ")})` : base;
}

export function describePracticeQuestionScope(
  job: { company: string; roleTitle: string } | null
): {
  kind: "company" | "general";
  count: number;
  companyName: string | null;
  message: string;
} {
  if (!job) {
    return {
      kind: "general",
      count: ALL_QUESTIONS.length,
      companyName: null,
      message: `Showing general question bank (${ALL_QUESTIONS.length} questions).`,
    };
  }
  const norm = job.company.trim().toLowerCase();
  const matchedCompany = norm
    ? COMPANY_LOGOS.find(
        (c) =>
          c.slug.toLowerCase() === norm ||
          c.name.toLowerCase() === norm ||
          norm.includes(c.slug.toLowerCase()) ||
          norm.includes(c.name.toLowerCase())
      )
    : undefined;
  const companyCount = matchedCompany
    ? ALL_QUESTIONS.filter((q) => q.companyTags.includes(matchedCompany.slug)).length
    : 0;

  if (matchedCompany && companyCount > 0) {
    return {
      kind: "company",
      count: companyCount,
      companyName: matchedCompany.name,
      message: `Showing ${companyCount} ${matchedCompany.name}-tagged questions (company-wide bank; general across ${matchedCompany.name} roles, not tailored to ${job.roleTitle}).`,
    };
  }

  return {
    kind: "general",
    count: ALL_QUESTIONS.length,
    companyName: null,
    message: `Showing general question bank (${ALL_QUESTIONS.length} questions) — no role- or company-specific question set is on file for ${job.roleTitle} at ${job.company}.`,
  };
}

export function formatPracticeQuestionCountLabel(
  filteredCount: number,
  totalCount: number
): string {
  return filteredCount === totalCount
    ? `${totalCount} questions`
    : `${filteredCount} of ${totalCount} questions`;
}

export function PracticeWorkspace() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const paramJobId = searchParams.get("jobId");
  const paramCompany = searchParams.get("company");
  const paramRole = searchParams.get("role");
  const paramSkill = searchParams.get("skill")?.trim() || "";
  const tab = searchParams.get("tab");
  const problem = searchParams.get("problem") || searchParams.get("slug");
  const mainTab = tab === "runner" || (tab !== "questions" && problem) ? "runner" : "questions";
  const [trackedJobs, setTrackedJobs] = useState<TrackedJobOption[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [progressSummary, setProgressSummary] = useState(() => ({
    solvedCount: 0,
    targetProblemLinks: {} as Record<string, string[]>,
  }));

  const handleFilteredCountChange = useCallback((_filteredCount: number) => {}, []);

  useEffect(() => {
    if (mainTab === "questions") {
      setProgressSummary(getPracticeProgressSummary());
    }
  }, [mainTab]);

  useEffect(() => {
    let cancelled = false;
    async function loadJobs() {
      let loaded: TrackedJobOption[] = [];
      try {
        const res = await fetch("/api/jobs?scope=tracked");
        if (res.ok) {
          const data = await res.json();
          const apiJobs = Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.jobs)
              ? data.jobs
              : [];
          if (apiJobs.length > 0) {
            loaded = apiJobs;
          }
        }
      } catch {
        // Fallback to localStorage
      }
      try {
        const guestJobsRaw = workspaceStorage.getItem("resumeforge_guest_jobs");
        if (guestJobsRaw) {
          const parsed = JSON.parse(guestJobsRaw);
          if (Array.isArray(parsed)) {
            const existingIds = new Set(loaded.map((j) => j.id));
            for (const g of parsed) {
              if (g && typeof g.id === "string" && !existingIds.has(g.id)) {
                loaded.push(g);
              }
            }
          }
        }
      } catch {
        // Ignore parse error
      }
      if (paramJobId && !loaded.some((j) => j.id === paramJobId)) {
        try {
          const jobRes = await fetch(`/api/jobs/${encodeURIComponent(paramJobId)}`);
          if (jobRes.ok) {
            const jobJson = await jobRes.json();
            if (jobJson?.success && jobJson.data && typeof jobJson.data.id === "string") {
              loaded.push(jobJson.data);
            }
          }
        } catch {
          // Fallback handled by resolvePracticeJobSelection
        }
      }
      if (!cancelled) {
        const resolved = resolvePracticeJobSelection(loaded, {
          jobId: paramJobId,
          company: paramCompany,
          role: paramRole,
        });
        setTrackedJobs(resolved.jobs);
        setSelectedJobId(resolved.selectedJobId);
      }
    }
    void loadJobs();
    return () => {
      cancelled = true;
    };
  }, [paramJobId, paramCompany, paramRole]);

  const disambiguators = useMemo(() => buildTrackerDisambiguators(trackedJobs), [trackedJobs]);
  const selectedJob = trackedJobs.find((j) => j.id === selectedJobId) || null;
  const questionScope = useMemo(() => describePracticeQuestionScope(selectedJob), [selectedJob]);
  const targetProgressRows = useMemo(() => Object.entries(progressSummary.targetProblemLinks)
    .map(([jobId, problemIds]) => {
      const job = trackedJobs.find((entry) => entry.id === jobId);
      return {
        jobId,
        count: problemIds.length,
        label: job ? `${job.roleTitle} · ${job.company}` : jobId,
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => a.label.localeCompare(b.label)), [progressSummary, trackedJobs]);

  const handleSelectJobChange = (nextJobId: string) => {
    setSelectedJobId(nextJobId);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("company");
    params.delete("role");
    if (nextJobId) {
      params.set("jobId", nextJobId);
    } else {
      params.delete("jobId");
    }
    const qs = params.toString();
    router.replace(qs ? `/practice?${qs}` : "/practice", { scroll: false });
  };

  const openTab = (tab: "questions" | "runner") => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.push(`/practice?${params.toString()}`);
  };

  return (
    <AppShell variant="quiet" layout={mainTab === "runner" ? "workspace" : "page"}>
      <div className="flex min-h-0 flex-1 flex-col text-rf-cloud">
        {mainTab === "questions" ? (
          <div className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-8 space-y-4">
            <PageHeader
              title={<>Interview <em className="title-emphasis">Prep</em></>}
              description="Core algorithmic patterns, system design, and online assessments. Open a problem in the code runner when you want to write it."
              illustration={<PracticeCards targeted={Boolean(selectedJob)} />}
            />

            {/* Contextual Tracked Job Selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline px-1 pb-4 pt-1">
              <div className="flex items-center gap-2.5">
                <Briefcase className="h-4 w-4 text-primary shrink-0" />
                <div>
                  <label
                    htmlFor="practice-job-context-select"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Target role
                  </label>
                  <p className="text-sm text-text-secondary">
                    Choose a saved job to practice questions for that role.
                  </p>
                </div>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <select
                  id="practice-job-context-select"
                  name="practiceJobContext"
                  data-testid="practice-job-context-select"
                  value={selectedJobId}
                  onChange={(e) => handleSelectJobChange(e.target.value)}
                  className="min-h-11 sm:h-9 w-full sm:w-auto sm:min-w-[220px] max-w-full rounded-[6px] border border-control/70 bg-inset px-3 text-base sm:text-xs text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <option value="">General Prep (All Roles)</option>
                  {trackedJobs.map((job) => (
                    <option key={job.id} value={job.id}>
                      {formatPracticeJobOptionLabel(job, disambiguators.get(job.id))}
                    </option>
                  ))}
                </select>
                <Link
                  prefetch={false}
                  href="/library#skill-gap-roadmap"
                  data-testid="practice-skill-gap-roadmap-link"
                  className="inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-[6px] border border-hairline bg-elevated px-3 text-xs font-mono font-semibold text-text-secondary transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Skill gap roadmap
                </Link>
              </div>
            </div>

            <div
              data-testid="practice-progress-summary"
              className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-panel px-4 py-3"
            >
              <span
                data-testid="practice-global-solved-count"
                className="rounded-full border border-status-success/35 bg-status-success/10 px-2.5 py-1 font-mono text-xs font-semibold text-status-success-soft"
              >
                {progressSummary.solvedCount} solved
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Target links
              </span>
              {targetProgressRows.length > 0 ? (
                targetProgressRows.map((row) => (
                  <button
                    key={row.jobId}
                    type="button"
                    data-testid={`practice-target-progress-${row.jobId}`}
                    onClick={() => handleSelectJobChange(row.jobId)}
                    className="inline-flex min-h-11 sm:min-h-0 items-center rounded-full border border-primary/35 bg-primary/10 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    {row.label} · {row.count} linked
                  </button>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">
                  Record an outcome in the code runner to link practice to a target role.
                </span>
              )}
            </div>

            {selectedJob && (
              <div
                data-testid="practice-target-job-banner"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-primary/10 px-4 py-3 text-xs"
              >
                <div className="flex items-start gap-2 text-foreground min-w-0">
                  <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span>
                        Prepping for <strong className="font-semibold text-foreground">{selectedJob.roleTitle}</strong> at
                      </span>
                      <strong className="inline-flex items-center gap-1 font-semibold text-foreground">
                        {hasBrandIcon(selectedJob.company) && (
                          <BrandIcon name={selectedJob.company} className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                        {selectedJob.company}
                      </strong>
                    </span>
                    <p
                      data-testid="practice-question-scope-notice"
                      className="text-xs text-text-secondary"
                    >
                      {questionScope.message}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openTab("runner")}
                    className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-primary/35 bg-primary/15 px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs sm:text-xs font-semibold text-primary hover:bg-primary/25"
                  >
                    Open Code Runner &rarr;
                  </button>
                </div>
              </div>
            )}

            {paramSkill && (
              <div
                data-testid="practice-gap-skill-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-success/35 bg-status-success/10 px-4 py-2.5 text-xs text-status-success-soft"
              >
                <span>
                  Focused practice for missing skill: <strong className="font-semibold text-foreground">{paramSkill}</strong>
                </span>
                <p className="text-sm text-foreground">
                  How would you use {paramSkill} in this role? Describe one trade-off and how you would test your approach.
                </p>
              </div>
            )}
          </div>
        ) : null}

        <div className="border-b border-hairline mt-2">
        <div
          role="tablist"
          aria-label="Practice workspace views"
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            const tabs = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
            );
            const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (current < 0 || tabs.length === 0) return;
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                ? tabs.length - 1
                : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
            event.preventDefault();
            tabs[next]?.focus();
            tabs[next]?.click();
          }}
          className={cn(
            "flex items-center gap-4 sm:gap-6 px-4 md:px-8 overflow-x-auto scrollbar-none",
            mainTab === "questions" && "mx-auto w-full max-w-6xl"
          )}
          data-testid="practice-main-tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === "questions"}
            tabIndex={mainTab === "questions" ? 0 : -1}
            onClick={() => openTab("questions")}
            data-testid="tab-technical-questions"
            className={cn(
              "min-h-11 shrink-0 whitespace-nowrap border-b-2 px-1 text-xs font-medium",
              mainTab === "questions"
                ? "border-primary text-foreground"
                : "border-transparent text-text-secondary hover:text-foreground"
            )}
          >
            Questions
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mainTab === "runner"}
            tabIndex={mainTab === "runner" ? 0 : -1}
            onClick={() => openTab("runner")}
            data-testid="tab-code-runner"
            className={cn(
              "min-h-11 shrink-0 whitespace-nowrap border-b-2 px-1 text-xs font-medium",
              mainTab === "runner"
                ? "border-primary text-foreground"
                : "border-transparent text-text-secondary hover:text-foreground"
            )}
          >
            Code Runner
          </button>
          {mainTab === "runner" && selectedJob && (
            <span
              data-testid="practice-runner-job-pill"
              className="ml-auto shrink-0 inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-foreground max-w-[260px]"
              title={`Prepping: ${selectedJob.roleTitle} · ${selectedJob.company}`}
            >
              <Briefcase className="h-3 w-3 text-primary shrink-0" aria-hidden />
              <span className="truncate">
                Prepping: {selectedJob.roleTitle} · {selectedJob.company}
              </span>
            </span>
          )}
        </div>
        </div>

        {mainTab === "questions" ? (
          <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 space-y-8">
            <ClaimQuestionsPanel job={selectedJob} />
            <InterviewHub
              targetCompany={selectedJob?.company}
              targetRoleTitle={selectedJob?.roleTitle}
              focusSkill={paramSkill || undefined}
              onFilteredCountChange={handleFilteredCountChange}
              onSolveInRunner={(slug) => {
                const params = new URLSearchParams(searchParams.toString());
                params.set("tab", "runner");
                params.set("problem", slug);
                params.delete("slug");
                router.push(`/practice?${params.toString()}`);
              }}
            />
          </div>
        ) : (
          <DsaWorkspace embedded targetJob={selectedJob} />
        )}
      </div>
    </AppShell>
  );
}
