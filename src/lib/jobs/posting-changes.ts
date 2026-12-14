import {
  extractLocationFromNotes,
  extractSalaryFromNotes,
  normalizeLocation,
} from "@/lib/ingestion/helpers";
import { convertHtmlToCleanMarkdown } from "@/lib/ingestion/jd-format";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import type { JobRequirements } from "@/lib/jd-parser/types";
import { workspaceStorage } from "@/lib/workspace-storage";

export const POSTING_CHANGE_REVIEW_STORAGE_KEY = "posting-change-review";
export const POSTING_WORKING_COPY_STORAGE_KEY = "posting-working-copy";

export type PostingAvailabilityState =
  | "available"
  | "closed"
  | "timeout"
  | "rate_limited"
  | "unavailable";

export type PostingChangeField =
  | "requiredSkills"
  | "preferredSkills"
  | "compensation"
  | "location"
  | "deadline"
  | "availability";

export interface PostingChange {
  field: PostingChangeField;
  label: string;
  before: string;
  after: string;
  added?: string[];
  removed?: string[];
}

export interface PostingChangeDetectionResult {
  hasMeaningfulChange: boolean;
  changes: PostingChange[];
  availabilityState: PostingAvailabilityState;
  lastSuccessfulCheckAt: string | null;
}

export interface PostingSnapshotInput {
  rawDescription?: string | null;
  notes?: string | null;
  applyUrl?: string | null;
  extractedRequirements?: Partial<JobRequirements> | null;
  requiredSkills?: readonly string[] | null;
  preferredSkills?: readonly string[] | null;
  domainTerms?: readonly string[] | null;
  availabilityState?: PostingAvailabilityState | null;
  statusCode?: number | null;
  failureCode?: string | null;
}

export interface PostingWorkingCopySnapshot {
  rawDescription: string;
  notes: string | null;
  extractedRequirements: JobRequirements;
  salaryLabel: string | null;
  contentFingerprint: string;
}

export interface StoredPostingWorkingCopy extends PostingWorkingCopySnapshot {
  jobId: string;
  sourceFingerprint: string;
  updatedAt: string;
}

export interface StoredPostingChangeReview {
  jobId: string;
  status: "pending" | "declined" | "check";
  baselineFingerprint: string;
  candidateFingerprint: string | null;
  detectedAt: string;
  availabilityState: PostingAvailabilityState;
  lastSuccessfulCheckAt: string | null;
  changes: PostingChange[];
  candidate: PostingWorkingCopySnapshot | null;
}

const TRACKING_QUERY_PARAMS = new Set([
  "gh_src",
  "lever-source",
  "lever-origin",
  "ashby_src",
  "fbclid",
  "gclid",
  "msclkid",
  "ref",
  "referer",
  "referrer",
  "source",
  "src",
  "trk",
  "tracking",
  "share",
]);

const AVAILABILITY_STATES = new Set<PostingAvailabilityState>([
  "available",
  "closed",
  "timeout",
  "rate_limited",
  "unavailable",
]);

const TRANSIENT_AVAILABILITY_STATES = new Set<PostingAvailabilityState>([
  "timeout",
  "rate_limited",
  "unavailable",
]);

const CLOSED_LISTING_PATTERNS = [
  /\b(?:job|role|position|posting|vacancy)(?:\s+posting)?\s+(?:is\s+)?no\s+longer\s+available\b/i,
  /\bthis\s+(?:job|role|position|posting|job\s+posting)\s+(?:is\s+|has\s+)?(?:been\s+)?closed\b/i,
  /\bapplications?\s+(?:are|is)?\s*(?:now\s+)?closed\b/i,
  /\bno\s+longer\s+accepting\s+applications\b/i,
  /\bposting\s+has\s+expired\b/i,
];

export function isTransientPostingAvailability(
  state: PostingAvailabilityState
): boolean {
  return TRANSIENT_AVAILABILITY_STATES.has(state);
}

