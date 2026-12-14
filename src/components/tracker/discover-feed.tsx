"use client";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  Search,
  ExternalLink,
  Sparkles,
  Building2,
  MapPin,
  Calendar,
  CheckCircle2,
  Loader2,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Globe2,
  SlidersHorizontal,
  AlertTriangle,
  Eye,
} from "lucide-react";
import { AppShell } from "@/components/design-system/app-shell";
import { DiscoveryCompass } from "@/components/design-system/workspace-art";
import { CommandButton } from "@/components/design-system/command-button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DiscoverPreviewPane } from "./discover-preview-pane";
import { JobComparison } from "./job-comparison";
import { comparisonKey, toggleComparison, type ComparisonJob } from "@/lib/jobs/job-comparison";
import { MobileDiscoverFilters } from "./mobile-discover-filters";
import { TrackerSubNav } from "@/components/tracker/tracker-sub-nav";
import { fetchDemoConfig, fetchSessionPayload } from "@/components/auth/session-user";
import { isSafeHref } from "@/lib/security/safe-url";
import {
  CANADIAN_CITIES, CURATED_COMPANIES, MIN_SALARY_OPTIONS, MIN_SCORE_OPTIONS,
  POSTED_OPTIONS, RADIUS_OPTIONS, SORT_OPTIONS, SOURCES, WORKPLACE_OPTIONS,
  changeDiscoverFilters, defaults, parseDiscoverFilters, serializeDiscoverFilters,
  type DiscoverFilters,
} from "@/lib/jobs/discover-filters";
import { matchSkillToken } from "@/lib/matching/matcher";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import { isPlaceholderDescription } from "@/lib/ingestion/helpers";
import { convertHtmlToCleanMarkdown } from "@/lib/ingestion/jd-format";
import type { ScoreBreakdown } from "@/lib/scoring/blended-sort";
import { displayScore } from "@/lib/scoring/blended-display";
import type { DiscoverCompatibility, FitStatus } from "@/lib/scoring/compatibility-engine";
import { JobCardSignalBadge } from "@/components/tracker/job-card-signal-badge";
import { CompanyAvatar } from "@/components/tracker/company-avatar";
import { FitPercentageDial } from "@/components/tracker/fit-percentage-dial";
import { TechDiffPillList } from "@/components/tracker/tech-diff-pill-list";
import { normalizeCompanyIntel, formatFundingBadge, formatH1BBadge } from "@/lib/companyIntel";
import { buildDiscoverDisambiguators, extractRequisitionUrl } from "@/lib/jobs/posting-identity";

export interface IngestedJobItem {
  id: string;
  externalId: string;
  source: string;
  companyName: string;
  title: string;
  location: string;
  workplaceType: string;
  isCanadianEligible: boolean;
  description?: string;
  descriptionHtml?: string;
  applyUrl: string;
  postedAt: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  createdAt: string;
  blendedScore?: number;
  scoreBreakdown?: ScoreBreakdown;
  fitStatus?: FitStatus;
  requirements?: { requiredSkills: string[]; preferredSkills: string[] };
  compatibility?: DiscoverCompatibility;
  trackedJob?: {
    id: string;
    status: string;
  } | null;
}

function filterUrl(filters: DiscoverFilters) {
  const url = new URL(window.location.href);
  url.search = serializeDiscoverFilters(filters, url.searchParams).toString();
  return url.href;
}

const FILTER_CONTROL =
  "h-11 py-0 leading-normal rounded-md border border-hairline bg-rf-elevated px-2.5 text-sm text-rf-cloud placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary/60";

type FeedNotification = {
  message: string;
  tone: "success" | "error";
};

const GUEST_JOBS_KEY = "resumeforge_guest_jobs";

type GuestConnectorJob = {
  id: string;
  ingestedJobId?: unknown;
  company?: unknown;
  roleTitle?: unknown;
  source?: unknown;
  notes?: unknown;
};

type DiscoverListingIdentity = Pick<IngestedJobItem, "id" | "companyName" | "title" | "source" | "location" | "applyUrl">;

function isGuestTrackerJob(row: unknown): row is GuestConnectorJob {
  return typeof row === "object" && row !== null && "id" in row &&
    typeof row.id === "string" && row.id.startsWith("guest-job-");
}

function readGuestJobs(): unknown[] {
  const rows: unknown = JSON.parse(workspaceStorage.getItem(GUEST_JOBS_KEY) ?? "[]");
  if (!Array.isArray(rows)) throw new Error("Invalid local tracker data");
  return rows;
}

function guestJobNotes(job: DiscoverListingIdentity): string {
  return [job.location ? `Location: ${job.location}` : "", job.applyUrl ? `Apply: ${job.applyUrl}` : ""]
    .filter(Boolean)
    .join("\n");
}

export function findGuestTrackedJobId(job: DiscoverListingIdentity, rows: unknown[]): string | null {
  const guestJobs = rows.filter(isGuestTrackerJob);
  const linked = guestJobs.find((row) => row.ingestedJobId === job.id);
  if (linked) return linked.id;

  // Older connector saves carry only the original listing details and notes.
  if (!extractRequisitionUrl(job.applyUrl)) return null;
  const notes = guestJobNotes(job);
  const matches = guestJobs.filter((row) =>
    row.ingestedJobId == null &&
    row.company === job.companyName &&
    row.roleTitle === job.title &&
    row.source === job.source &&
    row.notes === notes
  );
  return matches.length === 1 ? matches[0].id : null;
}

export function extractPromotedJobId(data: unknown): { id: string | null; status: string } {
  if (!data || typeof data !== "object") return { id: null, status: "SAVED" };
  const record = data as {
    id?: unknown;
    status?: unknown;
    job?: { id?: unknown; status?: unknown };
  };
  const rawId = record.id ?? record.job?.id;
  const rawStatus = record.status ?? record.job?.status;
  return {
    id: typeof rawId === "string" && rawId.length > 0 ? rawId : null,
    status: typeof rawStatus === "string" && rawStatus.length > 0 ? rawStatus : "SAVED",
  };
}

