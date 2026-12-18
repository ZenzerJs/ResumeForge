"use client";

import { CompanyAvatar } from "@/components/tracker/company-avatar";
import { fetchDemoConfig } from "@/components/auth/session-user";
import { fetchEvidenceCached, fetchResumesCached } from "@/lib/client-cache";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  RotateCcw,
  Save,
  X,
  DownloadCloud,
  Check,
  Sparkles,
  FileText,
  Building2,
  MapPin,
  Banknote,
  Clock,
  ChevronDown,
  Code2,
} from "lucide-react";
import { JobStatus } from "@/lib/db/jobs";
import {
  extractLocationFromNotes,
  extractApplyUrlFromNotes,
  extractPostingDateFromNotes,
  extractSalaryFromNotes,
  isPlaceholderDescription,
} from "@/lib/ingestion/helpers";
import {
  buildEvidenceMatchChecklist,
  type EvidenceMatchChecklist,
} from "@/lib/jobs/evidence-match-checklist";
import {
  hasUnverifiedMarker,
  type EvidenceItemWithBullets,
} from "@/lib/matching/matcher";
import type { JobItem } from "@/components/tracker/job-types";
import { isSafeHref } from "@/lib/security/safe-url";
import { JobDescriptionMarkdown } from "@/components/tracker/job-description-markdown";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import dynamic from "next/dynamic";

// Heavy, open-on-demand dialogs: keep them out of the initial tracker bundle.
const ApplySheet = dynamic(() => import("@/components/tracker/apply-sheet").then((m) => m.ApplySheet), {
  ssr: false,
});
const ApplyPrepSheetModal = dynamic(
  () => import("@/components/tracker/apply-prep-sheet-modal").then((m) => m.ApplyPrepSheetModal),
  { ssr: false },
);
import { ShieldCheck, ClipboardList } from "lucide-react";
import { extractResumeFacts } from "@/lib/facts/extract";

