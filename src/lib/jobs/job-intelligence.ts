import {
  extractApplyUrlFromNotes,
  extractLocationFromNotes,
  extractPostingDateFromNotes,
  extractSalaryFromNotes,
} from "@/lib/ingestion/helpers";
import { initialPostingDate, isBoardEligible } from "@/lib/jobs/expiry";
import { extractRequisitionUrl } from "@/lib/jobs/posting-identity";
import { workspaceStorage } from "@/lib/workspace-storage";

export const JOB_INTELLIGENCE_STORAGE_KEY = "job-intelligence-corrections";
export const JOB_INTELLIGENCE_CHANGED_EVENT = "rf-job-intelligence-change";

export type JobFreshnessState = "active" | "expired" | "unreachable" | "undated";
export type JobFetchStatus = "ok" | "timeout" | "unreachable" | "closed";
export type JobWorkMode = "remote" | "hybrid" | "onsite" | "unknown";
export type JobCorrectionStatus = "not_required" | "preferred" | "covered";

export interface ReconcilablePosting {
  id: string;
  applyUrl?: string | null;
  notes?: string | null;
  company?: string | null;
  roleTitle?: string | null;
  location?: string | null;
}

export interface ReconciledPostingGroup {
  canonicalKey: string;
  primaryId: string;
  memberIds: string[];
}

/**
 * Reconciles posting identities using canonical requisition URLs so tracking-parameter
 * copies merge with their original listing while distinct requisition paths (/101 vs /102)
 * stay separate.
 */
export function reconcilePostingIdentity(
  postings: readonly ReconcilablePosting[]
): {
  canonicalKeyById: Map<string, string>;
  mergedGroups: ReconciledPostingGroup[];
} {
  const canonicalKeyById = new Map<string, string>();
  const groups = new Map<string, string[]>();

  for (const posting of postings) {
    const rawUrl =
      posting.applyUrl?.trim() || extractApplyUrlFromNotes(posting.notes ?? undefined);
    const reqKey = extractRequisitionUrl(rawUrl);
    const canonicalKey = reqKey ? `req:${reqKey}` : `id:${posting.id}`;
    canonicalKeyById.set(posting.id, canonicalKey);
    const existing = groups.get(canonicalKey) ?? [];
    existing.push(posting.id);
    groups.set(canonicalKey, existing);
  }

  const mergedGroups: ReconciledPostingGroup[] = [];
  for (const [canonicalKey, memberIds] of groups.entries()) {
    mergedGroups.push({
      canonicalKey,
      primaryId: memberIds[0]!,
      memberIds,
    });
  }

  return { canonicalKeyById, mergedGroups };
}

export interface JobFreshnessResult {
  state: JobFreshnessState;
  label: string;
  isClosed: boolean;
  canAccessSavedApplication: boolean;
  lastCheckedLabel: string;
}

