"use client";

import { fetchWithUsage } from "@/lib/ai/usage";

import { workspaceStorage, workspaceInvalidated } from "@/lib/workspace-storage";
import { ApplicationSchedule } from "./application-schedule";
import { RecentItems } from "./recent-items";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  Pause,
  Play,
  ArrowRight,
  ArrowUpRight,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { TopNav } from "@/components/navigation/top-nav";
import { CopperCurrent } from "@/components/landing/copper-current";
import { LandingAtmosphere } from "@/components/landing/landing-atmosphere";
import { AmbientColorBlobs } from "@/components/design-system/workspace-atmosphere";
import { ProductProofCard } from "@/components/landing/product-proof-card";
import { LandingFooter } from "@/components/landing/landing-footer";
import { resolveClientProviderConfig } from "@/lib/byok-vault";
import type { DashboardStats } from "@/lib/db/stats";
import { fetchSessionPayload, fetchSessionUser, type SessionUser } from "@/components/auth/session-user";
import {
  buildTailorHref,
  buildTailorNewJobHref,
  buildTailorSampleHref,
  isValidContextId,
  resolveGlobalTailorContext,
  type ApplicationAccountScope,
  type StorageLike,
} from "@/lib/tailor/application-context";

const AtsSandboxSection = dynamic(
  () => import("./ats-sandbox-section").then(m => m.AtsSandboxSection),
  { loading: () => <p role="status" className="min-h-96 py-8">Loading match score…</p> },
);
const CompetitiveMatrixSection = dynamic(
  () => import("./competitive-matrix-section").then(m => m.CompetitiveMatrixSection),
  { loading: () => <p role="status" className="min-h-64 py-8">Loading comparison…</p> },
);

export interface GuestEvidenceSummary {
  personalVerifiedCount: number;
  personalDraftCount: number;
  hasSampleVerified: boolean;
}

export interface GuestJobsSummary {
  personalCount: number;
  hasSampleJob: boolean;
}

export interface OnboardingChecklistInput {
  stats: DashboardStats;
  hasLocalResume: boolean;
  guestEvidence: GuestEvidenceSummary;
  guestJobs: GuestJobsSummary;
  hasAiKey: boolean;
  aiKeyless: boolean;
}

export interface OnboardingChecklistState {
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  step4Done: boolean;
  completedCount: number;
  progressPct: number;
}

const DEMO_SAMPLE_ID_PREFIX = "demo-sample-";

const WORKSPACE_LINKS = [
  { href: "/editor", label: "Edit your resume", description: "Update your master resume, preview the page, and export a PDF." },
  { href: "/library", label: "Save work you can verify", description: "Keep a record of what you built, used, and achieved." },
  { href: "/tailor", label: "Tailor for a role", description: "See where your experience fits and review each suggested edit." },
  { href: "/tracker", label: "Track applications", description: "Keep saved roles, interviews, and application status in one place." },
  { href: "/settings", label: "Set up an AI provider", description: "Choose a provider and test your connection." },
  { href: "/practice", label: "Practice for interviews", description: "Work through coding and behavioral questions." },
];

const EMPTY_GUEST_EVIDENCE: GuestEvidenceSummary = {
  personalVerifiedCount: 0,
  personalDraftCount: 0,
  hasSampleVerified: false,
};

const EMPTY_GUEST_JOBS: GuestJobsSummary = {
  personalCount: 0,
  hasSampleJob: false,
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

export function hasLocalPersonalResume(raw: string | null): boolean {
  return Boolean(
    raw &&
      raw.trim().length > 30 &&
      !raw.includes("// Starter Typst Resume") &&
      !raw.includes("// Synthetic sample.")
  );
}

/**
 * Parses `resumeforge_guest_evidence` strictly, counting only records whose
 * status is `"verified"` and distinguishing `demo-sample-` fixtures from personal entries.
 */
export function parseGuestEvidenceSummary(raw: string | null): GuestEvidenceSummary {
  if (!raw) return { ...EMPTY_GUEST_EVIDENCE };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...EMPTY_GUEST_EVIDENCE };
  }
  if (!Array.isArray(parsed)) return { ...EMPTY_GUEST_EVIDENCE };

  let personalVerifiedCount = 0;
  let personalDraftCount = 0;
  let hasSampleVerified = false;

  for (const item of parsed) {
    if (!isPlainRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (
      item.title !== undefined &&
      item.title !== null &&
      !isNonEmptyString(item.title)
    ) {
      continue;
    }
    if (!isOptionalString(item.status)) continue;

    const isSample = item.id.trim().startsWith(DEMO_SAMPLE_ID_PREFIX);
    if (item.status === "verified") {
      if (isSample) {
        hasSampleVerified = true;
      } else {
        personalVerifiedCount += 1;
      }
    } else if (!isSample && item.status === "draft") {
      personalDraftCount += 1;
    }
  }

  return { personalVerifiedCount, personalDraftCount, hasSampleVerified };
}

