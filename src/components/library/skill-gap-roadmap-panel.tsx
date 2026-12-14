"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Briefcase, Loader2, Search } from "lucide-react";
import { fetchSessionPayload } from "@/components/auth/session-user";
import {
  buildSkillGapRoadmap,
  isSkillGapRoleFamily,
  isSkillGapTimeWindow,
  SKILL_GAP_ROLE_FAMILIES,
  type SkillGapEvidenceInput,
  type SkillGapJobInput,
  type SkillGapRoleFamily,
  type SkillGapTimeWindow,
} from "@/lib/jobs/skill-gap-roadmap";
import { workspaceStorage } from "@/lib/workspace-storage";
import { cn } from "@/lib/utils";

const FILTER_STORAGE_KEY = "skill-gap-roadmap-filters";

type ExpandedCount = {
  skill: string;
  kind: "required" | "preferred";
} | null;

function readStoredArray<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = workspaceStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function mergeById<T extends { id: string }>(localItems: T[], apiItems: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of localItems) {
    if (item?.id) merged.set(item.id, item);
  }
  for (const item of apiItems) {
    if (item?.id) merged.set(item.id, item);
  }
  return Array.from(merged.values());
}

async function fetchApiJson(url: string, signal: AbortSignal): Promise<{ data?: unknown; meta?: unknown }> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Request failed with ${response.status}`);
  const json: unknown = await response.json();
  if (!json || typeof json !== "object" || (json as { success?: boolean }).success === false) {
    throw new Error("Request did not succeed");
  }
  return json as { data?: unknown; meta?: unknown };
}

async function fetchApiList<T>(url: string, signal: AbortSignal): Promise<T[]> {
  const json = await fetchApiJson(url, signal);
  return Array.isArray(json.data) ? (json.data as T[]) : [];
}

async function fetchAllJobs(signal: AbortSignal): Promise<SkillGapJobInput[]> {
  const first = await fetchApiJson("/api/jobs?scope=tracked&limit=100&status=ALL&page=1", signal);
  const firstJobs = Array.isArray(first.data) ? (first.data as SkillGapJobInput[]) : [];
  const totalPages =
    first.meta && typeof first.meta === "object" && !Array.isArray(first.meta)
      ? Number((first.meta as { totalPages?: unknown }).totalPages)
      : 1;
  if (!Number.isFinite(totalPages) || totalPages <= 1) return firstJobs;

  const pageNumbers = Array.from({ length: Math.floor(totalPages) - 1 }, (_, index) => index + 2);
  const remaining = await Promise.all(
    pageNumbers.map((page) =>
      fetchApiList<SkillGapJobInput>(`/api/jobs?scope=tracked&limit=100&status=ALL&page=${page}`, signal)
    )
  );
  return [...firstJobs, ...remaining.flat()];
}

function shortDate(value: string | null): string {
  return value ? value.slice(0, 10) : "Undated";
}

function dateRangeLabel(range: { earliest: string | null; latest: string | null }): string {
  if (!range.earliest && !range.latest) return "No dated eligible roles";
  const earliest = shortDate(range.earliest);
  const latest = shortDate(range.latest);
  return earliest === latest ? earliest : `${earliest} → ${latest}`;
}

function domToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "skill";
}

function coverageClasses(state: "covered" | "planned-unverified" | "learning-need"): string {
  if (state === "covered") {
    return "border-status-success/35 bg-status-success/10 text-status-success-soft";
  }
  if (state === "planned-unverified") {
    return "border-status-warning/40 bg-status-warning/15 text-status-warning";
  }
  return "border-status-danger/30 bg-status-danger/10 text-status-danger";
}

function familyLabel(family: string): string {
  if (family === "ai-ml") return "AI / ML";
  if (family === "full-stack") return "Full-stack";
  return family.charAt(0).toUpperCase() + family.slice(1);
}

export function SkillGapRoadmapPanel() {
  const [jobs, setJobs] = useState<SkillGapJobInput[]>([]);
  const [evidence, setEvidence] = useState<SkillGapEvidenceInput[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadIndex, setReloadIndex] = useState(0);
  const [roleQuery, setRoleQuery] = useState("");
  const [roleFamily, setRoleFamily] = useState<SkillGapRoleFamily>("all");
  const [timeWindow, setTimeWindow] = useState<SkillGapTimeWindow>("all");
  const [filtersReady, setFiltersReady] = useState(false);
  const [expandedCount, setExpandedCount] = useState<ExpandedCount>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const sessionPromise = fetchSessionPayload();
        const [apiJobs, apiEvidence] = await Promise.all([
          fetchAllJobs(controller.signal),
          fetchApiList<SkillGapEvidenceInput>("/api/evidence", controller.signal),
        ]);
        await sessionPromise;
        if (controller.signal.aborted) return;
        setJobs(mergeById(readStoredArray<SkillGapJobInput>("resumeforge_guest_jobs"), apiJobs));
        setEvidence(mergeById(readStoredArray<SkillGapEvidenceInput>("resumeforge_guest_evidence"), apiEvidence));
      } catch (error) {
        if (!controller.signal.aborted) {
          setJobs([]);
          setEvidence([]);
          setLoadError(error instanceof Error ? error.message : "Unable to load skill gap data");
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [reloadIndex]);

  useEffect(() => {
    const refresh = () => setReloadIndex((value) => value + 1);
    window.addEventListener("resumeforge:evidence-changed", refresh);
    return () => window.removeEventListener("resumeforge:evidence-changed", refresh);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchSessionPayload().then(() => {
      if (cancelled) return;
      try {
        const raw = workspaceStorage.getItem(FILTER_STORAGE_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const stored = parsed as Record<string, unknown>;
          if (typeof stored.roleQuery === "string") setRoleQuery(stored.roleQuery);
          if (isSkillGapRoleFamily(stored.roleFamily)) setRoleFamily(stored.roleFamily);
          if (isSkillGapTimeWindow(stored.timeWindow)) setTimeWindow(stored.timeWindow);
        }
      } catch {
      } finally {
        if (!cancelled) setFiltersReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!filtersReady) return;
    workspaceStorage.setItem(
      FILTER_STORAGE_KEY,
      JSON.stringify({ roleQuery, roleFamily, timeWindow })
    );
  }, [filtersReady, roleQuery, roleFamily, timeWindow]);

  const roadmap = useMemo(
    () => buildSkillGapRoadmap(jobs, evidence, { roleQuery, roleFamily, timeWindow }),
    [jobs, evidence, roleQuery, roleFamily, timeWindow]
  );

  const expandedRow = expandedCount
    ? roadmap.skills.find((row) => row.skill === expandedCount.skill)
    : undefined;
  const expandedJobs = expandedRow && expandedCount
    ? expandedCount.kind === "required"
      ? expandedRow.required.contributingJobs
      : expandedRow.preferred.contributingJobs
    : [];

  return (
    <section
      id="skill-gap-roadmap"
      data-testid="skill-gap-roadmap-panel"
      aria-labelledby="skill-gap-roadmap-title"
      className="rounded-xl surface-raised edge-glow p-4 sm:p-5 space-y-5"
    >
      <div className="flex flex-col gap-2 border-b border-hairline pb-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-primary">Learning signal</p>
          <h2 id="skill-gap-roadmap-title" className="text-lg font-semibold text-foreground">
            Skill gap roadmap
          </h2>
          <p className="max-w-2xl text-sm text-text-secondary">
            Repeated required and preferred skills across distinct saved roles, compared only against verified evidence.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
          <Briefcase className="h-3.5 w-3.5 text-primary" aria-hidden />
          <span data-testid="skill-gap-date-range">{dateRangeLabel(roadmap.dateRange)}</span>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_150px]">
        <div className="relative">
          <label htmlFor="skill-gap-role-query" className="sr-only">
            Filter roles by title, family, or company
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input name="skill-role"
            id="skill-gap-role-query"
            data-testid="skill-gap-role-filter"
            type="search"
            value={roleQuery}
            onChange={(event) => setRoleQuery(event.target.value)}
            placeholder="Filter roles…"
            autoComplete="off"
            className="h-11 w-full rounded-[6px] border border-hairline bg-inset pl-9 pr-3 text-xs font-mono text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div>
          <label htmlFor="skill-gap-role-family" className="sr-only">
            Filter by role family
          </label>
          <select name="skill-family"
            id="skill-gap-role-family"
            data-testid="skill-gap-role-family-filter"
            value={roleFamily}
            onChange={(event) => setRoleFamily(event.target.value as SkillGapRoleFamily)}
            className="h-11 w-full rounded-[6px] border border-hairline bg-inset px-3 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All families</option>
            {SKILL_GAP_ROLE_FAMILIES.map((family) => (
              <option key={family} value={family}>{familyLabel(family)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="skill-gap-time-window" className="sr-only">
            Filter by posting age
          </label>
          <select name="skill-window"
            id="skill-gap-time-window"
            data-testid="skill-gap-time-filter"
            value={timeWindow}
            onChange={(event) => setTimeWindow(event.target.value as SkillGapTimeWindow)}
            className="h-11 w-full rounded-[6px] border border-hairline bg-inset px-3 text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All time</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex min-h-28 items-center justify-center gap-2 rounded-lg border border-hairline bg-inset/50 text-xs font-mono text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
          Loading skill gap roadmap…
        </div>
      ) : loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-danger/30 bg-status-danger/10 p-4 text-sm text-status-danger">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" aria-hidden />
            Skill gap data could not be loaded locally.
          </span>
          <button
            type="button"
            onClick={() => setReloadIndex((value) => value + 1)}
            className="min-h-9 rounded-md border border-status-danger/40 px-3 text-xs font-mono font-semibold hover:bg-status-danger/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-muted-foreground">
            <span data-testid="skill-gap-summary">
              {roadmap.denominator} eligible distinct roles · {roadmap.excludedCount} excluded · {roadmap.duplicateCount} duplicates folded
            </span>
          </div>

          {roadmap.exclusions.length > 0 && (
            <div data-testid="skill-gap-exclusions" className="rounded-lg border border-hairline bg-inset/50 p-3 text-xs text-text-secondary">
              <p className="font-mono font-semibold uppercase tracking-[0.12em] text-muted-foreground">Excluded roles</p>
              <ul className="mt-2 space-y-1">
                {roadmap.exclusions.map((exclusion) => (
                  <li key={exclusion.jobId} data-testid={`skill-gap-exclusion-${exclusion.jobId}`}>
                    <span className="font-semibold text-foreground">{exclusion.jobId}</span>
                    {" · "}{exclusion.company} — {exclusion.roleTitle}: {exclusion.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {roadmap.denominator === 0 ? (
            <div data-testid="skill-gap-empty-state" className="rounded-lg border border-dashed border-control/70 bg-inset/40 p-5 text-center">
              <h3 className="text-sm font-semibold text-foreground">No usable roles yet</h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">
                No eligible distinct roles match this view. To begin, save or extract a job with a full description in the tracker, then add verified evidence here so the roadmap can separate proven skills from learning needs.
              </p>
              <Link
                prefetch={false}
                href="/tracker"
                className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-[6px] bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Save or extract a job
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          ) : roadmap.skills.length === 0 ? (
            <div data-testid="skill-gap-empty-state" className="rounded-lg border border-dashed border-control/70 bg-inset/40 p-5 text-center">
              <h3 className="text-sm font-semibold text-foreground">No repeated skills found</h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-text-secondary">
                Eligible roles are present, but none has extractable required or preferred skills in this filter. Save or extract a fuller posting to begin building the roadmap.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline" data-testid="skill-gap-skill-list">
              {roadmap.skills.map((row) => {
                const token = domToken(row.skill);
                const requiredExpanded = expandedCount?.skill === row.skill && expandedCount.kind === "required";
                const preferredExpanded = expandedCount?.skill === row.skill && expandedCount.kind === "preferred";
                const isExpanded = requiredExpanded || preferredExpanded;
                const panelId = `skill-gap-jobs-${token}`;
                return (
                  <li key={row.skill} data-testid={`skill-gap-row-${row.skill}`} className="py-4 first:pt-1 last:pb-0">
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto_auto_auto] xl:items-center">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground">{row.skill}</h3>
                          <span
                            data-testid={`skill-gap-coverage-${row.skill}`}
                            className={cn("rounded-full border px-2 py-0.5 text-xs font-mono", coverageClasses(row.coverage.state))}
                          >
                            {row.coverage.label}
                          </span>
                        </div>
                        {row.coverage.state === "covered" && row.coverage.verifiedEvidence ? (
                          <p className="text-xs text-text-secondary">
                            Verified source: <span className="font-semibold text-foreground">{row.coverage.verifiedEvidence.title}</span>
                            <span className="font-mono text-muted-foreground"> · {row.coverage.verifiedEvidence.id}</span>
                          </p>
                        ) : row.coverage.state === "planned-unverified" && row.coverage.unverifiedEvidence ? (
                          <p className="text-xs text-text-secondary">
                            Unverified plan: <span className="font-semibold text-foreground">{row.coverage.unverifiedEvidence.title}</span>
                            <span className="font-mono text-muted-foreground"> · {row.coverage.unverifiedEvidence.id}</span>
                          </p>
                        ) : (
                          <p className="text-xs text-text-secondary">No verified evidence yet.</p>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid={`skill-gap-required-count-${row.skill}`}
                        aria-expanded={requiredExpanded}
                        aria-controls={panelId}
                        onClick={() => setExpandedCount(requiredExpanded ? null : { skill: row.skill, kind: "required" })}
                        className={cn(
                          "inline-flex min-h-10 items-center justify-between gap-3 rounded-[6px] border px-3 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          requiredExpanded
                            ? "border-primary/50 bg-primary/15 text-foreground"
                            : "border-hairline bg-inset text-text-secondary hover:bg-elevated hover:text-foreground"
                        )}
                      >
                        <span>Required</span>
                        <span className="font-mono font-semibold tabular-nums">{row.required.numerator}/{row.required.denominator}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`skill-gap-preferred-count-${row.skill}`}
                        aria-expanded={preferredExpanded}
                        aria-controls={panelId}
                        onClick={() => setExpandedCount(preferredExpanded ? null : { skill: row.skill, kind: "preferred" })}
                        className={cn(
                          "inline-flex min-h-10 items-center justify-between gap-3 rounded-[6px] border px-3 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          preferredExpanded
                            ? "border-primary/50 bg-primary/15 text-foreground"
                            : "border-hairline bg-inset text-text-secondary hover:bg-elevated hover:text-foreground"
                        )}
                      >
                        <span>Preferred</span>
                        <span className="font-mono font-semibold tabular-nums">{row.preferred.numerator}/{row.preferred.denominator}</span>
                      </button>

                      {row.coverage.state === "covered" ? (
                        <span className="inline-flex min-h-10 items-center text-xs font-mono text-muted-foreground">Evidence verified</span>
                      ) : (
                        <Link
                          prefetch={false}
                          data-testid={`skill-gap-practice-link-${row.skill}`}
                          href={`/practice?skill=${encodeURIComponent(row.skill)}`}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Practice gap
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      )}
                    </div>

                    {isExpanded && expandedCount && (
                      <div
                        id={panelId}
                        data-testid={`skill-gap-contributing-jobs-${row.skill}-${expandedCount.kind}`}
                        className="mt-3 rounded-lg border border-hairline bg-inset/50 p-3"
                      >
                        <p className="text-xs font-mono font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                          {expandedCount.kind === "required" ? "Required" : "Preferred"} in {expandedJobs.length} of {row.required.denominator} eligible roles
                        </p>
                        {expandedJobs.length === 0 ? (
                          <p className="mt-2 text-sm text-text-secondary">No eligible roles contribute to this count.</p>
                        ) : (
                          <ul className="mt-2 space-y-2">
                            {expandedJobs.map((job) => (
                              <li
                                key={job.id}
                                data-testid={`skill-gap-contributing-job-${job.id}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-panel px-3 py-2 text-sm"
                              >
                                <span className="min-w-0 text-foreground">
                                  <span className="font-semibold">{job.company}</span>
                                  <span className="text-text-secondary"> — {job.roleTitle}</span>
                                </span>
                                <span className="font-mono text-xs text-muted-foreground">{shortDate(job.postedDate)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