export { matchesCuratedCompany } from "@/lib/jobs/posting-identity";

async function readJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function formatFit(score: number | null) {
  const value = displayScore(score);
  return value === null ? "N/A" : value + "%";
}

function localSkills(): string[] {
  const skills = new Set<string>();
  try {
    const items = JSON.parse(workspaceStorage.getItem("resumeforge_guest_evidence") ?? "[]");
    if (!Array.isArray(items)) return [];
    for (const item of items) {
      if (item?.status !== "verified" || !Array.isArray(item.tags)) continue;
      for (const tag of item.tags) {
        if (typeof tag === "string" && tag.trim()) skills.add(tag.trim().toLowerCase());
      }
    }
  } catch {
    // Storage may be unavailable in a private browser.
  }
  return Array.from(skills);
}

type ListingText = { description: string; descriptionHtml: string };

async function fetchListingText(id: string): Promise<ListingText> {
  const response = await fetch(`/api/connectors/jobs?id=${encodeURIComponent(id)}`);
  const json = await readJsonSafe(response);
  const row = json?.data as Partial<IngestedJobItem> | undefined;
  if (!response.ok || !json?.success || row?.id !== id || typeof row.description !== "string") {
    throw new Error("Could not load the job description.");
  }
  return { description: row.description, descriptionHtml: row.descriptionHtml ?? "" };
}