export function formatLastChecked(lastCheckedAt?: Date | string | null): string {
  if (!lastCheckedAt) return "Not checked yet";
  const parsed = lastCheckedAt instanceof Date ? lastCheckedAt : new Date(lastCheckedAt);
  if (!Number.isFinite(parsed.getTime())) return "Not checked yet";
  return parsed.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/**
 * Classifies listing freshness independently of transient fetch errors.
 * Timeouts and unreachable sources NEVER mark a posting closed and ALWAYS preserve
 * access to saved applications.
 */
export function classifyJobFreshness(input: {
  postedDate?: string | null;
  capturedAt?: Date | string | null;
  lastCheckedAt?: Date | string | null;
  fetchStatus?: JobFetchStatus | null;
  now?: Date;
  maxAgeDays?: number;
}): JobFreshnessResult {
  const now = input.now ?? new Date();
  const lastCheckedLabel = formatLastChecked(input.lastCheckedAt);

  if (input.fetchStatus === "timeout" || input.fetchStatus === "unreachable") {
    return {
      state: "unreachable",
      label: "Unreachable — saved record still accessible",
      isClosed: false,
      canAccessSavedApplication: true,
      lastCheckedLabel,
    };
  }

  if (input.fetchStatus === "closed") {
    return {
      state: "expired",
      label: "Expired",
      isClosed: true,
      canAccessSavedApplication: true,
      lastCheckedLabel,
    };
  }

  const validPosted = initialPostingDate(input.postedDate ?? null, now);
  if (!validPosted) {
    return {
      state: "undated",
      label: "Undated",
      isClosed: false,
      canAccessSavedApplication: true,
      lastCheckedLabel,
    };
  }

  const capturedAt = input.capturedAt ?? now;
  const eligible = isBoardEligible(validPosted, capturedAt, now, input.maxAgeDays);
  if (!eligible) {
    return {
      state: "expired",
      label: "Outside the listing window",
      isClosed: false,
      canAccessSavedApplication: true,
      lastCheckedLabel,
    };
  }

  return {
    state: "active",
    label: input.fetchStatus === "ok" ? "Active" : "Within listing window",
    isClosed: false,
    canAccessSavedApplication: true,
    lastCheckedLabel,
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function segmentPostingText(rawDescription?: string | null): string[] {
  if (!rawDescription) return [];
  return rawDescription
    .split(/\r?\n+|(?<=[.!?])\s+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Finds the first exact sentence/line excerpt in the posting mentioning `term`.
 */
export function findPostingExcerpt(
  rawDescription: string | null | undefined,
  term: string
): string | null {
  const cleanTerm = term.trim();
  if (!rawDescription || !cleanTerm) return null;

  const segments = segmentPostingText(rawDescription);
  const needsEdge = /^[A-Za-z0-9]/.test(cleanTerm) && /[A-Za-z0-9]$/.test(cleanTerm);
  const pattern = needsEdge
    ? new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(cleanTerm)}(?![A-Za-z0-9])`, "i")
    : new RegExp(escapeRegExp(cleanTerm), "i");

  for (const segment of segments) {
    if (pattern.test(segment)) {
      return segment.length > 220 ? `${segment.slice(0, 217)}…` : segment;
    }
  }
  return null;
}

const RESIDENCY_PATTERNS = [
  /\bmust\s+(?:be\s+)?(?:reside|located|live|based)\s+in\b[^.!?\n]*/i,
  /\bresiden(?:cy|ts?)\s+(?:in|of|required|restricted)\b[^.!?\n]*/i,
  /\bauthorized\s+to\s+work\s+in\b[^.!?\n]*/i,
  /\bwork\s+authorization\s+(?:in|for|required)\b[^.!?\n]*/i,
  /\bremote\s*(?:within|in|only\s+in|—|-)\s*(?:canada|us|usa|united states|uk|eu|europe|[a-z]{2,}(?:\s+[a-z]{2,})?)/i,
  /\beligible\s+to\s+work\s+in\b[^.!?\n]*/i,
  /\bno\s+visa\s+sponsorship\b[^.!?\n]*/i,
];

const DEADLINE_PATTERNS = [
  /\b(?:apply|applications?|deadline|closes?|closing)\s+(?:by|before|on|date)\s*[:\-]?\s*[^.!?\n]*/i,
];

function matchSegmentByPatterns(
  segments: readonly string[],
  patterns: readonly RegExp[]
): string | null {
  for (const segment of segments) {
    for (const pattern of patterns) {
      if (pattern.test(segment)) {
        return segment.length > 220 ? `${segment.slice(0, 217)}…` : segment;
      }
    }
  }
  return null;
}

export function buildSkillPracticeHref(input: {
  jobId: string;
  company?: string | null;
  roleTitle?: string | null;
  skill: string;
}): string {
  const params = new URLSearchParams();
  if (input.jobId) params.set("jobId", input.jobId);
  if (input.company?.trim()) params.set("company", input.company.trim());
  if (input.roleTitle?.trim()) params.set("role", input.roleTitle.trim());
  if (input.skill.trim()) params.set("skill", input.skill.trim());
  return `/practice?${params.toString()}`;
}

export function readJobIntelligenceCorrections(
  jobId: string
): Record<string, JobCorrectionStatus> {
  if (typeof window === "undefined" || !jobId.trim()) return {};
  try {
    const raw = workspaceStorage.getItem(JOB_INTELLIGENCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const jobMap = (parsed as Record<string, unknown>)[jobId];
    if (!jobMap || typeof jobMap !== "object" || Array.isArray(jobMap)) return {};
    const result: Record<string, JobCorrectionStatus> = {};
    for (const [skill, val] of Object.entries(jobMap as Record<string, unknown>)) {
      if (val === "not_required" || val === "preferred" || val === "covered") {
        result[skill] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeAllCorrections(
  all: Record<string, Record<string, JobCorrectionStatus>>
): void {
  workspaceStorage.setItem(JOB_INTELLIGENCE_STORAGE_KEY, JSON.stringify(all));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(JOB_INTELLIGENCE_CHANGED_EVENT));
  }
}

function readAllCorrections(): Record<string, Record<string, JobCorrectionStatus>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = workspaceStorage.getItem(JOB_INTELLIGENCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, Record<string, JobCorrectionStatus>> = {};
    for (const [jId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const cleaned: Record<string, JobCorrectionStatus> = {};
      for (const [skill, val] of Object.entries(entry as Record<string, unknown>)) {
        if (val === "not_required" || val === "preferred" || val === "covered") {
          cleaned[skill] = val;
        }
      }
      if (Object.keys(cleaned).length > 0) out[jId] = cleaned;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveJobIntelligenceCorrection(
  jobId: string,
  skill: string,
  status: JobCorrectionStatus
): void {
  const cleanJobId = jobId.trim();
  const cleanSkill = skill.trim();
  if (!cleanJobId || !cleanSkill) return;
  const all = readAllCorrections();
  all[cleanJobId] = {
    ...(all[cleanJobId] ?? {}),
    [cleanSkill]: status,
  };
  writeAllCorrections(all);
}

export function clearJobIntelligenceCorrection(jobId: string, skill: string): void {
  const cleanJobId = jobId.trim();
  const cleanSkill = skill.trim();
  if (!cleanJobId || !cleanSkill) return;
  const all = readAllCorrections();
  if (!all[cleanJobId] || !Object.prototype.hasOwnProperty.call(all[cleanJobId], cleanSkill)) {
    return;
  }
  const nextJob = { ...all[cleanJobId] };
  delete nextJob[cleanSkill];
  if (Object.keys(nextJob).length === 0) {
    delete all[cleanJobId];
  } else {
    all[cleanJobId] = nextJob;
  }
  writeAllCorrections(all);
}

export interface IntelligenceItem {
  id: string;
  label: string;
  category: "requirement" | "residency" | "deadline" | "preference";
  excerpt: string | null;
  correction?: JobCorrectionStatus;
}

export interface MissingSkillDetail {
  skill: string;
  excerpt: string | null;
  practiceHref: string;
  correction?: JobCorrectionStatus;
}

export interface JobIntelligenceReport {
  freshness: JobFreshnessResult;
  workMode: JobWorkMode;
  residencyRestricted: boolean;
  workplaceLabel: string;
  workplaceExcerpt: string | null;
  constraints: IntelligenceItem[];
  preferences: IntelligenceItem[];
  unknowns: string[];
  missingSkills: MissingSkillDetail[];
}

export function extractJobIntelligence(input: {
  jobId: string;
  company?: string | null;
  roleTitle?: string | null;
  rawDescription?: string | null;
  notes?: string | null;
  salaryLabel?: string | null;
  postedDate?: string | null;
  capturedAt?: Date | string | null;
  lastCheckedAt?: Date | string | null;
  fetchStatus?: JobFetchStatus | null;
  requiredSkills?: readonly string[];
  preferredSkills?: readonly string[];
  missingSkills?: readonly string[];
  corrections?: Record<string, JobCorrectionStatus>;
  now?: Date;
}): JobIntelligenceReport {
  const rawDesc = input.rawDescription ?? "";
  const notes = input.notes ?? "";
  const segments = segmentPostingText(rawDesc);
  const locationText = extractLocationFromNotes(notes) ?? "";
  const combinedWorkText = `${locationText}\n${rawDesc}`.toLowerCase();

  const postedDate =
    input.postedDate ?? extractPostingDateFromNotes(notes) ?? null;

  const freshness = classifyJobFreshness({
    postedDate,
    capturedAt: input.capturedAt,
    lastCheckedAt: input.lastCheckedAt,
    fetchStatus: input.fetchStatus,
    now: input.now,
  });

  let workMode: JobWorkMode = "unknown";
  if (/\bhybrid\b/i.test(combinedWorkText)) {
    workMode = "hybrid";
  } else if (/\bremote\b/i.test(combinedWorkText) && !/\b(?:not|no|non)[ -]+remote\b/i.test(combinedWorkText)) {
    workMode = "remote";
  } else if (/\bon[-\s]?site\b|\bin[-\s]?person\b|\bin[-\s]?office\b/i.test(combinedWorkText)) {
    workMode = "onsite";
  }

  const residencyExcerpt =
    matchSegmentByPatterns(segments, RESIDENCY_PATTERNS) ??
    matchSegmentByPatterns(segmentPostingText(locationText), RESIDENCY_PATTERNS);
  const residencyRestricted = Boolean(residencyExcerpt);

  let workplaceLabel = "Workplace unspecified";
  if (workMode === "remote") {
    workplaceLabel = residencyRestricted ? "Remote · Residency restricted" : "Remote";
  } else if (workMode === "hybrid") {
    workplaceLabel = residencyRestricted ? "Hybrid · Residency restricted" : "Hybrid";
  } else if (workMode === "onsite") {
    workplaceLabel = residencyRestricted ? "On-site · Residency restricted" : "On-site";
  } else if (residencyRestricted) {
    workplaceLabel = "Residency restricted";
  }

  const workplaceExcerpt =
    residencyExcerpt ??
    (workMode !== "unknown" ? findPostingExcerpt(rawDesc, workMode) ?? (locationText || null) : null);

  const corrections = input.corrections ?? {};
  const constraints: IntelligenceItem[] = [];
  const preferences: IntelligenceItem[] = [];

  if (residencyExcerpt) {
    constraints.push({
      id: "residency-constraint",
      label: residencyRestricted ? "Residency / work authorization" : "Location constraint",
      category: "residency",
      excerpt: residencyExcerpt,
    });
  }

  const deadlineExcerpt = matchSegmentByPatterns(segments, DEADLINE_PATTERNS);
  if (deadlineExcerpt) {
    constraints.push({
      id: "deadline-constraint",
      label: "Application deadline",
      category: "deadline",
      excerpt: deadlineExcerpt,
    });
  }

  for (const skill of input.requiredSkills ?? []) {
    const correction = corrections[skill];
    const excerpt = findPostingExcerpt(rawDesc, skill);
    if (correction === "not_required") {
      continue;
    }
    if (correction === "preferred") {
      preferences.push({
        id: `pref-corrected-${skill}`,
        label: skill,
        category: "preference",
        excerpt,
        correction,
      });
      continue;
    }
    constraints.push({
      id: `req-${skill}`,
      label: skill,
      category: "requirement",
      excerpt,
      ...(correction ? { correction } : {}),
    });
  }

  for (const skill of input.preferredSkills ?? []) {
    const correction = corrections[skill];
    if (correction === "not_required") continue;
    preferences.push({
      id: `pref-${skill}`,
      label: skill,
      category: "preference",
      excerpt: findPostingExcerpt(rawDesc, skill),
      ...(correction ? { correction } : {}),
    });
  }

  const unknowns: string[] = [];
  const hasSalary = Boolean(input.salaryLabel?.trim() || extractSalaryFromNotes(notes));
  if (!hasSalary) unknowns.push("Compensation not stated");
  if (freshness.state === "undated") unknowns.push("Posting date not stated");
  if (workMode === "unknown" && !locationText) unknowns.push("Workplace mode unspecified");
  if (!deadlineExcerpt) unknowns.push("Application deadline not stated");

  const missingSkills: MissingSkillDetail[] = (input.missingSkills ?? []).map((skill) => ({
    skill,
    excerpt: findPostingExcerpt(rawDesc, skill),
    practiceHref: buildSkillPracticeHref({
      jobId: input.jobId,
      company: input.company,
      roleTitle: input.roleTitle,
      skill,
    }),
    ...(corrections[skill] ? { correction: corrections[skill] } : {}),
  }));

  return {
    freshness,
    workMode,
    residencyRestricted,
    workplaceLabel,
    workplaceExcerpt,
    constraints,
    preferences,
    unknowns,
    missingSkills,
  };
}