function parseCandidateInfoFromTypst(typst: string) {
  if (!typst) return undefined;
  const nameMatch =
    typst.match(/#let\s+name\s*=\s*"([^"]+)"/) ||
    typst.match(/^=\s+([^\n]+)/m) ||
    typst.match(/name:\s*"([^"]+)"/);
  const emailMatch = typst.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = typst.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/);
  const linkedinMatch = typst.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s")\]]+/i);
  const githubMatch = typst.match(/https?:\/\/(?:www\.)?github\.com\/[^\s")\]]+/i);

  return {
    name: nameMatch?.[1]?.trim() || "",
    email: emailMatch?.[0] || "",
    phone: phoneMatch?.[0] || "",
    linkedin: linkedinMatch?.[0] || "",
    github: githubMatch?.[0] || "",
    portfolio: "",
  };
}

const STATUS_LABELS: Record<JobStatus, string> = {
  SAVED: "Saved",
  APPLIED: "Applied",
  INTERVIEWING: "Interviewing",
  OFFER: "Offer",
  REJECTED: "Rejected",
  ARCHIVED: "Archived",
};

const ALL_STATUSES = Object.keys(STATUS_LABELS) as JobStatus[];

// Keeps unsaved per-job note drafts across job switches and mobile sheet close/reopen
// without lifting keystroke state into TrackerFeed.
const draftNotesByJobId = new Map<string, string>();

interface JobDetailPaneProps {
  job: JobItem;
  notesValue?: string;
  isSavingNotes: boolean;
  isUpdatingStatus: boolean;
  isFetchingFullText: boolean;
  isHydrating?: boolean;
  tier2Notice?: string;
  showNotes: boolean;
  isSheet?: boolean;
  evidence?: EvidenceItemWithBullets[];
  masterTypst?: string;
  onClose?: () => void;
  onSheetCloseAutoFocus?: (event: Event) => void;
  onStatusChange: (jobId: string, status: JobStatus) => void;
  onVariantChange?: (jobId: string, variantId: string | null) => void;
  onNotesChange?: (jobId: string, value: string) => void;
  onSaveNotes: (jobId: string, notes?: string) => void;
  onFetchFullText: (jobId: string) => void;
  onJobLoaded?: (job: JobItem) => void;
}

export function JobDetailPane({
  job,
  notesValue,
  isSavingNotes,
  isUpdatingStatus,
  isFetchingFullText,
  isHydrating = false,
  tier2Notice,
  showNotes,
  isSheet = false,
  evidence: evidenceProp,
  masterTypst: masterTypstProp,
  onClose,
  onSheetCloseAutoFocus,
  onStatusChange,
  onVariantChange,
  onNotesChange,
  onSaveNotes,
  onFetchFullText,
  onJobLoaded,
}: JobDetailPaneProps) {
  const [localEvidence, setLocalEvidence] = useState<EvidenceItemWithBullets[]>([]);
  // Older browser drafts may omit arrays required by the evidence matcher.
  // Fill those gaps in memory only, preserving the original verification flags.
  const evidence = useMemo(() => (evidenceProp ?? localEvidence).map(item => ({
    ...item,
    tags: item.tags ?? [],
    bullets: (item.bullets ?? []).map(bullet => ({
      ...bullet,
      technologies: bullet.technologies ?? [],
      roleAffinity: bullet.roleAffinity ?? [],
    })),
  })), [evidenceProp, localEvidence]);
  const [demoMode, setDemoMode] = useState(false);
  const [detailJob, setDetailJob] = useState<JobItem>(() => job);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [applySheetOpen, setApplySheetOpen] = useState(false);
  const [prepSheetOpen, setPrepSheetOpen] = useState(false);
  const [localNotes, setLocalNotes] = useState(
    () => draftNotesByJobId.get(job.id) ?? notesValue ?? job.notes ?? ""
  );

  useEffect(() => {
    const savedNotes = job.notes ?? "";
    const draft = draftNotesByJobId.get(job.id);
    if (draft !== undefined) {
      if (draft === savedNotes) {
        draftNotesByJobId.delete(job.id);
        setLocalNotes(notesValue ?? savedNotes);
      } else {
        setLocalNotes(draft);
      }
      return;
    }
    setLocalNotes(notesValue ?? savedNotes);
  }, [job.id, notesValue, job.notes]);
  const activeJobIdRef = useRef(job.id);
  activeJobIdRef.current = job.id;
  const onJobLoadedRef = useRef(onJobLoaded);
  onJobLoadedRef.current = onJobLoaded;

  // Keep detailJob synchronized with parent list updates for the currently selected job.
  useEffect(() => {
    setDetailJob((prev) => {
      if (prev.id !== job.id) {
        return job;
      }
      return {
        ...prev,
        ...job,
        rawDescription: job.rawDescription ?? prev.rawDescription,
      };
    });
  }, [job]);

  const needsDetailFetch = job.rawDescription === undefined;

  useEffect(() => {
    const requestedJobId = job.id;
    const controller = new AbortController();

    if (!needsDetailFetch) {
      setIsLoadingDetail(false);
      void fetchDemoConfig().then((config) => {
        if (!controller.signal.aborted && activeJobIdRef.current === requestedJobId) {
          setDemoMode(config?.demoMode === true);
        }
      });
      return () => {
        controller.abort();
      };
    }

    setIsLoadingDetail(true);
    (async () => {
      try {
        const config = await fetchDemoConfig();
        if (controller.signal.aborted || activeJobIdRef.current !== requestedJobId) return;
        const localDemo = config?.demoMode === true;
        setDemoMode(localDemo);
        if (localDemo) return;
        const res = await fetch(`/api/jobs/${requestedJobId}`, {
          signal: controller.signal,
        });
        const json = await res.json();
        if (
          !controller.signal.aborted &&
          activeJobIdRef.current === requestedJobId &&
          res.ok &&
          json.success &&
          json.data
        ) {
          const merged: JobItem = { ...job, ...json.data };
          setDetailJob(merged);
          onJobLoadedRef.current?.(merged);
        }
      } catch {
        // Ignore aborted or transient fetch errors; keep list row state.
      } finally {
        if (!controller.signal.aborted && activeJobIdRef.current === requestedJobId) {
          setIsLoadingDetail(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
    // Only re-fetch when selecting a different job or when rawDescription is missing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, needsDetailFetch]);

  const location = extractLocationFromNotes(detailJob.notes, detailJob.rawDescription);
  const applyUrl = extractApplyUrlFromNotes(detailJob.notes);
  const datePosted = extractPostingDateFromNotes(detailJob.notes);
  const salary = extractSalaryFromNotes(detailJob.notes, detailJob.rawDescription);
  const isPlaceholder =
    detailJob.hasFullDescription !== undefined
      ? !detailJob.hasFullDescription
      : detailJob.isPlaceholder ?? isPlaceholderDescription(detailJob.rawDescription);

  const parsedRequirements = useMemo(() => {
    const raw = detailJob.extractedRequirements;
    if (!raw) return null;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as {
          requiredSkills: string[];
          preferredSkills: string[];
          domainTerms: string[];
        };
      } catch {
        return null;
      }
    }
    return raw as {
      requiredSkills: string[];
      preferredSkills: string[];
      domainTerms: string[];
    };
  }, [detailJob.extractedRequirements]);

  const checklist: EvidenceMatchChecklist = useMemo(
    () =>
      buildEvidenceMatchChecklist(
        parsedRequirements ?? { requiredSkills: [], preferredSkills: [], domainTerms: [] },
        evidence
      ),
    [parsedRequirements, evidence]
  );

  const requiredSkills = parsedRequirements?.requiredSkills ?? [];
  const preferredSkills = parsedRequirements?.preferredSkills ?? [];
  const domainTerms = parsedRequirements?.domainTerms ?? [];
  const requiredEvidence = checklist.items.filter((item) => item.category === "required");
  const optionalEvidence = checklist.items.filter((item) => item.category !== "required");
  const requiredMatched = requiredEvidence.filter((item) => item.status === "verified").length;
  const requiredCoveragePercent = requiredEvidence.length
    ? Math.round((requiredMatched / requiredEvidence.length) * 100)
    : 0;
  const totalRequirements =
    requiredSkills.length + preferredSkills.length + domainTerms.length;

  const extractionState: "analyzing" | "unavailable" | "empty" | "ready" = useMemo(() => {
    const activelyHydrating =
      isFetchingFullText ||
      isHydrating ||
      (isLoadingDetail && detailJob.requirementsStatus !== "ready");
    if (activelyHydrating && totalRequirements === 0) {
      return "analyzing";
    }
    if (
      detailJob.requirementsStatus === "unavailable" ||
      (isPlaceholder && Boolean(detailJob.extractFailure) && totalRequirements === 0)
    ) {
      return "unavailable";
    }
    if (totalRequirements > 0) {
      return "ready";
    }
    if (detailJob.requirementsStatus === "ready") {
      return "empty";
    }
    if (isPlaceholder) {
      return demoMode ? "unavailable" : "analyzing";
    }
    return "analyzing";
  }, [
    isFetchingFullText,
    isHydrating,
    isLoadingDetail,
    detailJob.requirementsStatus,
    detailJob.extractFailure,
    totalRequirements,
    isPlaceholder,
    demoMode,
  ]);

  useEffect(() => {
    if (evidenceProp !== undefined) return;
    const controller = new AbortController();
    (async () => {
      try {
        const config = await fetchDemoConfig();
        if (controller.signal.aborted) return;
        const localDemo = config?.demoMode === true;
        setDemoMode(localDemo);
        if (localDemo) {
          const raw = localStorage.getItem("resumeforge_guest_evidence");
          const parsed = raw ? JSON.parse(raw) : [];
          if (!controller.signal.aborted && Array.isArray(parsed)) {
            setLocalEvidence(parsed as EvidenceItemWithBullets[]);
          }
          return;
        }
        const json = await fetchEvidenceCached<{
          success?: boolean;
          guest?: boolean;
          data?: EvidenceItemWithBullets[];
        }>();
        if (!controller.signal.aborted && json?.success) {
          if (json.guest) {
            const raw = localStorage.getItem("resumeforge_guest_evidence");
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) {
              setLocalEvidence(parsed as EvidenceItemWithBullets[]);
            }
          } else if (Array.isArray(json.data)) {
            setLocalEvidence(json.data);
          }
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      controller.abort();
    };
  }, [evidenceProp]);

  const [localMasterTypst, setLocalMasterTypst] = useState<string>("");
  const masterTypst = masterTypstProp !== undefined ? masterTypstProp : localMasterTypst;

  useEffect(() => {
    if (masterTypstProp !== undefined) return;
    let cancelled = false;
    (async () => {
      try {
        const config = await fetchDemoConfig();
        if (cancelled) return;
        if (config?.demoMode === true) {
          const localSource = localStorage.getItem("resumeforge_typst_source");
          if (localSource) setLocalMasterTypst(localSource);
          return;
        }
        const json = await fetchResumesCached<{
          success?: boolean;
          data?: Array<{ isMaster?: boolean; typstSource?: string }>;
        }>();
        if (!cancelled && json?.success && Array.isArray(json.data) && json.data.length > 0) {
          const master = json.data.find((r) => r.isMaster) || json.data[0];
          if (master?.typstSource) {
            setLocalMasterTypst(master.typstSource);
            return;
          }
        }
      } catch {}
      if (typeof window !== "undefined") {
        const localSource = localStorage.getItem("resumeforge_typst_source");
        if (!cancelled && localSource) {
          setLocalMasterTypst(localSource);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [masterTypstProp]);

  const masterFacts = useMemo(() => {
    if (!masterTypst) return null;
    try {
      return extractResumeFacts(masterTypst, evidence);
    } catch {
      return null;
    }
  }, [masterTypst, evidence]);

  const candidateInfo = useMemo(() => parseCandidateInfoFromTypst(masterTypst), [masterTypst]);

  const [oaProblems, setOaProblems] = useState<Array<{ id: string; title: string; category?: string; sourceUrl?: string; difficulty?: string }>>([]);
  const [oaMatched, setOaMatched] = useState(false);

  useEffect(() => {
    const requestedJobId = detailJob.id;
    const controller = new AbortController();
    if (!requestedJobId) return;
    setOaProblems([]);
    setOaMatched(false);
    (async () => {
      try {
        const config = await fetchDemoConfig();
        if (controller.signal.aborted || config?.demoMode === true) return;
        const res = await fetch(`/api/jobs/${requestedJobId}/interview-prep`, {
          signal: controller.signal,
        });
        const json = await res.json();
        if (
          !controller.signal.aborted &&
          activeJobIdRef.current === requestedJobId &&
          res.ok &&
          json.success
        ) {
          setOaProblems(json.problems || []);
          setOaMatched(Boolean(json.matched));
        }
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      controller.abort();
    };
  }, [detailJob.id, detailJob.company]);

  const verifiedHighlights = useMemo(
    () =>
      evidence
        .filter(
          (e) =>
            e.status === "verified" &&
            !hasUnverifiedMarker(e.title) &&
            !hasUnverifiedMarker(e.verifiedSummary) &&
            !e.tags.some((t) => hasUnverifiedMarker(t)),
        )
        .flatMap((e) =>
          e.bullets
            .filter((b) => b.verified && !hasUnverifiedMarker(b.text))
            .map((b) => b.text),
        )
        .slice(0, 5),
    [evidence],
  );

  const hasVariant = (detailJob.variants?.length ?? 0) > 0;
  const hasCoverLetter = (detailJob.coverLetters?.length ?? 0) > 0;
  const coverTestId = hasCoverLetter ? "open-cover-letter-btn" : "generate-cover-letter-btn";

  const content = (
    <div className={isSheet ? "p-4 sm:p-margin-desktop" : "relative z-10 min-h-0 flex-1 overflow-y-auto p-4 sm:p-margin-desktop"}>
      <div className="max-w-4xl mx-auto space-y-6 relative z-10">
        {/* Mobile close button */}
        {isSheet && (
          <div className="mb-2 flex justify-end">
            <SheetClose asChild>
              <button
                type="button"
                aria-label="Close detail sheet"
                data-testid="job-detail-close-btn"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] border border-hairline bg-elevated p-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <X className="h-5 w-5" />
              </button>
            </SheetClose>
          </div>
        )}

          {/* Detail Header Card */}
          <div className="border-b border-hairline pb-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
              <CompanyAvatar company={job.company} className="h-14 w-14 sm:h-16 sm:w-16 text-2xl sm:text-3xl shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="font-page-title-mobile text-xl sm:text-2xl md:text-3xl text-on-surface mb-2 tracking-tighter font-bold break-words">
                  {job.roleTitle || "Untitled Role"}
                </h2>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-body-dense text-on-surface-variant mb-4">
                  <span className="flex items-center gap-1">
                    <Building2 className="h-4 w-4 shrink-0" aria-hidden />
                    {job.company || "Unknown Company"}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                    {location || "Location unlisted"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Banknote className="h-4 w-4 shrink-0" aria-hidden />
                    {salary || "No salary listed"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden />
                    {datePosted ? `Posted ${datePosted}` : "Recently posted"}
                  </span>
                </div>

                {/* Primary Actions */}
                <div className="flex flex-wrap gap-2.5 sm:gap-3 items-center">
                  <button
                    type="button"
                    onClick={() => setApplySheetOpen(true)}
                    data-testid="one-click-apply-btn"
                    className="min-h-11 sm:min-h-0 px-4 py-2 rounded-[6px] bg-surface-variant hover:bg-surface-variant/80 text-on-surface border border-outline-variant font-section-label text-xs font-semibold transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    1-Click Apply
                  </button>

                  <button
                    type="button"
                    onClick={() => setPrepSheetOpen(true)}
                    data-testid="open-prep-sheet-btn"
                    className="min-h-11 sm:min-h-0 px-3.5 py-2 rounded-[6px] bg-surface-variant hover:bg-surface-variant/80 text-on-surface border border-outline-variant font-section-label text-xs font-semibold transition-colors flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-primary" />
                    Prep Sheet
                  </button>

                  <Link
                    href={`/tailor?jobId=${job.id}`}
                    onClick={() => sessionStorage.setItem("resumeforge_active_job_id", job.id)}
                    className="min-h-11 sm:min-h-0 px-5 py-2 rounded-[6px] bg-primary text-primary-foreground font-section-label text-xs font-semibold hover:bg-primary/90 transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Sparkles className="w-4 h-4" />
                    Tailor Resume
                  </Link>

                  <Link
                    href={`/tailor?jobId=${job.id}&tab=cover-letter`}
                    data-testid={`${coverTestId}-${job.id}`}
                    onClick={() => sessionStorage.setItem("resumeforge_active_job_id", job.id)}
                    className="min-h-11 sm:min-h-0 px-4 py-2 rounded-[6px] bg-transparent border border-outline text-on-surface font-section-label text-xs hover:border-primary hover:text-primary transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <FileText className="w-4 h-4" />
                    {hasCoverLetter ? "Open Cover Letter" : "Generate Cover Letter"}
                  </Link>

                  {isSafeHref(applyUrl) ? (
                    <a
                      href={applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-11 sm:min-h-0 px-4 py-2 rounded-[6px] bg-surface-variant border border-transparent text-on-surface font-section-label text-xs hover:border-outline transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      Open Posting <ExternalLink className="w-4 h-4" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="min-h-11 sm:min-h-0 px-4 py-2 rounded-[6px] bg-surface-variant/50 border border-transparent text-muted-foreground font-section-label text-xs cursor-not-allowed"
                    >
                      Open Posting
                    </button>
                  )}

                  <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-col sm:items-end">
                    {isUpdatingStatus ? (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <select
                        id={`job-detail-status-${job.id}`}
                        name="jobStatus"
                        value={job.status}
                        onChange={(e) => onStatusChange(job.id, e.target.value as JobStatus)}
                        className="min-h-11 sm:min-h-0 max-w-full bg-input border border-outline-variant rounded-[6px] px-3 py-1.5 text-xs font-mono-data text-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors cursor-pointer"
                        aria-label="Job status"
                      >
                        {ALL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    )}
                    {onVariantChange && (job.variants?.length ?? 0) > 0 && job.status !== "SAVED" && (
                      <select
                        id={`job-detail-variant-${job.id}`}
                        name="sentVariantId"
                        value={job.appliedVariantId ?? ""}
                        onChange={(e) => onVariantChange(job.id, e.target.value || null)}
                        className="min-h-11 sm:min-h-0 max-w-full block bg-input border border-outline-variant rounded-[6px] px-3 py-1.5 text-xs font-mono-data text-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        aria-label="Sent variant"
                        data-testid="sent-variant-select"
                      >
                        <option value="">No variant recorded</option>
                        {job.variants?.map((variant) => (
                          <option key={variant.id} value={variant.id}>
                            {variant.variantTitle}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2 Sub-Columns */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Left Sub-column: Match & Notes */}
            <div className="xl:col-span-1 space-y-6">
              {/* Match Score Module */}
              <div className="border-b border-hairline pb-5" data-testid="evidence-match-card">
                <details className="group" open>
                  <summary className="flex justify-between items-center cursor-pointer mb-4 border-b border-border pb-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                    <h3 className="font-section-label text-xs text-on-surface-variant uppercase tracking-widest">
                      EVIDENCE MATCH &amp; GAPS
                    </h3>
                    <ChevronDown
                      className="h-5 w-5 text-on-surface-variant transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  {extractionState === "analyzing" ? (
                    <div className="flex items-center gap-2.5 text-sm text-on-surface-variant" data-testid="evidence-match-analyzing">
                      <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" aria-hidden />
                      <span>Analyzing requirements…</span>
                    </div>
                  ) : extractionState === "unavailable" ? (
                    <div className="space-y-3" data-testid="evidence-match-unavailable">
                      <p className="text-sm text-on-surface-variant">
                        Requirements unavailable — extract or paste the job description to compare against your Evidence Bank.
                      </p>
                      <button
                        type="button"
                        disabled={isFetchingFullText}
                        onClick={() => onFetchFullText(detailJob.id)}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-mono-data text-primary hover:bg-primary/20 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        Retry
                      </button>
                    </div>
                  ) : extractionState === "empty" ? (
                    <p className="text-sm text-on-surface-variant" data-testid="evidence-match-empty">
                      No explicit skills identified in this posting to match against your Evidence Bank.
                    </p>
                  ) : (
                    <>
                      {requiredEvidence.length > 0 ? (
                      <div className="flex items-center gap-3 mb-4" data-testid="tracker-required-evidence-coverage">
                        <div
                          role="meter"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={requiredCoveragePercent}
                          aria-label={`Required-skill coverage: ${requiredCoveragePercent}% (${requiredMatched} of ${requiredEvidence.length} required skills)`}
                          className="w-10 h-10 rounded-full border-2 border-status-success/40 flex items-center justify-center font-bold text-xs tabular-nums text-status-success bg-status-success/10 shrink-0"
                        >
                          {requiredCoveragePercent}%
                        </div>
                        <div className="text-sm font-body-dense text-on-surface-variant">
                          <span className="text-on-surface font-bold">
                            Required-skill coverage:{" "}
                            <span className="tabular-nums">{requiredMatched}/{requiredEvidence.length}</span>
                          </span>{" "}
                          (
                          {requiredCoveragePercent >= 70
                            ? "High match"
                            : requiredCoveragePercent >= 40
                            ? "Partial match"
                            : "Low match"}
                          ) backed by verified evidence.
                        </div>
                      </div>
                      ) : (
                        <p className="mb-4 text-sm text-on-surface-variant">No required skills listed. See other matches below.</p>
                      )}
                      {checklist.needsVerification > 0 && (
                        <p className="mb-3 rounded-[6px] border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-sm text-primary" data-testid="needs-verification-summary">
                          <span className="tabular-nums font-semibold">{checklist.needsVerification}</span>{" "}
                          {checklist.needsVerification === 1 ? "requirement matches" : "requirements match"} only draft or unverified bullets (Needs verification).
                        </p>
                      )}
                      {requiredEvidence.length > 0 && (
                        <div className="space-y-2" data-testid="tracker-required-skills-group">
                          <div className="font-mono text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                            Required skills ({requiredMatched}/{requiredEvidence.length})
                          </div>
                          <ul className="space-y-2 font-mono-data text-xs">
                            {requiredEvidence.map((item) => (
                              <li key={`req-${item.label}`} className="flex items-center gap-2 text-on-surface-variant">
                                {item.status === "verified" ? (
                                  <>
                                    <Check className="h-4 w-4 shrink-0 text-status-success" aria-hidden />
                                    <span className="sr-only">Verified: </span>
                                  </>
                                ) : item.status === "needs_verification" ? (
                                  <AlertCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                ) : (
                                  <>
                                    <X className="h-4 w-4 shrink-0 text-error" aria-hidden />
                                    <span className="sr-only">Missing required skill: </span>
                                  </>
                                )}
                                <span className="min-w-0 truncate">{item.label}</span>
                                {item.status === "needs_verification" && (
                                  <span className="ml-auto shrink-0 rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                                    Needs verification
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {optionalEvidence.length > 0 && (
                        <div
                          className={requiredEvidence.length > 0 ? "mt-4 pt-3 border-t border-hairline space-y-2" : "space-y-2"}
                          data-testid="tracker-optional-skills-group"
                        >
                          <div className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Preferred &amp; domain skills ({optionalEvidence.filter((i) => i.status === "verified").length}/{optionalEvidence.length})
                          </div>
                          <ul className="space-y-2 font-mono-data text-xs">
                            {optionalEvidence.map((item) => (
                              <li key={`opt-${item.label}`} className="flex items-center gap-2 text-on-surface-variant">
                                {item.status === "verified" ? (
                                  <>
                                    <Check className="h-4 w-4 shrink-0 text-status-success" aria-hidden />
                                    <span className="sr-only">Verified: </span>
                                  </>
                                ) : item.status === "needs_verification" ? (
                                  <AlertCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                ) : (
                                  <>
                                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground" aria-hidden>
                                      –
                                    </span>
                                    <span className="sr-only">Nice to have, not in Evidence Bank: </span>
                                  </>
                                )}
                                <span className="min-w-0 truncate">{item.label}</span>
                                {item.status === "needs_verification" ? (
                                  <span className="ml-auto shrink-0 rounded border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                                    Needs verification
                                  </span>
                                ) : item.status === "missing" ? (
                                  <span className="ml-auto shrink-0 rounded border border-hairline bg-inset px-1.5 py-0.5 text-xs font-mono text-muted-foreground">
                                    Nice to have
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </details>
              </div>

              {/* Technical Interview & OA Practice Problems Module */}
              <div className="border-b border-hairline pb-5">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-3 border-b border-border pb-2">
                  <h3 className="font-section-label text-xs text-on-surface-variant uppercase tracking-widest flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-primary" />
                    TECHNICAL INTERVIEW PREP
                  </h3>
                  {oaProblems.length > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded font-mono font-semibold tabular-nums bg-primary/10 text-primary border border-primary/30">
                      {oaProblems.length} Problems
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    {oaMatched && oaProblems.length > 0
                      ? `Real technical interview & online assessment problems pulled from repository for ${detailJob.company}.`
                      : `Practice problems and technical mock interview simulator tailored to this role.`}
                  </p>

                  {oaProblems.length > 0 && (
                    <div className="space-y-2">
                      {oaProblems.slice(0, 3).map((prob, idx) => (
                        <div
                          key={prob.id || idx}
                          className="flex items-center justify-between gap-2 p-2 rounded-[6px] bg-surface-variant/40 border border-outline-variant text-xs"
                        >
                          <span className="font-semibold text-on-surface truncate flex-1">{prob.title}</span>
                          {prob.sourceUrl && isSafeHref(prob.sourceUrl) && (
                            <a
                              href={prob.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline shrink-0 p-1 flex items-center gap-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                              title="Practice problem"
                            >
                              <span>Practice</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 mt-2">
                    <Link
                      href={`/practice?jobId=${encodeURIComponent(detailJob.id)}&company=${encodeURIComponent(detailJob.company || "")}&role=${encodeURIComponent(detailJob.roleTitle || "")}`}
                      data-testid="job-detail-practice-link"
                      className="flex-1 py-2 px-3 rounded-[6px] bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Practice in Interactive Workspace</span>
                    </Link>
                  </div>
                </div>
              </div>

              {/* Notes Module */}
              {showNotes && (
                <div className="border-b border-hairline pb-5 flex flex-col">
                  <h3 className="font-section-label text-xs text-on-surface-variant mb-3 border-b border-border pb-2 uppercase tracking-widest">
                    NOTES
                  </h3>
                  <label htmlFor={`notes-${job.id}`} className="sr-only">
                    Job notes
                  </label>
                  <textarea
                    id={`notes-${job.id}`}
                    name="jobNotes"
                    data-testid={`notes-textarea-${job.id}`}
                    value={localNotes}
                    onChange={(e) => {
                      const next = e.target.value;
                      setLocalNotes(next);
                      if (next === (job.notes ?? "")) {
                        draftNotesByJobId.delete(job.id);
                      } else {
                        draftNotesByJobId.set(job.id, next);
                      }
                      onNotesChange?.(job.id, next);
                    }}
                    className="w-full bg-input border border-outline-variant rounded-[6px] p-3 text-sm font-mono-data text-on-surface outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors resize-y min-h-[120px] mb-3"
                    placeholder="Add custom notes here…"
                  />
                  <button
                    type="button"
                    data-testid={`notes-save-btn-${job.id}`}
                    disabled={isSavingNotes}
                    onClick={() => onSaveNotes(job.id, localNotes)}
                    className="px-3 py-1.5 rounded-[6px] bg-surface-variant border border-outline text-on-surface text-xs font-mono-data self-start hover:border-primary hover:text-primary transition-colors flex items-center gap-1 disabled:opacity-50 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {isSavingNotes ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Save Notes
                  </button>
                </div>
              )}
            </div>

            {/* Right Sub-column: Skills & Requirements + Job Details */}
            <div className="xl:col-span-2 space-y-6 flex flex-col">
              {/* Stable Skills & Requirements Module */}
              <div className="border-b border-hairline pb-5" data-testid="skills-and-requirements-card">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-3 border-b border-border pb-2">
                  <h3 className="font-section-label text-xs text-on-surface-variant uppercase tracking-widest">
                    Skills &amp; requirements
                  </h3>
                  {extractionState === "unavailable" && (
                    <button
                      type="button"
                      data-testid="retry-requirements-btn"
                      disabled={isFetchingFullText}
                      onClick={() => onFetchFullText(detailJob.id)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-mono-data text-primary hover:bg-primary/20 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      {isFetchingFullText ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                      ) : (
                        <RotateCcw className="h-3 w-3" aria-hidden />
                      )}
                      Retry
                    </button>
                  )}
                </div>

                {extractionState === "analyzing" ? (
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant" data-testid="requirements-status-analyzing">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" aria-hidden />
                    <span>Analyzing requirements…</span>
                  </div>
                ) : extractionState === "unavailable" ? (
                  <p className="text-sm text-on-surface-variant" data-testid="requirements-status-unavailable">
                    Requirements unavailable. Retry fetching the posting or paste the description in Tailor.
                  </p>
                ) : extractionState === "empty" ? (
                  <p className="text-sm text-on-surface-variant" data-testid="requirements-status-empty">
                    No explicit skills identified
                  </p>
                ) : (
                  <div className="space-y-3" data-testid="requirements-groups">
                    {requiredSkills.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                          Required
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {requiredSkills.map((skill) => (
                            <span
                              key={`req-${skill}`}
                              className="rounded-[6px] border border-status-success/35 bg-status-success/10 px-2 py-0.5 text-xs font-mono-data text-status-success-soft"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {preferredSkills.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                          Preferred
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {preferredSkills.map((skill) => (
                            <span
                              key={`pref-${skill}`}
                              className="rounded-[6px] border border-primary/35 bg-primary/10 px-2 py-0.5 text-xs font-mono-data text-primary"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {domainTerms.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                          Domain terms
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {domainTerms.map((term) => (
                            <span
                              key={`dom-${term}`}
                              className="rounded-[6px] border border-outline-variant bg-surface-variant/60 px-2 py-0.5 text-xs font-mono-data text-on-surface-variant"
                            >
                              {term}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pb-6 flex-1 flex flex-col">
                <div className="flex justify-between items-center mb-4 border-b border-border pb-2">
                  <h3 className="font-section-label text-xs text-on-surface-variant uppercase tracking-widest">
                    JOB DETAILS
                  </h3>
                  {isPlaceholder && (
                    <button
                      type="button"
                      data-testid={`fetch-fulltext-btn-${job.id}`}
                      disabled={isFetchingFullText}
                      onClick={() => onFetchFullText(job.id)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-mono-data text-primary hover:bg-primary/20 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      {isFetchingFullText ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <DownloadCloud className="h-3 w-3" />
                      )}
                      Pull Full Description
                    </button>
                  )}
                </div>

                {tier2Notice && (
                  <p className="mb-2 text-sm italic text-primary/90">{tier2Notice}</p>
                )}

                <div className="pr-2">
                  {isPlaceholder ? (
                    <div
                      data-testid="job-description-placeholder"
                      className="rounded-lg border border-dashed border-outline-variant bg-background/60 p-5 text-sm text-on-surface-variant"
                    >
                      <p className="font-semibold text-on-surface">Full description not saved yet</p>
                      <p className="mt-1 leading-relaxed">
                        ResumeForge fetches descriptions in the background and saves them once found. This
                        posting could not be read automatically. Try{" "}
                        <span className="text-on-surface">Pull Full Description</span> above, or open Tailor
                        and paste the text once.
                      </p>
                    </div>
                  ) : (
                    <JobDescriptionMarkdown markdown={detailJob.rawDescription ?? ""} hideLeadingHeader />
                  )}
                </div>
              </div>
            </div>
          </div>
      </div>
    </div>
  );

  const applySheetJob = {
    ...detailJob,
    company: detailJob.company || "Company",
    roleTitle: detailJob.roleTitle || "Role",
    jobUrl: applyUrl,
    location,
    salarySnippet: salary,
    rawDescription: detailJob.rawDescription,
    requirements: parsedRequirements,
  };

  if (isSheet) {
    return (
      <>
        <Sheet
          open
          onOpenChange={(open) => {
            if (!open && !prepSheetOpen && !applySheetOpen) onClose?.();
          }}
        >
          <SheetContent
            side="right"
            hideCloseButton
            data-testid="job-detail-sheet"
            className="w-full max-w-full sm:max-w-full overflow-y-auto overscroll-contain border-l-0 bg-canvas p-0 text-foreground"
            onEscapeKeyDown={(event) => {
              if (prepSheetOpen || applySheetOpen) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (prepSheetOpen || applySheetOpen) event.preventDefault();
            }}
            onInteractOutside={(event) => {
              if (prepSheetOpen || applySheetOpen) event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              onSheetCloseAutoFocus?.(event);
            }}
          >
            <SheetTitle className="sr-only">
              {job.roleTitle} at {job.company}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Job application details, resume match status, and notes.
            </SheetDescription>
            {content}
          </SheetContent>
        </Sheet>
        {applySheetOpen && (
          <ApplySheet
            open={applySheetOpen}
            onOpenChange={setApplySheetOpen}
            job={applySheetJob}
            masterTypst={masterTypst}
            masterFacts={masterFacts}
            onVariantChange={onVariantChange}
          />
        )}
        {prepSheetOpen && (
          <ApplyPrepSheetModal
            isOpen={prepSheetOpen}
            onClose={() => setPrepSheetOpen(false)}
            job={{
              id: detailJob.id,
              company: detailJob.company || "Company",
              title: detailJob.roleTitle || "Position",
              applyUrl: applyUrl,
              location: location,
              notes: detailJob.notes,
              rawDescription: detailJob.rawDescription,
              requirements: parsedRequirements,
            }}
            coverLetter={null}
            matchedHighlights={verifiedHighlights}
            evidenceItems={evidence}
            candidateInfo={candidateInfo}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-inset border-0 relative" data-testid="job-detail-pane">
        {content}
      </div>
      {applySheetOpen && (
        <ApplySheet
          open={applySheetOpen}
          onOpenChange={setApplySheetOpen}
          job={applySheetJob}
          masterTypst={masterTypst}
          masterFacts={masterFacts}
          onVariantChange={onVariantChange}
        />
      )}
      {prepSheetOpen && (
        <ApplyPrepSheetModal
          isOpen={prepSheetOpen}
          onClose={() => setPrepSheetOpen(false)}
          job={{
            id: detailJob.id,
            company: detailJob.company || "Company",
            title: detailJob.roleTitle || "Position",
            applyUrl: applyUrl,
            location: location,
            notes: detailJob.notes,
            rawDescription: detailJob.rawDescription,
            requirements: parsedRequirements,
          }}
          coverLetter={null}
          matchedHighlights={verifiedHighlights}
          evidenceItems={evidence}
          candidateInfo={candidateInfo}
        />
      )}
    </>
  );
}