/**
 * Parses `resumeforge_guest_jobs` strictly, requiring record identity and
 * non-empty job content while separating `demo-sample-` fixtures from personal jobs.
 */
export function parseGuestJobsSummary(raw: string | null): GuestJobsSummary {
  if (!raw) return { ...EMPTY_GUEST_JOBS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...EMPTY_GUEST_JOBS };
  }
  if (!Array.isArray(parsed)) return { ...EMPTY_GUEST_JOBS };

  let personalCount = 0;
  let hasSampleJob = false;

  for (const item of parsed) {
    if (!isPlainRecord(item)) continue;
    if (!isNonEmptyString(item.id)) continue;
    if (
      !isOptionalString(item.rawDescription) ||
      !isOptionalString(item.company) ||
      !isOptionalString(item.roleTitle)
    ) {
      continue;
    }

    const hasContent =
      isNonEmptyString(item.rawDescription) ||
      isNonEmptyString(item.roleTitle) ||
      isNonEmptyString(item.company);
    if (!hasContent) continue;

    if (item.id.trim().startsWith(DEMO_SAMPLE_ID_PREFIX)) {
      hasSampleJob = true;
    } else {
      personalCount += 1;
    }
  }

  return { personalCount, hasSampleJob };
}

export interface SavedRoleEntry {
  href: string;
  roleLabel: string;
}

function findLatestGuestPersonalJob(raw: string | null, preferredId?: string): { id: string; label: string } | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  let fallback = null;
  for (const item of parsed) {
    if (!isPlainRecord(item)) continue;
    if (!isValidContextId(typeof item.id === "string" ? item.id.trim() : null)) continue;
    const id = (item.id as string).trim();
    if (id.startsWith(DEMO_SAMPLE_ID_PREFIX) || item.status === "ARCHIVED") continue;
    const role = isNonEmptyString(item.roleTitle) ? item.roleTitle.trim() : null;
    const company = isNonEmptyString(item.company) ? item.company.trim() : null;
    const label = role && company ? `${role} (${company})` : role ?? company;
    if (label) {
      if (!preferredId || preferredId === id) return { id, label };
      fallback ??= { id, label };
    }
  }
  return fallback;
}

export function resolveHomeSavedRole(
  scope: ApplicationAccountScope,
  guestJobsRaw: string | null,
  storage?: StorageLike | null
): SavedRoleEntry | null {
  if (scope.scopeResolved === false) return null;

  const { href, activeContext } = resolveGlobalTailorContext(scope, storage);
  if (activeContext && scope.userId) {
    const activeRole = activeContext.roleTitle?.trim();
    const activeCompany = activeContext.company?.trim();
    const label = activeRole ?? activeCompany ?? "saved role";
    return { href, roleLabel: label };
  }

  if (!scope.userId) {
    const guestJob = findLatestGuestPersonalJob(guestJobsRaw, activeContext?.jobId);
    if (guestJob) {
      return {
        href: guestJob.id === activeContext?.jobId ? href : buildTailorHref({ jobId: guestJob.id, tab: "job-info" }),
        roleLabel: guestJob.label,
      };
    }
  }

  return null;
}

export function computeOnboardingChecklistState({
  stats,
  hasLocalResume,
  guestEvidence,
  guestJobs,
  hasAiKey,
  aiKeyless,
}: OnboardingChecklistInput): OnboardingChecklistState {
  const step1Done = Boolean(stats.hasMasterResume || hasLocalResume);
  const step2Done = Boolean(
    stats.verifiedEvidenceCount > 0 || guestEvidence.personalVerifiedCount > 0
  );
  const step3Done = Boolean(hasAiKey) && !aiKeyless;
  const step4Done = Boolean(stats.hasTargetJob || guestJobs.personalCount > 0);
  const completedCount = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const progressPct = Math.round((completedCount / 4) * 100);

  return {
    step1Done,
    step2Done,
    step3Done,
    step4Done,
    completedCount,
    progressPct,
  };
}

interface SetupChecklistProps extends OnboardingChecklistInput {
  demoMode: boolean;
  savedRole?: SavedRoleEntry | null;
  onUploadPdf: () => void;
  onDismiss: () => void;
}