export function DiscoverFeed() {
  const [jobs, setJobs] = useState<IngestedJobItem[]>([]);
  const [comparison, setComparison] = useState<ComparisonJob[]>([]);
  const comparisonKeys = useMemo(() => new Set(comparison.map(comparisonKey)), [comparison]);
  const [totalJobs, setTotalJobs] = useState(0);
  const [candidatesCapped, setCandidatesCapped] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const [filters, setFilters] = useState<DiscoverFilters | null>(null);
  const {
    page, q: debouncedSearch, company: companyFilter, source: sourceFilter,
    workplace: workplaceFilter, city: cityFilter, radiusKm: radiusFilter,
    minSalary: minSalaryFilter, minScore: minScoreFilter, sort: sortOrder,
    canadianOnly, postedWithin,
  } = filters ?? defaults;
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [hasEvidence, setHasEvidence] = useState(false);
  const [evidenceChecked, setEvidenceChecked] = useState(false);
  const [clientSkills, setClientSkills] = useState<string[]>([]);
  const [previewJobId, setPreviewJobId] = useState<string | null>(null);
  const previewIndex = jobs.findIndex(job => job.id === previewJobId);
  const previewJob = jobs[previewIndex];
  const previewTarget = useRef<HTMLElement | null>(null);
  const previewSequence = useRef(0);

  function closePreview() {
    previewSequence.current++;
    setPreviewJobId(null);
  }

  const [viewer, setViewer] = useState<"demo" | "account" | "guest" | "unknown" | null>(null);
  const listingText = useRef(new Map<string, Promise<ListingText>>());
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);

  // Preview and a concurrent local save share a request, scoped to the current page.
  const getText = useCallback((job: IngestedJobItem) => {
    if (job.description || job.descriptionHtml) {
      return Promise.resolve({ description: job.description ?? "", descriptionHtml: job.descriptionHtml ?? "" });
    }
    const pending = listingText.current.get(job.id);
    if (pending) return pending;
    const request = fetchListingText(job.id).catch((error) => {
      if (listingText.current.get(job.id) === request) listingText.current.delete(job.id);
      throw error;
    });
    listingText.current.set(job.id, request);
    return request;
  }, []);

  const openPreview = async (job: IngestedJobItem) => {
    const sequence = ++previewSequence.current;
    previewTarget.current = document.getElementById("discover-title-" + job.id);
    setPreviewJobId(job.id);
    setPreviewErrorId(null);
    if (job.description || job.descriptionHtml) return;
    try {
      const text = await getText(job);
      if (sequence !== previewSequence.current) return;
      setJobs(rows => rows.map(row => row.id === job.id ? { ...row, ...text } : row));
    } catch {
      if (sequence === previewSequence.current) setPreviewErrorId(job.id);
    }
  };
  const [guestJobs, setGuestJobs] = useState<unknown[]>([]);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [notification, setNotification] = useState<FeedNotification | null>(null);

  const getTrackedJobId = (job: IngestedJobItem) => {
    if (viewer === "demo" || viewer === "guest") return findGuestTrackedJobId(job, guestJobs);
    return viewer === null ? null : job.trackedJob?.id ?? null;
  };
  const canSync = viewer === "account";
  const previewTrackedJobId = previewJob ? getTrackedJobId(previewJob) : null;

  useEffect(() => {
    // The feed only returns saved links proven to belong to this viewer.
    if ((viewer === "unknown" || viewer === "guest") && jobs.some((job) => job.trackedJob?.id)) {
      setViewer("account");
    }
  }, [jobs, viewer]);

  useEffect(() => {
    let cancelled = false;
    const refreshGuestJobs = () => {
      try {
        setGuestJobs(readGuestJobs());
      } catch {
        setGuestJobs([]);
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === GUEST_JOBS_KEY || event.key === null) refreshGuestJobs();
    };

    void Promise.all([fetchDemoConfig(), fetchSessionPayload()]).then(([config, session]) => {
      const scope = config.demoMode ? "demo" : session.data ? "account" : session.error ? "unknown" : "guest";
      if (cancelled) return;
      if (scope === "demo" || scope === "guest") {
        setClientSkills(localSkills());
        refreshGuestJobs();
        window.addEventListener("storage", handleStorage);
        window.addEventListener("pageshow", refreshGuestJobs);
      }
      setViewer(scope);
    });

    return () => {
      cancelled = true;
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("pageshow", refreshGuestJobs);
    };
  }, []);

  const activeSecondaryFilterCount =
    (minSalaryFilter !== "0" ? 1 : 0) +
    (sourceFilter !== "ALL" ? 1 : 0) +
    (workplaceFilter !== "ALL" ? 1 : 0) +
    (canadianOnly ? 1 : 0) +
    (postedWithin !== "all" ? 1 : 0);

  const hasAnyActiveFilter = Boolean(
    searchQuery.trim() ||
      debouncedSearch ||
      companyFilter ||
      cityFilter !== "ALL" ||
      minScoreFilter !== "0" ||
      sortOrder !== defaults.sort ||
      activeSecondaryFilterCount > 0
  );

  const activeFilterLabels = [
    (debouncedSearch || searchQuery.trim()) && `Search “${(debouncedSearch || searchQuery).trim()}”`,
    companyFilter && `Company: ${companyFilter}`,
    cityFilter !== "ALL" && `City: ${cityFilter} (${radiusFilter} km)`,
    minScoreFilter !== "0" && `Match ≥ ${minScoreFilter}%`,
    minSalaryFilter !== "0" && `Salary ≥ ${minSalaryFilter}`,
    sourceFilter !== "ALL" && `Source: ${sourceFilter}`,
    workplaceFilter !== "ALL" && `Workplace: ${workplaceFilter}`,
    canadianOnly && "Canada only",
    postedWithin !== "all" && `Posted within ${postedWithin}`,
  ].filter((label): label is string => Boolean(label));

  // Hydration and history traversal restore one snapshot before any list request.
  useEffect(() => {
    function restore() {
      const next = parseDiscoverFilters(new URLSearchParams(window.location.search));
      const canonical = filterUrl(next);
      if (canonical !== window.location.href) window.history.replaceState(null, "", canonical);
      setSearchQuery(next.q);
      setFilters(next);
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  const commit = useCallback((patch: Partial<DiscoverFilters>) => {
    if (!filters) return;
    const next = changeDiscoverFilters(filters, patch);
    if (next === filters) return;
    window.history.pushState(null, "", filterUrl(next));
    setFilters(next);
  }, [filters]);

  function handleClearAllFilters() {
    setSearchQuery("");
    commit(defaults);
  }

  useEffect(() => {
    const q = searchQuery.trim();
    if (q === debouncedSearch) return;
    const timer = window.setTimeout(() => commit({ q }), 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedSearch, commit]);

  const fetchAbortRef = useRef<AbortController | null>(null);

  const fetchIngestedJobs = useCallback(async () => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: "30",
        postedWithin,
        sort: sortOrder === "blended" ? "auto" : sortOrder,
        view: clientSkills.length ? "text" : "summary",
      });
      if (companyFilter) params.set("company", companyFilter);
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (sourceFilter !== "ALL") params.set("source", sourceFilter);
      if (workplaceFilter !== "ALL") params.set("workplace", workplaceFilter);
      if (cityFilter !== "ALL") {
        params.set("city", cityFilter);
        params.set("radiusKm", radiusFilter);
      }
      if (minSalaryFilter !== "0") params.set("minSalary", minSalaryFilter);
      if (minScoreFilter !== "0") params.set("minScore", minScoreFilter);
      if (canadianOnly) params.set("canadianOnly", "true");

      const res = await fetch(`/api/connectors/jobs?${params.toString()}`, {
        signal: controller.signal,
      });
      const json = await readJsonSafe(res);
      if (!controller.signal.aborted && res.ok && json?.success) {
        setLoadFailed(false);
        const meta = json.meta as { total?: number; totalPages?: number; capped?: boolean } | undefined;
        // The API resolves requisition identity and pages after filtering.
        const rows = Array.isArray(json.data) ? json.data as IngestedJobItem[] : [];
        listingText.current.clear();
        closePreview();
        setHasEvidence(Boolean(json.hasEvidence));
        setEvidenceChecked(true);
        setJobs(rows);
        setComparison(current => current.map(row => rows.find(next => next.id === row.id) ?? row));
        setCandidatesCapped(meta?.capped === true);
        setTotalJobs(meta?.total ?? rows.length);
        setTotalPages(meta?.totalPages ?? 1);
      } else if (!controller.signal.aborted && (!res.ok || !json?.success)) {
        setLoadFailed(true);
        const errMsg =
          (typeof json?.message === "string" && json.message) ||
          (typeof json?.error === "string" && json.error) ||
          `Failed to load discovered jobs (HTTP ${res.status}).`;
        setNotification({ message: errMsg, tone: "error" });
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      console.error("Failed to fetch connector jobs:", err);
      if (!controller.signal.aborted) {
        setLoadFailed(true);
        setNotification({ message: "Network error loading discovered jobs.", tone: "error" });
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [
    page,
    debouncedSearch,
    companyFilter,
    sourceFilter,
    workplaceFilter,
    cityFilter,
    radiusFilter,
    minSalaryFilter,
    minScoreFilter,
    sortOrder,
    canadianOnly,
    postedWithin,
    clientSkills.length,
  ]);

  const feedReady = filters !== null && viewer !== null;
  useEffect(() => {
    if (!feedReady) return;
    void fetchIngestedJobs();
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, [feedReady, fetchIngestedJobs]);

  const disambiguatorById = useMemo(() => buildDiscoverDisambiguators(jobs), [jobs]);

  const jobCardMeta = useMemo(() => {
    const map = new Map<
      string,
      {
        fundingBadge: ReturnType<typeof formatFundingBadge>;
        h1bBadge: ReturnType<typeof formatH1BBadge>;
        matchedClientSkills: string[];
        requiredTags: { skill: string; verified: boolean }[];
      }
    >();
    for (const j of jobs) {
      const intel = normalizeCompanyIntel(j.companyName);
      const fundingBadge = formatFundingBadge(intel.fundingIntel);
      const h1bBadge = formatH1BBadge(intel.h1bIntel);
      const haystack = clientSkills.length ? `${j.title} ${j.description || ""}` : "";
      const matchedClientSkills = clientSkills.filter(skill => matchSkillToken(haystack, skill));
      const requiredTags = (j.requirements?.requiredSkills ?? []).map(skill => ({
        skill, verified: clientSkills.some(tag => matchSkillToken(skill, tag)),
      }));
      map.set(j.id, { fundingBadge, h1bBadge, matchedClientSkills, requiredTags });
    }
    return map;
  }, [jobs, clientSkills]);

  const handleSyncPublicFeeds = async () => {
    if (!canSync) return;
    try {
      setIsSyncing(true);
      setNotification(null);
      const res = await fetch("/api/connectors/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = await readJsonSafe(res);
      if (res.ok && json?.success) {
        const data = json.data as { summary?: { totalFound: number; totalInserted: number; providerCount: number } } | undefined;
        const summary = data?.summary;
        const msg = summary
          ? `Synced ${summary.totalFound} jobs (${summary.totalInserted} new) from ${summary.providerCount} public connectors!`
          : "Sync completed successfully!";
        setNotification({ message: msg, tone: "success" });
        fetchIngestedJobs();
      } else {
        const errMsg =
          (typeof json?.message === "string" && json.message) ||
          (typeof json?.error === "string" && json.error) ||
          (res.status === 401
            ? "Sign in to sync public job connectors."
            : `Sync failed (HTTP ${res.status}).`);
        setNotification({ message: errMsg, tone: "error" });
      }
    } catch {
      setNotification({ message: "Failed to connect to ingestion service.", tone: "error" });
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePromoteJob = async (job: IngestedJobItem) => {
    if (viewer === null) return;
    setNotification(null);
    if (viewer === "demo" || viewer === "guest") {
      setPromotingId(job.id);
      try {
        const detail = await getText(job);
        const description = detail.description || convertHtmlToCleanMarkdown(detail.descriptionHtml);
        const list = readGuestJobs();
        if (!findGuestTrackedJobId(job, list)) {
          const hasDescription = !isPlaceholderDescription(description);
          list.unshift({
            id: `guest-job-connector-${job.id}`,
            ingestedJobId: job.id,
            company: job.companyName,
            roleTitle: job.title,
            rawDescription: description,
            source: job.source || "connector",
            status: "SAVED",
            createdAt: new Date().toISOString(),
            notes: guestJobNotes(job),
            extractedRequirements: hasDescription
              ? parseJobDescription(description)
              : { requiredSkills: [], preferredSkills: [], domainTerms: [] },
            requirementsStatus: hasDescription ? "ready" : "unparsed",
            variants: [],
            coverLetters: [],
          });
          workspaceStorage.setItem(GUEST_JOBS_KEY, JSON.stringify(list));
        }
        setGuestJobs(list);
        setNotification({
          message: `Saved "${job.title}" at ${job.companyName} to this browser’s tracker.`,
          tone: "success",
        });
      } catch {
        setNotification({
          message: "Could not save this posting in your browser. Check the description and local storage, then try again.",
          tone: "error",
        });
      } finally {
        setPromotingId(null);
      }
      return;
    }

    try {
      setPromotingId(job.id);
      const res = await fetch("/api/connectors/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingestedJobId: job.id }),
      });
      const json = await readJsonSafe(res);
      const { id: promotedId, status: promotedStatus } = extractPromotedJobId(json?.data);

      if (res.ok && json?.success && promotedId) {
        setViewer("account");
        setJobs((prev) =>
          prev.map((item) =>
            item.id === job.id
              ? {
                  ...item,
                  trackedJob: {
                    id: promotedId,
                    status: promotedStatus,
                  },
                }
              : item
          )
        );
        setNotification({
          message: `Promoted "${job.title}" at ${job.companyName} to your Job Tracker!`,
          tone: "success",
        });
      } else if (res.ok && json?.success) {
        setNotification({
          message: "Failed to save job to tracker: missing job ID in response.",
          tone: "error",
        });
      } else {
        const errMsg =
          (typeof json?.message === "string" && json.message) ||
          (typeof json?.error === "string" && json.error) ||
          (res.status === 401
            ? "Sign in to save discovered jobs to your tracker."
            : `Failed to save job to tracker (HTTP ${res.status}).`);
        setNotification({ message: errMsg, tone: "error" });
      }
    } catch {
      setNotification({ message: "Error promoting job to tracker.", tone: "error" });
    } finally {
      setPromotingId(null);
    }
  };

  const postedDate = useMemo(() => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }), []);
  const salaryFmt = useMemo(() => {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
    } catch {
      return null;
    }
  }, []);
  const fmtSal = (n: number, cur?: string | null) => {
    if (salaryFmt && (!cur || cur.toUpperCase() === "USD")) return salaryFmt.format(n);
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", maximumFractionDigits: 0 }).format(n);
    } catch {
      return `$${n.toLocaleString()}`;
    }
  };

  const formatSalary = (j: IngestedJobItem) => {
    if (!j.salaryMin && !j.salaryMax) return null;
    const cur = j.salaryCurrency?.trim() || undefined;
    if (j.salaryMin && j.salaryMax) {
      return `${fmtSal(j.salaryMin, cur)} – ${fmtSal(j.salaryMax, cur)}`;
    }
    if (j.salaryMin) {
      return `From ${fmtSal(j.salaryMin, cur)}`;
    }
    return `Up to ${fmtSal(j.salaryMax!, cur)}`;
  };

  return (
    <AppShell variant="tracker" layout="page">
      <TrackerSubNav />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 py-3 md:gap-6 md:p-6 lg:p-8">
        <header className="relative flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2 md:gap-4 md:pb-5">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <div className="hidden md:block"><DiscoveryCompass loading={isLoading} /></div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-xl font-bold tracking-tight text-rf-cloud md:text-4xl">
                Discovered <em className="title-emphasis">Jobs</em>
              </h2>
              <p className="hidden max-w-2xl text-sm text-text-secondary md:block">
                Explore roles from public job boards and save the ones you want to pursue.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border glass-bar px-3 py-1.5 text-xs font-semibold tabular-nums text-rf-cloud" hidden={loadFailed}>
              {totalJobs} {totalJobs === 1 ? "role" : "roles"}{candidatesCapped ? " in the latest 500 postings" : ""}
            </span>
            {viewer === "demo" ? (
              <span className="text-xs font-medium text-text-secondary">Preloaded public feed</span>
            ) : canSync ? (
              <CommandButton
                variant="secondary"
                size="lg"
                disabled={isSyncing}
                onClick={handleSyncPublicFeeds}
                data-testid="sync-connectors-btn"
              >
                {isSyncing ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <RefreshCw aria-hidden="true" />
                )}
                {isSyncing ? "Syncing Feeds…" : "Sync Public Feeds"}
              </CommandButton>
            ) : null}
          </div>
        </header>

        {notification ? (
          <div
            role={notification.tone === "error" ? "alert" : "status"}
            aria-live={notification.tone === "error" ? "assertive" : "polite"}
            data-testid="discover-notification"
            className={`flex items-center justify-between rounded-lg border p-3 text-xs font-medium ${
              notification.tone === "error"
                ? "border-status-danger/30 bg-status-danger/10 text-status-danger"
                : "border-signal/35 bg-signal/10 text-status-success-soft"
            }`}
          >
            <div className="flex items-center gap-2">
              {notification.tone === "error" ? (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
              )}
              <span>{notification.message}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setNotification(null)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : null}

        {/* Curated Company Quick-Filter Chips */}
        <div
          className="hidden md:flex flex-wrap items-center gap-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="curated-company-chips"
        >
          <span className="shrink-0 whitespace-nowrap text-xs font-mono uppercase tracking-wider text-muted-foreground mr-1">
            Featured Boards:
          </span>
          {CURATED_COMPANIES.map((company) => {
            const isActive =
              company.query === ""
                ? companyFilter === ""
                : companyFilter.toLowerCase() === company.query.toLowerCase();
            return (
              <button
                key={company.label}
                type="button"
                onClick={() => {
                  commit({ company: isActive ? "" : company.query });
                }}
                aria-pressed={isActive}
                data-testid={`curated-chip-${(company.query || "all").toLowerCase()}`}
                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? "border border-primary/50 bg-primary/15 text-primary"
                    : "border border-hairline bg-inset text-text-secondary hover:border-control hover:text-foreground"
                }`}
              >
                <span>{company.label}</span>
              </button>
            );
          })}
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 border-b border-hairline pb-2 md:pb-5">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative w-full lg:min-w-[220px] lg:flex-1">
              <label htmlFor="discover-search-input" className="sr-only">
                Search company, role, or keywords
              </label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                id="discover-search-input"
                name="discoverSearch"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company, title, keywords…"
                className="h-11 w-full rounded-md border border-hairline bg-inset pl-9 pr-3 text-sm text-rf-cloud placeholder:text-muted-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="discover-search-input"
              />
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:flex md:flex-wrap md:items-center">
              {!mobile && (
                <>
                  <label htmlFor="discover-city-select" className="sr-only">
                    Filter by City
                  </label>
                  <select
                    id="discover-city-select"
                    name="discoverCity"
                    value={cityFilter}
                    onChange={(e) => { commit({ city: e.target.value }); }}
                    className={`${FILTER_CONTROL} min-w-0 w-full sm:w-auto cursor-pointer text-rf-meta`}
                    data-testid="discover-city-select"
                  >
                    {CANADIAN_CITIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>

                  {/* Radius Select (Active when City is selected) */}
                  {cityFilter !== "ALL" && (
                    <>
                      <label htmlFor="discover-radius-select" className="sr-only">
                        Distance Radius
                      </label>
                      <select
                        id="discover-radius-select"
                        name="discoverRadius"
                        value={radiusFilter}
                        onChange={(e) => { commit({ radiusKm: e.target.value }); }}
                        className={`${FILTER_CONTROL} min-w-0 w-full sm:w-auto cursor-pointer text-rf-meta`}
                        data-testid="discover-radius-select"
                      >
                        {RADIUS_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {/* Match Score Filter */}
                  <label htmlFor="discover-match-select" className="sr-only">
                    Filter by Match Tier
                  </label>
                  <select
                    id="discover-match-select"
                    name="discoverMatchTier"
                    value={minScoreFilter}
                    onChange={(e) => { commit({ minScore: e.target.value }); }}
                    className={`${FILTER_CONTROL} min-w-0 w-full sm:w-auto cursor-pointer text-rf-meta`}
                    data-testid="discover-match-select"
                  >
                    {MIN_SCORE_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {/* Sort Order Select */}
              <label htmlFor="discover-sort-select" className="sr-only">
                Sort Listings
              </label>
              <select
                id="discover-sort-select"
                name="discoverSort"
                value={
                  evidenceChecked && !hasEvidence && sortOrder === "blended"
                    ? "newest"
                    : sortOrder
                }
                onChange={(e) => { commit({ sort: e.target.value }); }}
                className={`${FILTER_CONTROL} min-w-0 w-full md:w-auto cursor-pointer text-rf-meta`}
                data-testid="discover-sort-select"
              >
                {SORT_OPTIONS.map((s) => {
                  const isDisabledBlended =
                    s.value === "blended" &&
                    evidenceChecked &&
                    !hasEvidence;
                  return (
                    <option key={s.value} value={s.value} disabled={isDisabledBlended}>
                      {isDisabledBlended ? "Blended Match (add evidence)" : s.label}
                    </option>
                  );
                })}
              </select>

              {mobile ? (
                <MobileDiscoverFilters
                  filters={filters ?? defaults}
                  commit={commit}
                  clear={handleClearAllFilters}
                  canClear={hasAnyActiveFilter}
                />
              ) : (
                <>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        data-testid="discover-more-filters-btn"
                        className={`col-span-2 sm:col-span-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          activeSecondaryFilterCount > 0
                            ? "border-primary/50 bg-primary/15 text-primary"
                            : "border-hairline bg-rf-elevated text-rf-cloud hover:border-control hover:text-foreground"
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>More filters</span>
                        {activeSecondaryFilterCount > 0 && (
                          <span
                            data-testid="discover-more-filters-count"
                            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground"
                          >
                            {activeSecondaryFilterCount}
                          </span>
                        )}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      sideOffset={8}
                      className="w-[min(calc(100vw-2rem),22rem)] border-hairline bg-elevated p-4 text-rf-cloud shadow-xl"
                    >
                      <div className="flex flex-col gap-3.5">
                        <div className="flex items-center justify-between border-b border-hairline pb-2.5">
                          <span className="text-xs font-semibold uppercase tracking-wider text-rf-cloud">
                            More filters
                          </span>
                          {activeSecondaryFilterCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                commit({ minSalary: "0", source: "ALL", workplace: "ALL", canadianOnly: false, postedWithin: "all" });
                              }}
                              className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-3">
                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor="discover-salary-select"
                              className="text-xs font-mono uppercase tracking-wider text-rf-meta"
                            >
                              Minimum Salary
                            </label>
                            <select
                              id="discover-salary-select"
                              name="discoverMinSalary"
                              value={minSalaryFilter}
                              onChange={(e) => { commit({ minSalary: e.target.value }); }}
                              className={`${FILTER_CONTROL} w-full cursor-pointer text-rf-meta`}
                              data-testid="discover-salary-select"
                            >
                              {MIN_SALARY_OPTIONS.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor="discover-source-select"
                              className="text-xs font-mono uppercase tracking-wider text-rf-meta"
                            >
                              Source
                            </label>
                            <select
                              id="discover-source-select"
                              name="discoverSource"
                              value={sourceFilter}
                              onChange={(e) => { commit({ source: e.target.value }); }}
                              className={`${FILTER_CONTROL} w-full cursor-pointer text-rf-meta`}
                              data-testid="discover-source-select"
                            >
                              {SOURCES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor="discover-workplace-select"
                              className="text-xs font-mono uppercase tracking-wider text-rf-meta"
                            >
                              Workplace
                            </label>
                            <select
                              id="discover-workplace-select"
                              name="discoverWorkplace"
                              value={workplaceFilter}
                              onChange={(e) => { commit({ workplace: e.target.value }); }}
                              className={`${FILTER_CONTROL} w-full cursor-pointer text-rf-meta`}
                              data-testid="discover-workplace-select"
                            >
                              {WORKPLACE_OPTIONS.map((w) => (
                                <option key={w.value} value={w.value}>
                                  {w.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-mono uppercase tracking-wider text-rf-meta">
                              Posted
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {POSTED_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => { commit({ postedWithin: opt.value }); }}
                                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                    postedWithin === opt.value
                                      ? "border border-primary/50 bg-primary/15 text-primary"
                                      : "border border-hairline bg-rf-elevated text-muted-foreground hover:text-foreground"
                                  }`}
                                  aria-pressed={postedWithin === opt.value}
                                  data-testid={`posted-within-${opt.value}`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => { commit({ canadianOnly: !canadianOnly }); }}
                            className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                              canadianOnly
                                ? "border-primary/50 bg-primary/15 text-primary"
                                : "border-hairline bg-rf-elevated text-text-secondary hover:text-foreground"
                            }`}
                            aria-pressed={canadianOnly}
                            data-testid="discover-canadian-toggle"
                          >
                            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Canada Only</span>
                          </button>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {hasAnyActiveFilter && (
                    <button
                      type="button"
                      data-testid="discover-clear-filters-btn"
                      onClick={handleClearAllFilters}
                      className="col-span-2 sm:col-span-1 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-hairline bg-inset px-3 text-xs font-semibold text-foreground transition-colors hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span>Clear filters</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Listings Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className="flex flex-col justify-between gap-4 border-t border-hairline py-3 md:py-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Skeleton className="h-9 w-9 rounded-lg shrink-0" />
                    <div className="space-y-2 flex-1 min-w-0">
                      <Skeleton className="h-4 w-44 max-w-full" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                  </div>
                  <Skeleton className="h-11 w-11 rounded-full shrink-0" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-5 w-24 rounded-md" />
                  <Skeleton className="h-5 w-28 rounded-md" />
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-hairline pt-3">
                  <div className="flex gap-1.5">
                    <Skeleton className="h-5 w-14 rounded-md" />
                    <Skeleton className="h-5 w-16 rounded-md" />
                  </div>
                  <Skeleton className="h-9 w-28 rounded-md shrink-0" />
                </div>
              </div>
            ))}
          </div>
        ) : loadFailed ? (
          <div className="flex flex-col items-center gap-4 border-t border-hairline py-12 text-center">
            <h3 className="text-2xl font-bold tracking-tight">Couldn’t load the job feed</h3>
            <CommandButton variant="secondary" size="lg" onClick={() => {
              setNotification(null);
              void fetchIngestedJobs();
            }}>
              <RefreshCw aria-hidden="true" />
              Try again
            </CommandButton>
          </div>
        ) : jobs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 border-t border-hairline py-12 text-center">
            <Building2 className="h-10 w-10 text-muted-foreground" />
            <h3 className="text-2xl font-bold tracking-tight">
              {hasAnyActiveFilter ? "No jobs match your filters" : "No discovered jobs yet"}
            </h3>
            {activeFilterLabels.length > 0 && (
              <ul className="flex max-w-lg flex-wrap justify-center gap-1.5" aria-label="Active filters" data-testid="discover-empty-active-filters">
                {activeFilterLabels.map((label) => (
                  <li key={label} className="rounded-full border border-control/70 bg-elevated px-2.5 py-0.5 font-mono text-xs text-text-secondary">
                    {label}
                  </li>
                ))}
              </ul>
            )}
            <p className="max-w-sm text-sm text-muted-foreground">
              {minScoreFilter !== "0" && !hasEvidence
                ? "Match filters need verified account skills. Clear the filter to browse unscored jobs."
                : "Try a wider search radius or adjust your salary and workplace filters."}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {hasAnyActiveFilter && (
                <button
                  type="button"
                  data-testid="discover-empty-clear-filters-btn"
                  onClick={handleClearAllFilters}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear filters
                </button>
              )}
              {canSync && <button
                type="button"
                onClick={handleSyncPublicFeeds}
                disabled={isSyncing}
                className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  hasAnyActiveFilter
                    ? "border border-hairline bg-elevated text-foreground hover:bg-panel"
                    : "bg-primary text-primary-foreground hover:opacity-90"
                }`}
              >
                {isSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Sync Feeds Now
              </button>}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
            {!hasEvidence && (
              <p className="col-span-full pb-3 text-sm text-text-secondary">
                {clientSkills.length
                  ? "Tag mentions count verified tags found in the posting. Personal fit requires verified account skills."
                  : "Add verified skills to your Evidence Bank to compare them with job requirements."}
              </p>
            )}
            {hasEvidence && minScoreFilter !== "0" && (
              <p className="col-span-full pb-3 text-sm text-text-secondary">
                Jobs qualify when either skill fit or blended match reaches {minScoreFilter}%. Unscored jobs are hidden.
              </p>
            )}
            {jobs.map((j) => {
              const comparing = comparisonKeys.has(comparisonKey(j));
              const salaryStr = formatSalary(j);
              const trackedJobId = getTrackedJobId(j);
              const matchScore = hasEvidence && j.fitStatus === "scored" ? displayScore(j.blendedScore) : null;
              const fit = matchScore !== null ? j.compatibility : undefined;
              const meta = jobCardMeta.get(j.id);
              const disambiguator = disambiguatorById.get(j.id);

              return (
                <div
                  key={j.id}
                  className="flex flex-col justify-between gap-4 border-t border-hairline py-3 md:py-6"
                  data-testid={`job-card-${j.id}`}
                >
                  <div className="min-w-0 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-text-secondary">
                        <CompanyAvatar company={j.companyName} />
                        <span className="break-words">{j.companyName}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {disambiguator ? (
                          <span
                            data-testid={`discover-disambiguator-${j.id}`}
                            className="rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary"
                          >
                            {disambiguator}
                          </span>
                        ) : null}
                        <span className="rounded border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-text-secondary uppercase">
                          {j.source}
                        </span>
                      </div>
                    </div>

                    <h3 className="break-words text-xl font-bold leading-snug tracking-tight text-foreground">
                      <button
                        type="button"
                        id={"discover-title-" + j.id}
                        data-testid={`preview-job-title-${j.id}`}
                        onClick={() => void openPreview(j)}
                        className="text-left transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                      >
                        {j.title}
                      </button>
                    </h3>

                    {fit ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <FitPercentageDial compositeScore={matchScore} breakdown={j.scoreBreakdown} size={28} showLabel={false} />
                        <JobCardSignalBadge blended compositeScore={matchScore ?? undefined}
                          fundingBadge={meta?.fundingBadge} h1bBadge={meta?.h1bBadge}
                          companyName={j.companyName} jobId={j.id} />
                        <span>Skill fit {formatFit(fit.overallScore)}</span>
                        <span>Required {fit.totalRequiredCount ? formatFit(fit.requiredScore) : "N/A"}</span>
                        <span>Preferred {fit.totalPreferredCount ? formatFit(fit.preferredScore) : "N/A"}</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                        <span className="font-semibold">{j.fitStatus === "pending" ? "Checking fit…" : "Unscored"}</span>
                        {j.fitStatus === "parse-failed" ? (
                          <button type="button" className="text-primary underline" onClick={() => void fetchIngestedJobs()}>
                            Retry extraction
                          </button>
                        ) : j.fitStatus === "missing-requirements" ? (
                          <>
                            <span>No skills identified</span>
                            <button type="button" className="text-primary underline" onClick={() => void openPreview(j)}>Review posting</button>
                          </>
                        ) : j.fitStatus !== "pending" && (
                          clientSkills.length ? (
                            <span data-testid="discover-skill-match-badge">
                              {meta?.matchedClientSkills.length ?? 0} of {clientSkills.length} tags mentioned
                            </span>
                          ) : (
                            <Link prefetch={false} href="/library" className="text-primary underline">Add evidence</Link>
                          )
                        )}
                      </div>
                    )}
                    {!fit && clientSkills.length > 0 && !!meta?.requiredTags.length && (
                      <TechDiffPillList items={meta.requiredTags} maxDisplay={5} />
                    )}

                    <div className="mt-1 flex flex-col gap-1 font-mono text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                        {j.location || "Remote / Canada"}
                        {j.workplaceType && j.workplaceType !== "UNSPECIFIED" ? (
                          <span className="rounded bg-inset border border-hairline px-1.5 py-0.2 text-xs text-text-secondary lowercase">
                            ({j.workplaceType})
                          </span>
                        ) : null}
                      </span>

                      {salaryStr ? (
                        <span className="flex items-center gap-1.5 text-text-primary font-semibold tabular-nums">
                          <DollarSign className="h-3 w-3 text-primary" aria-hidden="true" />
                          {salaryStr}
                        </span>
                      ) : null}

                      {j.postedAt ? (
                        <span className="flex items-center gap-1.5 text-muted-foreground tabular-nums">
                          <Calendar className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                          {postedDate.format(new Date(j.postedAt))}
                        </span>
                      ) : null}
                    </div>

                    {fit && fit.totalRequiredCount > 0 && (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
                          <span className="rounded bg-primary/10 border border-primary/35 px-2 py-0.5 text-primary">
                            {fit.matchedSkills.length}/{fit.totalRequiredCount} Skills Matched
                          </span>
                          {fit.matchedEvidenceCount > 0 && (
                            <span className="rounded border border-signal/35 bg-signal/10 px-2 py-0.5 text-status-success-soft">
                              {fit.matchedEvidenceCount} Evidence Items
                            </span>
                          )}
                        </div>
                        {/* High-density Tech Diff Pill List */}
                        <TechDiffPillList
                          verifiedSkillNames={fit.matchedSkills}
                          missingSkillNames={fit.missingSkills}
                          maxDisplay={5}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        data-testid={`preview-job-btn-${j.id}`}
                        onClick={() => void openPreview(j)}
                        className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 font-medium text-text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview JD
                      </button>
                      <label className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-text-secondary focus-within:ring-2 focus-within:ring-primary">
                        <input id={`compare-job-${j.id}`} name={`compareJob-${j.id}`} type="checkbox" checked={comparing} disabled={!comparing && comparison.length >= 4}
                          data-testid={`compare-job-${j.id}`}
                          aria-label={`Compare ${j.companyName} ${j.title} ${j.externalId || j.id}`}
                          className="size-4 accent-primary"
                          onChange={() => setComparison(current => toggleComparison(current, j))} />
                        Compare
                      </label>
                      {isSafeHref(j.applyUrl) ? (
                        <a
                          href={j.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 text-text-secondary transition-colors hover:text-foreground"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Apply Link
                        </a>
                      ) : (
                        <span className="font-mono text-muted-foreground">No Link</span>
                      )}
                    </div>

                    {trackedJobId ? (
                      <Link prefetch={false}
                        href={`/tailor?jobId=${encodeURIComponent(trackedJobId)}`}
                        className="flex min-h-11 sm:min-h-0 items-center gap-1.5 rounded-md border border-signal/40 bg-signal/10 px-2.5 py-1 text-xs font-medium text-status-success-soft transition hover:bg-signal/20"
                        data-testid={`in-tracker-btn-${j.id}`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Open in Tailor
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={viewer === null || promotingId === j.id}
                        onClick={() => handlePromoteJob(j)}
                        className="flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground btn-glow active:scale-[0.98] hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
                        data-testid={`promote-btn-${j.id}`}
                      >
                        {promotingId === j.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Save to Tracker
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {!isLoading && !loadFailed && totalJobs > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-hairline py-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => commit({ page: page - 1 })}
              className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-md border border-hairline bg-inset px-3 py-2 sm:py-1.5 text-xs text-rf-cloud transition hover:bg-elevated hover:text-foreground disabled:opacity-40"
              data-testid="discover-page-prev"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="text-center text-xs tabular-nums text-on-surface-variant" data-testid="discover-page-indicator">
              Page {page} of {totalPages} ({totalJobs} {candidatesCapped ? "in this selection" : "total roles"})
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => commit({ page: page + 1 })}
              className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-md border border-hairline bg-inset px-3 py-2 sm:py-1.5 text-xs text-rf-cloud transition hover:bg-elevated hover:text-foreground disabled:opacity-40"
              data-testid="discover-page-next"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <JobComparison jobs={comparison} remove={job => setComparison(current => toggleComparison(current, job))}
          clear={() => setComparison([])} />
      </div>

      <Dialog
        open={Boolean(previewJob)}
        onOpenChange={(open) => {
          if (!open) closePreview();
        }}
      >
        <DiscoverPreviewPane returnTarget={() => previewTarget.current}>
          {previewJob ? (
            <>
              <div className="flex shrink-0 items-center gap-1 pr-9">
                <button type="button" aria-label="Previous job" disabled={previewIndex === 0}
                  className="grid size-11 place-items-center rounded-md hover:bg-elevated focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                  onClick={() => void openPreview(jobs[previewIndex - 1])}>
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
                <span className="text-xs font-medium tabular-nums text-text-secondary" role="status">
                  {previewIndex + 1} of {jobs.length}
                </span>
                <button type="button" aria-label="Next job" disabled={previewIndex === jobs.length - 1}
                  className="grid size-11 place-items-center rounded-md hover:bg-elevated focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                  onClick={() => void openPreview(jobs[previewIndex + 1])}>
                  <ChevronRight className="size-5" aria-hidden />
                </button>
              </div>
              <div key={previewJob.id} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabIndex={0}>
                <DialogHeader className="text-left space-y-1.5 border-b border-hairline pb-4" aria-live="polite">
                  <DialogTitle className="text-xl font-bold text-foreground leading-snug">
                    {previewJob.title}
                  </DialogTitle>
                  <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
                    <span className="font-semibold text-foreground">{previewJob.companyName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{previewJob.location || "Remote / Canada"}</span>
                    {formatSalary(previewJob) ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-xs text-primary">{formatSalary(previewJob)}</span>
                      </>
                    ) : null}
                  </DialogDescription>
                </DialogHeader>

                <div
                  data-testid="discover-job-preview-body"
                  className="py-4 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words"
                >
                  {previewJob.description !== undefined || previewJob.descriptionHtml ? (
                    convertHtmlToCleanMarkdown(previewJob.description || previewJob.descriptionHtml || "") ||
                    "No full description available in public feed."
                  ) : previewErrorId === previewJob.id ? (
                    <div role="alert">
                      Could not load this description.{" "}
                      <button type="button" className="text-primary underline" onClick={() => void openPreview(previewJob)}>Try again</button>
                    </div>
                  ) : <span role="status">Loading job description…</span>}
                </div>

              </div>
              <DialogFooter className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 sm:justify-between">
                {isSafeHref(previewJob.applyUrl) ? (
                  <a
                    href={previewJob.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-outline bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-elevated"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Original Posting
                  </a>
                ) : (
                  <span />
                )}
                {previewTrackedJobId ? (
                  <Link prefetch={false}
                    href={`/tailor?jobId=${encodeURIComponent(previewTrackedJobId)}`}
                    onClick={closePreview}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-signal/40 bg-signal/10 px-3.5 py-1.5 text-xs font-semibold text-status-success-soft hover:bg-signal/20"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Open in Tailor
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={viewer === null || promotingId === previewJob.id}
                    onClick={() => handlePromoteJob(previewJob)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {promotingId === previewJob.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Save to Tracker
                  </button>
                )}
              </DialogFooter>
            </>
          ) : null}
        </DiscoverPreviewPane>
      </Dialog>
    </AppShell>
  );
}