export function canonicalizeUrlForComparison(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const entries: Array<[string, string]> = [];
    for (const [key, value] of parsed.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      if (lowerKey.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lowerKey)) continue;
      entries.push([lowerKey, value]);
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const query = entries
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join("&");
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${path}${query ? `?${query}` : ""}`;
  } catch {
    return rawUrl.trim();
  }
}

function canonicalizeUrlsInText(text: string): string {
  return text.replace(/https?:\/\/[^\s<>)\]"']+/gi, (raw) => {
    const trailingMatch = raw.match(/[.,;:!?]+$/);
    const trailing = trailingMatch?.[0] ?? "";
    const urlPart = trailing ? raw.slice(0, -trailing.length) : raw;
    return canonicalizeUrlForComparison(urlPart) + trailing;
  });
}

/**
 * Converts HTML/markup and markdown-ish formatting into a stable lowercase text
 * representation. It intentionally ignores formatting-only differences and
 * canonicalizes tracking query parameters inside URLs before comparison.
 */
export function normalizePostingTextForComparison(input?: string | null): string {
  if (!input) return "";
  const markdown = convertHtmlToCleanMarkdown(input);
  const withoutTrackingNoise = canonicalizeUrlsInText(markdown);
  return withoutTrackingNoise
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, "")
        .replace(/^\s*[-*+•]\s+/, "")
        .replace(/^\s*\d+[.)]\s+/, "")
        .trim()
    )
    .join(" ")
    .replace(/[`*_]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function fingerprintPostingText(input?: string | null): string {
  const normalized = normalizePostingTextForComparison(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function textForExtraction(snapshot: PostingSnapshotInput): string {
  return convertHtmlToCleanMarkdown(snapshot.rawDescription ?? "");
}

function normalizedTerm(term: string): string {
  return term.replace(/\s+/g, " ").trim();
}

function uniqueTerms(list: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const raw of list ?? []) {
    const clean = normalizedTerm(raw);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    output.push(clean);
  }
  return output;
}

function requirementsFor(snapshot: PostingSnapshotInput): {
  requiredSkills: string[];
  preferredSkills: string[];
  domainTerms: string[];
} {
  const explicitRequired = uniqueTerms(
    snapshot.requiredSkills ?? snapshot.extractedRequirements?.requiredSkills
  );
  const explicitPreferred = uniqueTerms(
    snapshot.preferredSkills ?? snapshot.extractedRequirements?.preferredSkills
  );
  const explicitDomains = uniqueTerms(
    snapshot.domainTerms ?? snapshot.extractedRequirements?.domainTerms
  );
  if (explicitRequired.length || explicitPreferred.length || explicitDomains.length) {
    return {
      requiredSkills: explicitRequired,
      preferredSkills: explicitPreferred,
      domainTerms: explicitDomains,
    };
  }

  const parsed = parseJobDescription(textForExtraction(snapshot));
  return {
    requiredSkills: uniqueTerms(parsed.requiredSkills),
    preferredSkills: uniqueTerms(parsed.preferredSkills),
    domainTerms: uniqueTerms(parsed.domainTerms),
  };
}

function sameTerms(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const right = new Set(b.map((term) => term.toLowerCase()));
  return a.every((term) => right.has(term.toLowerCase()));
}

function compareTermLists(
  before: readonly string[],
  after: readonly string[],
  field: PostingChangeField,
  label: string
): PostingChange | null {
  if (sameTerms(before, after)) return null;
  const beforeKeys = new Set(before.map((term) => term.toLowerCase()));
  const afterKeys = new Set(after.map((term) => term.toLowerCase()));
  const removed = before.filter((term) => !afterKeys.has(term.toLowerCase()));
  const added = after.filter((term) => !beforeKeys.has(term.toLowerCase()));
  return {
    field,
    label,
    before: before.length ? before.join(", ") : "None listed",
    after: after.length ? after.join(", ") : "None listed",
    added,
    removed,
  };
}

function explicitLocation(snapshot: PostingSnapshotInput, text: string): string {
  const fromNotes = extractLocationFromNotes(snapshot.notes);
  if (fromNotes) return normalizeLocation(fromNotes);
  const line = text.match(/^\s*Location:\s*([^\n]+)$/im);
  return line?.[1] ? normalizeLocation(line[1]) : "";
}

type WorkModeSignal = "remote" | "hybrid" | "onsite" | "unknown";

function detectWorkModeSignal(text: string): WorkModeSignal {
  const lower = text.toLowerCase();
  const negatedRemote =
    /\b(?:not|no|non)[-\s]+remote\b/.test(lower) ||
    /\bno\s+longer\s+(?:remote|remote[-\s]eligible)\b/.test(lower) ||
    /\bremote(?:\s+(?:work|eligibility|option|arrangement))?\s+(?:is\s+)?no\s+longer\b/.test(lower) ||
    /\bremote\s+eligibility\s+(?:has\s+been\s+)?removed\b/.test(lower);
  const onsite = /\bon[-\s]?site\b|\bin[-\s]?person\b|\bin[-\s]?office\b/.test(lower);
  if (/\bhybrid\b/.test(lower)) return "hybrid";
  if (onsite || negatedRemote) return "onsite";
  if (/\bremote\b/.test(lower)) return "remote";
  return "unknown";
}

function workModeLabel(mode: WorkModeSignal): string {
  if (mode === "remote") return "Remote";
  if (mode === "hybrid") return "Hybrid";
  if (mode === "onsite") return "On-site";
  return "";
}

function locationSignal(snapshot: PostingSnapshotInput): string {
  const text = textForExtraction(snapshot);
  const location = explicitLocation(snapshot, text);
  const mode = detectWorkModeSignal(`${location}\n${text}`);
  const modeText = workModeLabel(mode);
  if (location && modeText) {
    return location.toLowerCase().includes(modeText.toLowerCase())
      ? location
      : `${location} · ${modeText}`;
  }
  return location || modeText;
}

function normalizeComparisonValue(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractPostingDeadline(text: string): string {
  const cleanText = convertHtmlToCleanMarkdown(text);
  const patterns = [
    /\bapply\s+(?:by|before|no\s+later\s+than)\s*[:\-]?\s*([^\n.;|]+)/i,
    /\bapplications?\s+(?:are\s+)?due\s+(?:by|before|on)?\s*[:\-]?\s*([^\n.;|]+)/i,
    /\b(?:application\s+)?deadline\s*(?:is|:)?\s*([^\n.;|]+)/i,
    /\b(?:applications?\s*)?(?:close|closes|closing)\s+(?:on|by|before)?\s*[:\-]?\s*([^\n.;|]+)/i,
    /\bclosing\s+date\s*[:\-]?\s*([^\n.;|]+)/i,
  ];
  for (const pattern of patterns) {
    const match = cleanText.match(pattern);
    const value = match?.[1]?.replace(/\s+/g, " ").trim();
    if (value) return value.length > 90 ? `${value.slice(0, 87)}…` : value;
  }
  return "";
}

export function hasReliableClosureMarker(text?: string | null): boolean {
  if (!text) return false;
  return CLOSED_LISTING_PATTERNS.some((pattern) => pattern.test(text));
}

export function classifyPostingAvailability(input: {
  availabilityState?: PostingAvailabilityState | null;
  statusCode?: number | null;
  failureCode?: string | null;
  rawDescription?: string | null;
  closedEvidence?: boolean | null;
}): PostingAvailabilityState {
  if (input.availabilityState && AVAILABILITY_STATES.has(input.availabilityState)) {
    return input.availabilityState;
  }
  if (
    input.statusCode === 410 ||
    input.closedEvidence === true ||
    hasReliableClosureMarker(input.rawDescription)
  ) {
    return "closed";
  }
  const failure = (input.failureCode ?? "").toLowerCase();
  if (failure === "timeout" || failure === "fetch_timeout") return "timeout";
  if (input.statusCode === 429 || failure === "rate_limited" || failure === "http_429") {
    return "rate_limited";
  }
  if ((input.statusCode ?? 0) >= 400 || failure) return "unavailable";
  return "available";
}

function compareScalar(
  field: PostingChangeField,
  label: string,
  beforeRaw: string,
  afterRaw: string,
  emptyLabel = "Not stated"
): PostingChange | null {
  if (normalizeComparisonValue(beforeRaw) === normalizeComparisonValue(afterRaw)) {
    return null;
  }
  return {
    field,
    label,
    before: beforeRaw || emptyLabel,
    after: afterRaw || emptyLabel,
  };
}

/**
 * Compares two posting snapshots after markup, whitespace, case, markdown, and
 * tracking-URL normalization. Transient availability states are deliberately
 * non-destructive: they never produce content diffs and preserve the previous
 * successful check timestamp supplied by the caller.
 */
export function detectPostingChanges(
  baseline: PostingSnapshotInput,
  candidate: PostingSnapshotInput,
  options: {
    checkedAt?: Date | string;
    previousLastSuccessfulCheckAt?: Date | string | null;
    availabilityState?: PostingAvailabilityState;
  } = {}
): PostingChangeDetectionResult {
  const checkedAtValue = options.checkedAt ?? new Date();
  const checkedAt = checkedAtValue instanceof Date
    ? checkedAtValue.toISOString()
    : new Date(checkedAtValue).toISOString();
  const previousValue = options.previousLastSuccessfulCheckAt;
  const previousLastSuccessfulCheckAt = previousValue
    ? previousValue instanceof Date
      ? previousValue.toISOString()
      : new Date(previousValue).toISOString()
    : null;
  const availabilityState =
    options.availabilityState ?? classifyPostingAvailability(candidate);

  if (isTransientPostingAvailability(availabilityState)) {
    return {
      hasMeaningfulChange: false,
      changes: [],
      availabilityState,
      lastSuccessfulCheckAt: previousLastSuccessfulCheckAt,
    };
  }

  const changes: PostingChange[] = [];

  // Compare normalized/extracted semantic fields rather than raw markup. Markup-only,
  // whitespace-only, and tracking-URL-only differences normalize to the same values
  // and therefore produce no warning, while notes-only salary/location updates still compare.
  if (availabilityState !== "closed") {
    const beforeReqs = requirementsFor(baseline);
    const afterReqs = requirementsFor(candidate);
    const requiredChange = compareTermLists(
      beforeReqs.requiredSkills,
      afterReqs.requiredSkills,
      "requiredSkills",
      "Required skills"
    );
    if (requiredChange) changes.push(requiredChange);

    const preferredChange = compareTermLists(
      beforeReqs.preferredSkills,
      afterReqs.preferredSkills,
      "preferredSkills",
      "Preferred skills"
    );
    if (preferredChange) changes.push(preferredChange);

    const beforeCompensation =
      extractSalaryFromNotes(baseline.notes, textForExtraction(baseline)) ?? "";
    const afterCompensation =
      extractSalaryFromNotes(candidate.notes, textForExtraction(candidate)) ?? "";
    const compensationChange = compareScalar(
      "compensation",
      "Compensation",
      beforeCompensation,
      afterCompensation
    );
    if (compensationChange) changes.push(compensationChange);

    const locationChange = compareScalar(
      "location",
      "Location / remote eligibility",
      locationSignal(baseline),
      locationSignal(candidate)
    );
    if (locationChange) changes.push(locationChange);

    const deadlineChange = compareScalar(
      "deadline",
      "Application deadline",
      extractPostingDeadline(baseline.rawDescription ?? ""),
      extractPostingDeadline(candidate.rawDescription ?? "")
    );
    if (deadlineChange) changes.push(deadlineChange);
  }

  const beforeAvailability = baseline.availabilityState ?? "available";
  if (beforeAvailability !== availabilityState) {
    changes.push({
      field: "availability",
      label: "Posting availability",
      before: beforeAvailability,
      after: availabilityState,
    });
  }

  return {
    hasMeaningfulChange: changes.length > 0,
    changes,
    availabilityState,
    lastSuccessfulCheckAt: checkedAt,
  };
}

function splitNotes(notes?: string | null): string[] {
  return (notes ?? "")
    .split(/\s*\|\s*|\r?\n/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/**
 * Rebuilds structured posting metadata for an accepted viewer-scoped working
 * copy while preserving unrecognized/user-authored note segments verbatim.
 */
export function mergePostingNotesForWorkingCopy(
  existingNotes: string | null | undefined,
  candidate: PostingSnapshotInput
): string | null {
  const preserved = splitNotes(existingNotes).filter(
    (segment) => !/^location\s*:/i.test(segment) && !/^salary\s*:/i.test(segment)
  );
  const location = explicitLocation(candidate, textForExtraction(candidate));
  const salary = extractSalaryFromNotes(null, textForExtraction(candidate));
  const generated: string[] = [];
  if (location) generated.push(`Location: ${location}`);
  if (salary) generated.push(`Salary: ${salary}`);
  const merged = [...generated, ...preserved].join(" | ");
  return merged || null;
}

export function buildPostingWorkingCopySnapshot(input: {
  rawDescription: string;
  existingNotes?: string | null;
}): PostingWorkingCopySnapshot {
  const extractedRequirements = parseJobDescription(input.rawDescription);
  return {
    rawDescription: input.rawDescription,
    notes: mergePostingNotesForWorkingCopy(input.existingNotes, {
      rawDescription: input.rawDescription,
    }),
    extractedRequirements,
    salaryLabel: extractSalaryFromNotes(null, input.rawDescription),
    contentFingerprint: fingerprintPostingText(input.rawDescription),
  };
}

function readJsonObject(key: string): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  try {
    const raw = workspaceStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function writeJsonObject(key: string, value: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  workspaceStorage.setItem(key, JSON.stringify(value));
}

function validRequirements(value: unknown): value is JobRequirements {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return ["requiredSkills", "preferredSkills", "domainTerms"].every((key) =>
    Array.isArray(record[key]) && record[key].every((item) => typeof item === "string")
  );
}

function validSnapshot(value: unknown): value is PostingWorkingCopySnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.rawDescription === "string" &&
    (typeof record.notes === "string" || record.notes === null) &&
    validRequirements(record.extractedRequirements) &&
    (typeof record.salaryLabel === "string" || record.salaryLabel === null) &&
    typeof record.contentFingerprint === "string"
  );
}

function validChanges(value: unknown): value is PostingChange[] {
  return Array.isArray(value) && value.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const record = item as Record<string, unknown>;
    return (
      typeof record.field === "string" &&
      typeof record.label === "string" &&
      typeof record.before === "string" &&
      typeof record.after === "string"
    );
  });
}

export function readPostingWorkingCopy(jobId: string): StoredPostingWorkingCopy | null {
  const entry = readJsonObject(POSTING_WORKING_COPY_STORAGE_KEY)[jobId];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const record = entry as Record<string, unknown>;
  if (
    record.jobId !== jobId ||
    typeof record.sourceFingerprint !== "string" ||
    typeof record.updatedAt !== "string" ||
    !validSnapshot(record)
  ) {
    return null;
  }
  return record as unknown as StoredPostingWorkingCopy;
}

export function writePostingWorkingCopy(
  jobId: string,
  snapshot: PostingWorkingCopySnapshot,
  sourceFingerprint: string,
  updatedAt = new Date().toISOString()
): StoredPostingWorkingCopy {
  const copy: StoredPostingWorkingCopy = {
    ...snapshot,
    jobId,
    sourceFingerprint,
    updatedAt,
  };
  const all = readJsonObject(POSTING_WORKING_COPY_STORAGE_KEY);
  all[jobId] = copy;
  writeJsonObject(POSTING_WORKING_COPY_STORAGE_KEY, all);
  return copy;
}

export function applyPostingWorkingCopyToJob<T extends {
  id: string;
  rawDescription?: string | null;
  notes?: string | null;
  extractedRequirements?: unknown;
  salaryLabel?: string | null;
  isPlaceholder?: boolean;
  hasFullDescription?: boolean;
}>(job: T): T {
  const copy = readPostingWorkingCopy(job.id);
  if (!copy || typeof job.rawDescription !== "string") return job;
  if (fingerprintPostingText(job.rawDescription) !== copy.sourceFingerprint) return job;
  return {
    ...job,
    rawDescription: copy.rawDescription,
    notes: copy.notes,
    extractedRequirements: copy.extractedRequirements,
    salaryLabel: copy.salaryLabel,
    isPlaceholder: false,
    hasFullDescription: true,
  };
}

export function readPostingChangeReview(jobId: string): StoredPostingChangeReview | null {
  const entry = readJsonObject(POSTING_CHANGE_REVIEW_STORAGE_KEY)[jobId];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const record = entry as Record<string, unknown>;
  const status = record.status;
  const availabilityState = record.availabilityState;
  if (
    record.jobId !== jobId ||
    (status !== "pending" && status !== "declined" && status !== "check") ||
    typeof record.baselineFingerprint !== "string" ||
    (typeof record.candidateFingerprint !== "string" && record.candidateFingerprint !== null) ||
    typeof record.detectedAt !== "string" ||
    typeof availabilityState !== "string" ||
    !AVAILABILITY_STATES.has(availabilityState as PostingAvailabilityState) ||
    (typeof record.lastSuccessfulCheckAt !== "string" && record.lastSuccessfulCheckAt !== null) ||
    !validChanges(record.changes) ||
    (record.candidate !== null && !validSnapshot(record.candidate))
  ) {
    return null;
  }
  return record as unknown as StoredPostingChangeReview;
}

export function writePostingChangeReview(
  review: StoredPostingChangeReview
): void {
  const all = readJsonObject(POSTING_CHANGE_REVIEW_STORAGE_KEY);
  all[review.jobId] = review;
  writeJsonObject(POSTING_CHANGE_REVIEW_STORAGE_KEY, all);
}

export function clearPostingChangeReview(jobId: string): void {
  const all = readJsonObject(POSTING_CHANGE_REVIEW_STORAGE_KEY);
  if (!Object.prototype.hasOwnProperty.call(all, jobId)) return;
  delete all[jobId];
  writeJsonObject(POSTING_CHANGE_REVIEW_STORAGE_KEY, all);
}