export function SetupChecklist({
  stats,
  hasLocalResume,
  guestEvidence,
  guestJobs,
  hasAiKey,
  aiKeyless,
  demoMode,
  savedRole,
  onUploadPdf,
  onDismiss,
}: SetupChecklistProps) {
  const {
    step1Done,
    step2Done,
    step3Done,
    step4Done,
    completedCount,
    progressPct,
  } = computeOnboardingChecklistState({
    stats,
    hasLocalResume,
    guestEvidence,
    guestJobs,
    hasAiKey,
    aiKeyless,
  });

  const verifiedEvidenceCount =
    stats.verifiedEvidenceCount > 0
      ? stats.verifiedEvidenceCount
      : guestEvidence.personalVerifiedCount;

  const newJobHref = buildTailorNewJobHref({ tab: "job-info" });
  const sampleHref = buildTailorSampleHref({
    sample: demoMode ? "demo" : undefined,
    tab: "job-info",
  });

  return (
    <div className="rounded-[10px] surface-raised edge-glow p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-outline/70">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-foreground md:text-xl">Quick start</h2>
          <span
            data-testid="onboarding-progress-badge"
            aria-live="polite"
            className="font-mono text-xs text-muted-foreground tabular-nums"
          >
            {completedCount} of 4 steps completed ({progressPct}%)
          </span>
        </div>
        <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-3">
          <div
            role="progressbar"
            aria-label="Workspace setup progress"
            aria-valuemin={0}
            aria-valuemax={4}
            aria-valuenow={completedCount}
            className="w-32 bg-inset h-2 rounded-full overflow-hidden"
          >
            <div
              className="ombre-bar h-full w-full origin-left rounded-full transition-transform duration-300"
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
          <button
            type="button"
            onClick={onDismiss}
            data-testid="dismiss-onboarding-btn"
            aria-label="Dismiss quick start guide"
            title="Dismiss quick start guide"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-elevated hover:text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-5">
        {/* Step 1: Master Resume */}
        <div
          data-testid="onboarding-step-1"
          data-complete={step1Done ? "true" : "false"}
          className={`rounded-[8px] border p-4 flex flex-col justify-between gap-3 transition ${
            step1Done
              ? "border-status-success/30 bg-status-success/10"
              : "border-primary/40 bg-inset"
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Step 1
              </span>
              {step1Done ? (
                <CheckCircle2 className="h-4 w-4 text-status-success" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground mb-1">
              Create or import your resume
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Upload an existing PDF or use the Guided Visual Builder—no code required.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onUploadPdf}
              className="text-xs font-mono font-semibold px-2.5 py-1.5 rounded-[6px] bg-elevated border border-outline text-foreground hover:bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Upload PDF
            </button>
            <Link prefetch={false}
              href="/editor?mode=visual"
              data-testid="onboarding-open-visual-editor"
              className="text-xs font-mono font-semibold text-primary hover:underline flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
            >
              Visual Builder <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Step 2: Evidence Bank */}
        <div
          data-testid="onboarding-step-2"
          data-complete={step2Done ? "true" : "false"}
          className={`rounded-[8px] border p-4 flex flex-col justify-between gap-3 transition ${
            step2Done
              ? "border-status-success/30 bg-status-success/10"
              : "border-outline/70 bg-inset"
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Step 2
              </span>
              {step2Done ? (
                <CheckCircle2 className="h-4 w-4 text-status-success" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground mb-1">
              Verify your first evidence item
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Store real project and work bullets and verify at least one so tailoring stays grounded.
            </p>
            {!step2Done && guestEvidence.hasSampleVerified ? (
              <p
                data-testid="onboarding-step-2-sample-note"
                className="mt-2 font-mono text-xs text-muted-foreground"
              >
                Synthetic sample available · verify your own item
              </p>
            ) : null}
          </div>
          <Link prefetch={false}
            href="/library"
            className="text-xs font-mono font-semibold text-primary hover:underline flex items-center gap-1 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
          >
            {step2Done ? `View ${verifiedEvidenceCount} Verified` : "Verify Evidence"}{" "}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {/* Step 3: Add AI Provider Key */}
        <div
          data-testid="onboarding-step-3"
          data-complete={step3Done ? "true" : "false"}
          className={`rounded-[8px] border p-4 flex flex-col justify-between gap-3 transition ${
            step3Done
              ? "border-status-success/30 bg-status-success/10"
              : "border-outline/70 bg-inset"
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Step 3
              </span>
              {step3Done ? (
                <CheckCircle2 className="h-4 w-4 text-status-success" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground mb-1">
              Connect an AI provider
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {demoMode
                ? "Use your own Gemini, OpenAI, Anthropic, or Groq key. Your key is stored in this browser when browser storage is available."
                : aiKeyless
                  ? "Test your local or custom endpoint in Settings."
                  : "Add a provider key in Settings or use the provider configured by your host."}
            </p>
          </div>
          <Link prefetch={false}
            href="/settings"
            className="text-xs font-mono font-semibold text-primary hover:underline flex items-center gap-1 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
          >
            {step3Done ? "Manage provider" : "Open provider settings"}{" "}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {/* Step 4: Add Target Job */}
        <div
          data-testid="onboarding-step-4"
          data-complete={step4Done ? "true" : "false"}
          className={`rounded-[8px] border p-4 flex flex-col justify-between gap-3 transition ${
            step4Done
              ? "border-status-success/30 bg-status-success/10"
              : "border-outline/70 bg-inset"
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Step 4
              </span>
              {step4Done ? (
                <CheckCircle2 className="h-4 w-4 text-status-success" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-text-muted" aria-hidden="true" />
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground mb-1">
              Add a target job
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Save a job description, then open Tailor to review matches and proposed edits.
            </p>
            {!step4Done && guestJobs.hasSampleJob ? (
              <p
                data-testid="onboarding-step-4-sample-note"
                className="mt-2 font-mono text-xs text-muted-foreground"
              >
                Synthetic sample available · save your own job
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Link prefetch={false}
              href={step4Done ? (savedRole?.href ?? "/tailor") : newJobHref}
              data-testid="onboarding-step-4-action"
              className="text-xs font-mono font-semibold text-primary hover:underline flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
            >
              {step4Done
                ? savedRole
                  ? `Open Tailor · ${savedRole.roleLabel}`
                  : "Open Tailor"
                : "Add Target Job"}{" "}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
            {!step4Done ? (
              <Link prefetch={false}
                href={sampleHref}
                data-testid="onboarding-step-4-sample-link"
                className="text-xs font-mono text-muted-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
              >
                Try sample
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

interface HomeLandingProps {
  initialStats: DashboardStats;
  demoMode: boolean;
}

export function HomeLanding({ initialStats, demoMode }: HomeLandingProps) {
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  // Mount each tool on first use and preserve edits when it's folded away.
  const [sandboxOpened, setSandboxOpened] = useState(false);
  const [matrixOpened, setMatrixOpened] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionUser | null | undefined>(undefined);
  const [savedRole, setSavedRole] = useState<SavedRoleEntry | null>(null);
  const [hasLocalResume, setHasLocalResume] = useState(false);
  const [guestEvidence, setGuestEvidence] = useState<GuestEvidenceSummary>(EMPTY_GUEST_EVIDENCE);
  const [guestJobs, setGuestJobs] = useState<GuestJobsSummary>(EMPTY_GUEST_JOBS);
  const [hasAiKey, setHasAiKey] = useState(false);
  const [aiKeyless, setAiKeyless] = useState(false);
  const [checklistDismissed, setChecklistDismissed] = useState(false);

  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStats(initialStats);
  }, [initialStats]);

  useEffect(() => {
    let cancelled = false;
    void fetchSessionUser().then((next) => {
      if (!cancelled) setSessionUser(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let pending: AbortController | undefined;
    const resetRole = () => {
      pending?.abort();
      setSavedRole(null);
    };
    const refreshLocalState = () => {
      if (workspaceInvalidated()) return resetRole();
      const rawGuestJobs = workspaceStorage.getItem("resumeforge_guest_jobs");
      const candidate = resolveHomeSavedRole({
        userId: sessionUser?.id ?? null,
        demoMode,
        scopeResolved: sessionUser !== undefined,
      }, rawGuestJobs);
      pending?.abort();
      if (sessionUser?.id && candidate) {
        // An active tab can outlive its job or the viewer's access to it.
        const id = new URL(candidate.href, window.location.origin).searchParams.get("jobId");
        setSavedRole(previous => previous?.href === candidate.href ? previous : null);
        pending = new AbortController();
        const { signal } = pending;
        void fetch("/api/recent?job=" + encodeURIComponent(id ?? ""), { signal, cache: "no-store" })
          .then(response => response.ok ? response.json() : null)
          .then(data => {
            if (signal.aborted || workspaceInvalidated()) return;
            const job = data?.items?.[0];
            setSavedRole(job?.kind === "job" && job.id === id && typeof job.title === "string"
              ? { href: candidate.href, roleLabel: job.title } : null);
          })
          .catch(() => { if (!signal.aborted) setSavedRole(null); });
      } else {
        setSavedRole(candidate);
      }

      const typstSource = workspaceStorage.getItem("resumeforge_typst_source");
      setHasLocalResume(hasLocalPersonalResume(typstSource));
      setGuestEvidence(parseGuestEvidenceSummary(workspaceStorage.getItem("resumeforge_guest_evidence")));
      setGuestJobs(parseGuestJobsSummary(rawGuestJobs));
      setChecklistDismissed(workspaceStorage.getItem("resumeforge_checklist_dismissed") === "true");

      const provider = localStorage.getItem("resumeforge_ai_provider");
      const key = localStorage.getItem("resumeforge_api_key");
      const customUrl = localStorage.getItem("resumeforge_custom_ai_url");
      const isKeyless = provider === "ollama" || (provider === "custom" && !key);
      setAiKeyless(isKeyless);
      setHasAiKey(Boolean(key || (isKeyless && customUrl) || provider === "ollama"));
    };

    refreshLocalState();
    window.addEventListener("resumeforge:leaving-workspace", resetRole);
    window.addEventListener("focus", refreshLocalState);
    window.addEventListener("storage", refreshLocalState);
    window.addEventListener("resumeforge:evidence-changed", refreshLocalState);
    window.addEventListener("resumeforge:application-context-changed", refreshLocalState);

    return () => {
      pending?.abort();
      window.removeEventListener("resumeforge:leaving-workspace", resetRole);
      window.removeEventListener("focus", refreshLocalState);
      window.removeEventListener("storage", refreshLocalState);
      window.removeEventListener("resumeforge:evidence-changed", refreshLocalState);
      window.removeEventListener("resumeforge:application-context-changed", refreshLocalState);
    };
  }, [demoMode, sessionUser]);

  const convertGuestPdfLocally = async (file: File): Promise<string> => {
    const [
      { extractPdfEvidence, detectSectionHeading },
      { buildResumeDocument, renderResumeDocument, isResumeLayoutV2Enabled, typstContent },
    ] = await Promise.all([
      import("@/lib/evidence/pdfExtractor"),
      import("@/lib/typst/resume-document"),
    ]);

    const arrayBuffer = await file.arrayBuffer();
    const evidence = await extractPdfEvidence(arrayBuffer, file.name);
    const rawLines = evidence.pages
      .flatMap((p) => p.text.split(/\r?\n/))
      .map((line) => line.trim())
      .filter(Boolean);

    if (rawLines.length === 0) {
      throw new Error("Could not extract readable text from PDF.");
    }

    const safeFileName = file.name.replace(/[\r\n\u2028\u2029]/g, " ");
    const headerComments = [
      "// @pdf-conversion-draft: Review and edit before saving as Master Resume",
      "// @conversion-path: fallback",
      `// PDF source: "${safeFileName}" — converted ${new Date().toISOString().slice(0, 10)}`,
    ].join("\n");

    if (isResumeLayoutV2Enabled()) {
      const normalizedSource = rawLines.join("\n");
      const assignments: import("@/lib/typst/resume-document").ResumeAssignment[] = [];
      let offset = 0;
      let seenSection = false;
      let currentSecKind: string | null = null;

      rawLines.forEach((line, idx) => {
        const start = offset;
        const end = start + line.length;
        offset = end + 1;

        if (idx === 0) {
          assignments.push({ kind: "name", span: { start, end } });
          return;
        }
        const detectedSec = detectSectionHeading(line);
        if (detectedSec) {
          assignments.push({ kind: "section", span: { start, end } });
          seenSection = true;
          currentSecKind = detectedSec;
          return;
        }
        if (
          !seenSection &&
          /(@|https?:\/\/|linkedin\.com|github\.com|\b\d{3}[-. )\s]\d{3})/i.test(line)
        ) {
          assignments.push({ kind: "contact", span: { start, end } });
          return;
        }
        if (/^[-–—•*▪\u2022]\s+/.test(line)) {
          assignments.push({ kind: "bullet", span: { start, end } });
          return;
        }
        if (currentSecKind === "skills") {
          assignments.push({ kind: "skill", span: { start, end } });
        }
      });

      const doc = buildResumeDocument(normalizedSource, assignments);
      return `${headerComments}\n\n${renderResumeDocument(doc, "comfortable")}`;
    }

    const titleLine = typstContent(rawLines[0]);
    const bodyLines = rawLines.slice(1).map((line) => {
      if (detectSectionHeading(line)) {
        return `\n== ${typstContent(line.replace(/[:\-—–\s]+$/, "").trim())}\n`;
      }
      if (/^[-–—•*▪\u2022]\s+/.test(line)) {
        return `- ${typstContent(line.replace(/^[-–—•*▪\u2022]\s+/, ""))}`;
      }
      return typstContent(line);
    });

    const v1Body = [
      '#set page(paper: "us-letter", margin: (x: 1.5cm, y: 1.35cm))',
      '#set text(font: "Liberation Sans", size: 9.5pt, fill: rgb("#1c1e20"))',
      "#set par(leading: 0.55em)",
      "#set list(marker: [•], spacing: 0.28em, indent: 0em, body-indent: 0.45em)",
      "",
      `= ${titleLine}`,
      "",
      ...bodyLines,
    ].join("\n");

    return `${headerComments}\n\n${v1Body}\n`;
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setNotification({ type: "error", message: "Please select a valid .pdf document" });
      return;
    }

    try {
      setIsUploadingPdf(true);
      const session = await fetchSessionPayload();
      if (session.error) {
        setNotification({ type: "error", message: "Check your connection and try uploading again." });
        return;
      }
      setNotification(null);

      const formData = new FormData();
      formData.append("file", file);

      const providerConfig = session.guest && !demoMode
        ? null
        : await resolveClientProviderConfig().catch(() => null);
      if (providerConfig) {
        formData.append("providerConfig", JSON.stringify(providerConfig));
      }

      const res = await fetchWithUsage(providerConfig, "/api/resumes/upload-pdf", {
        method: "POST",
        body: formData,
      });

      if (res.status === 401) {
        const localTypstSource = await convertGuestPdfLocally(file);
        const { clearDemoSamplesForPersonalResume } = await import("@/lib/demo-client");
        clearDemoSamplesForPersonalResume(localTypstSource);
        workspaceStorage.setItem("resumeforge_typst_source", localTypstSource);
        workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
        workspaceStorage.removeItem("resumeforge_draft_migrated");
        workspaceStorage.removeItem("resumeforge_migration_dismissed");
        router.push("/editor");
        return;
      }

      const rawText = await res.text();
      let json: {
        success?: boolean;
        error?: string;
        data?: { id?: string; typstSource?: string };
      };
      try {
        json = rawText ? (JSON.parse(rawText) as typeof json) : {};
      } catch {
        const message =
          res.status === 413
            ? "PDF upload exceeds the hosted 4.5\u00A0MB request size limit."
            : `PDF upload failed (HTTP ${res.status || 500}). Please try again.`;
        setNotification({ type: "error", message });
        return;
      }
      if (res.ok && json.success && json.data?.typstSource && !json.data?.id) {
        const { clearDemoSamplesForPersonalResume } = await import("@/lib/demo-client");
        clearDemoSamplesForPersonalResume(json.data.typstSource);
        workspaceStorage.setItem("resumeforge_typst_source", json.data.typstSource);
        workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
        router.push("/editor");
      } else if (res.ok && json.success && json.data?.id) {
        router.push(`/editor?resumeId=${json.data.id}`);
      } else {
        setNotification({
          type: "error",
          message: json.error || "Failed to upload PDF resume",
        });
      }
    } catch (err) {
      setNotification({
        type: "error",
        message: err instanceof Error ? err.message : "Error uploading PDF",
      });
    } finally {
      setIsUploadingPdf(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const newJobHref = buildTailorNewJobHref({ tab: "job-info" });
  const sampleHref = buildTailorSampleHref({
    sample: demoMode ? "demo" : undefined,
    tab: "job-info",
  });
  const isSignedInViewer =
    Boolean(sessionUser?.id) ||
    (stats as { isGuest?: boolean }).isGuest === false ||
    (!demoMode &&
      sessionUser === undefined &&
      (stats.hasMasterResume ||
        stats.evidenceCount > 0 ||
        stats.jobsCount > 0 ||
        stats.variantsCount > 0 ||
        stats.coverLettersCount > 0));

  const checklistState = computeOnboardingChecklistState({
    stats,
    hasLocalResume,
    guestEvidence,
    guestJobs,
    hasAiKey,
    aiKeyless,
  });

  const isGuestViewer = (stats as { isGuest?: boolean }).isGuest ?? !isSignedInViewer;
  const showChecklist = (!isGuestViewer || hasLocalResume) && !checklistDismissed && checklistState.completedCount < 4;

  return (
    <div className="bg-canvas text-foreground font-body-regular min-h-dvh min-w-0 flex flex-col overflow-x-hidden antialiased selection:bg-primary/25 selection:text-primary leading-[1.6] relative">
      <TopNav />

      <main id="main-content" tabIndex={-1} className="flex-grow min-w-0 scroll-mt-16 outline-none pt-[calc(6rem+env(safe-area-inset-top))] flex flex-col relative z-10 overflow-visible">
        <button
          type="button"
          data-testid="ascii-waves-pause-btn"
          aria-label={motionPaused ? "Play background animation" : "Pause background animation"}
          title={motionPaused ? "Play background animation" : "Pause background animation"}
          onClick={() => setMotionPaused((paused) => !paused)}
          className="absolute right-4 top-20 z-20 flex size-11 items-center justify-center rounded-full border border-hairline bg-inset/90 text-text-secondary hover:bg-elevated hover:text-foreground motion-reduce:hidden sm:right-8"
        >
          {motionPaused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
        </button>
        {/* Notification Toast */}
        {notification ? (
          <div
            role="status"
            aria-live="polite"
            className={`p-3.5 rounded-[8px] border flex items-center justify-between text-xs font-semibold max-w-xl mx-auto w-full shadow-lg z-20 transition-opacity duration-150 ${
              notification.type === "success"
                ? "bg-status-success/10 border-status-success/30 text-status-success-soft"
                : "bg-status-danger/10 border-status-danger/30 text-status-danger"
            }`}
          >
            <div className="flex items-center gap-2">
              {notification.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-status-success-soft" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
              )}
              <span>{notification.message}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setNotification(null)}
              className="text-muted-foreground hover:text-foreground transition-colors ml-4 min-h-11 min-w-11 inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : null}

        {showChecklist ? (
          <div className="mx-auto w-full max-w-7xl px-6 pt-2 pb-6 md:px-12 z-20">
            <SetupChecklist
              stats={stats}
              hasLocalResume={hasLocalResume}
              guestEvidence={guestEvidence}
              guestJobs={guestJobs}
              hasAiKey={hasAiKey}
              aiKeyless={aiKeyless}
              demoMode={demoMode}
              savedRole={savedRole}
              onUploadPdf={() => pdfInputRef.current?.click()}
              onDismiss={() => {
                setChecklistDismissed(true);
                try {
                  workspaceStorage.setItem("resumeforge_checklist_dismissed", "true");
                } catch {}
              }}
            />
          </div>
        ) : null}

        {/* Hero Section with Staggered Reveal */}
        <section className="forge-hero relative flex items-center px-5 sm:px-12 max-w-7xl mx-auto w-full z-10 py-14 lg:min-h-[clamp(690px,calc(100svh-6rem),890px)] lg:pb-20">
          <CopperCurrent paused={motionPaused} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center relative z-10 w-full enter-once">
            {/* Hero Text Left Column with clear-window glass backing plane */}
            <div
              data-testid="landing-hero-copy-glass"
              className="glass-pane mx-auto flex w-full max-w-xl flex-col gap-4 sm:gap-6"
            >
              <h1 className="text-[clamp(2.25rem,10.5vw,5rem)] lg:text-[clamp(3.5rem,5.55vw,5rem)] text-foreground leading-[0.99] font-bold tracking-[-0.04em] text-balance">
                Tailor your resume. <span className="block font-serif font-normal italic text-primary">Keep every claim true.</span>
              </h1>

              <p className="text-text-secondary text-base md:text-lg max-w-md leading-relaxed">
                Paste a job posting to see which parts of your experience fit. Review each suggested edit alongside its source. <strong className="font-semibold text-foreground">Your master resume stays untouched.</strong>
              </p>

              <div className="flex items-center gap-3 pt-2 flex-wrap max-sm:[&>a]:w-full max-sm:[&>button]:w-full max-sm:[&>*]:justify-center">
                {savedRole ? (
                  <>
                    <Link prefetch={false}
                      href={savedRole.href}
                      data-testid="hero-resume-role-btn"
                      className="bg-primary text-primary-foreground btn-glow font-bold px-6 py-3 rounded-[6px] inline-flex items-center gap-2 hover:opacity-95 transition-opacity min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden />
                      Resume {savedRole.roleLabel}
                    </Link>
                    <Link prefetch={false}
                      href={newJobHref}
                      data-testid="hero-start-tailoring-btn"
                      className="bg-panel border border-outline/70 text-foreground font-semibold px-5 py-3 rounded-[6px] inline-flex items-center gap-2 hover:bg-elevated transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                    >
                      New Target Job
                    </Link>
                  </>
                ) : (
                  <Link prefetch={false}
                    href={newJobHref}
                    data-testid="hero-start-tailoring-btn"
                    className="bg-primary text-primary-foreground btn-glow font-bold px-6 py-3 rounded-[6px] inline-flex items-center gap-2 hover:opacity-95 transition-opacity min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden />
                    Start Tailoring
                  </Link>
                )}

                <label htmlFor="landing-pdf-upload" className="sr-only">
                  Upload PDF resume
                </label>
                <input
                  id="landing-pdf-upload"
                  name="resumePdfFile"
                  type="file"
                  ref={pdfInputRef}
                  onChange={handlePdfUpload}
                  accept=".pdf"
                  className="hidden"
                  data-testid="pdf-upload-input"
                />
                <button
                  type="button"
                  disabled={isUploadingPdf}
                  onClick={() => pdfInputRef.current?.click()}
                  data-testid="upload-pdf-hero-btn"
                  className="bg-panel border border-outline/70 text-foreground font-semibold px-5 py-3 rounded-[6px] inline-flex items-center gap-2 hover:bg-elevated transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  {isUploadingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
                  ) : (
                    <Upload className="h-4 w-4 text-primary" aria-hidden />
                  )}
                  {isUploadingPdf ? "Converting PDF…" : "Upload PDF Resume"}
                </button>
              </div>
              <div className="-mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Link prefetch={false}
                  href={sampleHref}
                  data-testid="hero-sample-job-link"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[4px]"
                >
                  <span>Try sample job posting</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              {!isSignedInViewer && (
                <div className="flex items-center gap-2 text-text-secondary sm:-mt-4">
                  <KeyRound className="size-4 shrink-0" aria-hidden />
                  <span className="text-sm text-text-secondary">Guest drafts stay in this browser. <span className="inline-block">Use your own AI key.</span></span>
                </div>
              )}
            </div>

            <ProductProofCard />
          </div>
        </section>

        {sessionUser !== undefined && <ApplicationSchedule key={sessionUser?.id ?? "guest"} guest={!sessionUser || demoMode} />}
        {sessionUser !== undefined && <RecentItems key={sessionUser?.id ?? "local"} />}
        <div className="relative overflow-hidden" data-paused={motionPaused} data-testid="landing-lower-atmosphere-stage">
          <div className="ombre-divider absolute inset-x-0 top-0 z-10 h-px" aria-hidden />
          <section className="tool-index relative" data-testid="capability-grid-section" aria-labelledby="workspace-tools-heading">
            <AmbientColorBlobs testId="landing-lower-blobs" variant="landing-lower" className="opacity-25" />
            <div className="relative mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:px-12 lg:grid-cols-[2fr_3fr] lg:gap-20 lg:py-24">
              <div className="flex items-center justify-between gap-4 lg:block">
                <h2 id="workspace-tools-heading" tabIndex={-1} className="text-[clamp(2.25rem,5vw,4.75rem)] font-bold leading-none tracking-[-0.04em]">
                  Workspace <span className="block font-serif font-normal italic">tools</span>
                </h2>
                <div aria-hidden="true" className="aspect-[11/7] w-1/3 max-w-xs shrink-0 bg-[url('/application-folder.svg')] bg-contain bg-left bg-no-repeat lg:mt-14 lg:w-full" />
              </div>
              <ul>
                {WORKSPACE_LINKS.map(({ href, label, description }) => (
                  <li key={href} className="border-t border-black/25 last:border-b">
                    <Link prefetch={false} href={href} className="group flex items-center justify-between gap-4 py-5 focus-visible:outline-offset-4">
                      <span>
                        <span className="block text-xl font-semibold tracking-tight group-hover:underline underline-offset-4 sm:text-2xl">{label}</span>
                        <span className="mt-1 block text-sm sm:text-base">{description}</span>
                      </span>
                      <ArrowUpRight className="size-6 shrink-0 motion-safe:transition-transform motion-safe:group-hover:rotate-45" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section className="landing-explain" aria-label="Scoring and architecture">
            <details className="match-disclosure" onToggle={e => { if (e.currentTarget.open) setSandboxOpened(true); }}>
              <summary>
                <LandingAtmosphere paused={motionPaused} />
                Try the resume match score
                <Plus aria-hidden />
              </summary>
              <div className="relative mx-auto max-w-7xl px-5 pb-6 text-foreground sm:px-12">
                {sandboxOpened && <AtsSandboxSection />}
              </div>
            </details>
            <details onToggle={e => { if (e.currentTarget.open) setMatrixOpened(true); }}>
              <summary>
                How ResumeForge is built
                <Plus aria-hidden />
              </summary>
              <div className="bg-canvas text-foreground">
                <div className="mx-auto max-w-7xl px-5 py-6 sm:px-12">{matrixOpened && <CompetitiveMatrixSection demoMode={demoMode} />}</div>
              </div>
            </details>
          </section>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
