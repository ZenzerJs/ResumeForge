import { workspaceStorage } from "@/lib/workspace-storage";

export type PracticeOutcome = "independent" | "with_hints" | "retry";
export type PracticeConfidence = 1 | 2 | 3;
export type PracticeAidKind = "hint" | "solution";

export interface PracticeAttemptRecord {
  problemId: string;
  outcome: PracticeOutcome;
  confidence: PracticeConfidence;
  usedHints: boolean;
  targetJobIds: string[];
  recordedAt: string;
  nextReviewAt: string;
}

export interface PracticeAidViewRecord {
  problemId: string;
  kind: PracticeAidKind;
  openedAt: string;
}

export interface PracticeTimerRecord {
  problemId: string;
  language: string;
  elapsedMs: number;
  running: boolean;
  startedAt: string | null;
  updatedAt: string;
}

export type PracticeAttemptStore = Record<string, PracticeAttemptRecord[]>;
export type PracticeAttemptSource = PracticeAttemptRecord[] | PracticeAttemptStore;

const ATTEMPT_STORAGE_KEY = "resumeforge_practice_attempts_v1";
const AID_VIEW_STORAGE_KEY = "resumeforge_practice_aid_views_v1";
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Spaced-review policy: independent solves are reviewed after 7 days, solves
 * with hints after 3 days, and retries after 1 day. Review ordering puts
 * retry-marked problems first, then due independent/hinted solves, then
 * unattempted problems, and finally problems whose review date is still ahead.
 */
export const PRACTICE_REVIEW_INTERVAL_DAYS: Record<PracticeOutcome, number> = {
  independent: 7,
  with_hints: 3,
  retry: 1,
};

function readStoredItem(key: string): string | null {
  try {
    return workspaceStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredItem(key: string, value: string): void {
  try {
    workspaceStorage.setItem(key, value);
  } catch {
    return;
  }
}

function removeStoredItem(key: string): void {
  try {
    workspaceStorage.removeItem(key);
  } catch {
    return;
  }
}

function readJsonObject(key: string): Record<string, unknown> {
  const raw = readStoredItem(key);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function validIso(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function toIso(now: Date | string): string {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new Error("Practice progression clock must be a valid date");
  return date.toISOString();
}

function normalizeProblemId(problemId: string): string {
  const normalized = problemId.trim();
  if (!normalized) throw new Error("Practice progression requires a non-empty problemId");
  return normalized;
}

function normalizeTargetJobIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function validOutcome(value: unknown): value is PracticeOutcome {
  return value === "independent" || value === "with_hints" || value === "retry";
}

function validConfidence(value: unknown): value is PracticeConfidence {
  return value === 1 || value === 2 || value === 3;
}

function normalizeAttempt(value: unknown): PracticeAttemptRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.problemId !== "string" ||
    !row.problemId.trim() ||
    !validOutcome(row.outcome) ||
    !validConfidence(row.confidence) ||
    typeof row.usedHints !== "boolean" ||
    !validIso(row.recordedAt) ||
    !validIso(row.nextReviewAt)
  ) {
    return null;
  }
  return {
    problemId: row.problemId,
    outcome: row.outcome,
    confidence: row.confidence,
    usedHints: row.usedHints,
    targetJobIds: normalizeTargetJobIds(row.targetJobIds),
    recordedAt: row.recordedAt,
    nextReviewAt: row.nextReviewAt,
  };
}

function normalizeAidView(value: unknown): PracticeAidViewRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.problemId !== "string" ||
    !row.problemId.trim() ||
    (row.kind !== "hint" && row.kind !== "solution") ||
    !validIso(row.openedAt)
  ) {
    return null;
  }
  return {
    problemId: row.problemId,
    kind: row.kind,
    openedAt: row.openedAt,
  };
}

export function computeNextReviewAt(outcome: PracticeOutcome, now: Date | string = new Date()): string {
  const start = toIso(now);
  return new Date(Date.parse(start) + PRACTICE_REVIEW_INTERVAL_DAYS[outcome] * DAY_MS).toISOString();
}

export function readAttemptRecordMap(): PracticeAttemptStore {
  const raw = readJsonObject(ATTEMPT_STORAGE_KEY);
  const store: PracticeAttemptStore = {};
  for (const [problemId, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) continue;
    const attempts = value
      .map(normalizeAttempt)
      .filter((attempt): attempt is PracticeAttemptRecord => Boolean(attempt));
    if (attempts.length > 0) store[problemId] = attempts;
  }
  return store;
}

function writeAttemptRecordMap(store: PracticeAttemptStore): void {
  writeStoredItem(ATTEMPT_STORAGE_KEY, JSON.stringify(store));
}

export function flattenAttemptRecords(records: PracticeAttemptSource): PracticeAttemptRecord[] {
  if (Array.isArray(records)) {
    return records
      .map(normalizeAttempt)
      .filter((attempt): attempt is PracticeAttemptRecord => Boolean(attempt));
  }
  return Object.values(records).flat();
}

export function listAttemptHistory(problemId?: string): PracticeAttemptRecord[] {
  const store = readAttemptRecordMap();
  if (problemId) return [...(store[problemId] ?? [])];
  return flattenAttemptRecords(store).sort((a, b) => {
    const byTime = Date.parse(a.recordedAt) - Date.parse(b.recordedAt);
    return byTime || a.problemId.localeCompare(b.problemId);
  });
}

export function recordAttempt(
  problemId: string,
  input: {
    outcome: PracticeOutcome;
    confidence: PracticeConfidence;
    usedHints?: boolean;
    targetJobIds?: string[];
  },
  now: Date | string = new Date(),
): PracticeAttemptRecord {
  const id = normalizeProblemId(problemId);
  if (!validOutcome(input.outcome)) throw new Error("Practice outcome must be independent, with_hints, or retry");
  if (!validConfidence(input.confidence)) throw new Error("Practice confidence must be 1, 2, or 3");
  const recordedAt = toIso(now);
  const record: PracticeAttemptRecord = {
    problemId: id,
    outcome: input.outcome,
    confidence: input.confidence,
    usedHints: input.outcome === "with_hints" ? true : Boolean(input.usedHints),
    targetJobIds: normalizeTargetJobIds(input.targetJobIds ?? []),
    recordedAt,
    nextReviewAt: computeNextReviewAt(input.outcome, recordedAt),
  };
  const store = readAttemptRecordMap();
  store[id] = [...(store[id] ?? []), record];
  writeAttemptRecordMap(store);
  return record;
}

export function getLatestAttempts(
  records: PracticeAttemptSource = listAttemptHistory(),
): Record<string, PracticeAttemptRecord> {
  const latest: Record<string, PracticeAttemptRecord> = {};
  for (const record of flattenAttemptRecords(records)) {
    const current = latest[record.problemId];
    if (!current || Date.parse(record.recordedAt) >= Date.parse(current.recordedAt)) {
      latest[record.problemId] = record;
    }
  }
  return latest;
}

export function getLatestAttemptForProblem(
  problemId: string,
  records: PracticeAttemptSource = listAttemptHistory(),
): PracticeAttemptRecord | null {
  return getLatestAttempts(records)[problemId] ?? null;
}

export function isSolvedAttempt(record: PracticeAttemptRecord | null | undefined): boolean {
  return record?.outcome === "independent" || record?.outcome === "with_hints";
}

export function getUniqueSolvedCount(
  records: PracticeAttemptSource = listAttemptHistory(),
): number {
  return Object.values(getLatestAttempts(records)).filter(isSolvedAttempt).length;
}

export function getTargetProblemLinks(
  records: PracticeAttemptSource = listAttemptHistory(),
): Record<string, string[]> {
  const links = new Map<string, Set<string>>();
  for (const record of flattenAttemptRecords(records)) {
    for (const targetJobId of record.targetJobIds) {
      const existing = links.get(targetJobId) ?? new Set<string>();
      existing.add(record.problemId);
      links.set(targetJobId, existing);
    }
  }
  return Object.fromEntries(
    Array.from(links.entries()).map(([targetJobId, problemIds]) => [
      targetJobId,
      Array.from(problemIds).sort(),
    ]),
  );
}

export function getPracticeProgressSummary(
  records: PracticeAttemptSource = listAttemptHistory(),
): { solvedCount: number; targetProblemLinks: Record<string, string[]> } {
  return {
    solvedCount: getUniqueSolvedCount(records),
    targetProblemLinks: getTargetProblemLinks(records),
  };
}

export function resetAttemptHistory(problemId?: string): void {
  if (!problemId) {
    writeAttemptRecordMap({});
    return;
  }
  const id = normalizeProblemId(problemId);
  const store = readAttemptRecordMap();
  delete store[id];
  writeAttemptRecordMap(store);
}

function readAidViewMap(): Record<string, PracticeAidViewRecord[]> {
  const raw = readJsonObject(AID_VIEW_STORAGE_KEY);
  const store: Record<string, PracticeAidViewRecord[]> = {};
  for (const [problemId, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) continue;
    const views = value
      .map(normalizeAidView)
      .filter((view): view is PracticeAidViewRecord => Boolean(view));
    if (views.length > 0) store[problemId] = views;
  }
  return store;
}

function recordAidOpened(
  problemId: string,
  kind: PracticeAidKind,
  now: Date | string,
): PracticeAidViewRecord {
  const id = normalizeProblemId(problemId);
  const record: PracticeAidViewRecord = {
    problemId: id,
    kind,
    openedAt: toIso(now),
  };
  const store = readAidViewMap();
  store[id] = [...(store[id] ?? []), record];
  writeStoredItem(AID_VIEW_STORAGE_KEY, JSON.stringify(store));
  return record;
}

/**
 * Records only that a solution was opened. This deliberately does not create
 * or mutate an attempt, so viewing a solution can never mark a problem solved.
 */
export function recordSolutionOpened(
  problemId: string,
  options: { now?: Date | string; kind?: PracticeAidKind } | Date | string = {},
): PracticeAidViewRecord {
  const normalized = options instanceof Date || typeof options === "string"
    ? { now: options, kind: "solution" as const }
    : options;
  return recordAidOpened(problemId, normalized.kind ?? "solution", normalized.now ?? new Date());
}

export function recordHintOpened(
  problemId: string,
  now: Date | string = new Date(),
): PracticeAidViewRecord {
  return recordAidOpened(problemId, "hint", now);
}

export function listAidViews(problemId?: string): PracticeAidViewRecord[] {
  const store = readAidViewMap();
  if (problemId) return [...(store[problemId] ?? [])];
  return Object.values(store).flat().sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt));
}

export function hasUsedPracticeAid(problemId: string): boolean {
  return listAidViews(problemId).length > 0;
}

export function practiceDraftKey(problemId: string, language: string): string {
  return `resumeforge_dsa_draft_v1:${problemId}:${language}`;
}

export function readDraft(problemId: string, language: string, starterCode = ""): string {
  return readStoredItem(practiceDraftKey(problemId, language)) ?? starterCode;
}

export function saveDraft(problemId: string, language: string, code: string | null): void {
  const key = practiceDraftKey(problemId, language);
  if (code === null) {
    removeStoredItem(key);
    return;
  }
  writeStoredItem(key, code);
}

/** Removes only the code draft. Attempt records and review history are untouched. */
export function resetDraft(problemId: string, language: string): void {
  saveDraft(problemId, language, null);
}

export function practiceTimerKey(problemId: string, language: string): string {
  return `resumeforge_practice_timer_v1:${problemId}:${language}`;
}

function normalizeTimer(value: unknown): PracticeTimerRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.problemId !== "string" ||
    typeof row.language !== "string" ||
    typeof row.elapsedMs !== "number" ||
    !Number.isFinite(row.elapsedMs) ||
    row.elapsedMs < 0 ||
    typeof row.running !== "boolean" ||
    (row.startedAt !== null && !validIso(row.startedAt)) ||
    !validIso(row.updatedAt)
  ) {
    return null;
  }
  return {
    problemId: row.problemId,
    language: row.language,
    elapsedMs: row.elapsedMs,
    running: row.running,
    startedAt: row.startedAt as string | null,
    updatedAt: row.updatedAt,
  };
}

export function readTimer(problemId: string, language: string): PracticeTimerRecord | null {
  const raw = readStoredItem(practiceTimerKey(problemId, language));
  if (!raw) return null;
  try {
    return normalizeTimer(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeTimer(timer: PracticeTimerRecord): PracticeTimerRecord {
  writeStoredItem(practiceTimerKey(timer.problemId, timer.language), JSON.stringify(timer));
  return timer;
}

export function getTimerElapsedMs(
  timer: PracticeTimerRecord | null,
  now: Date | string = new Date(),
): number {
  if (!timer) return 0;
  if (!timer.running || !timer.startedAt) return timer.elapsedMs;
  const nowMs = Date.parse(toIso(now));
  return timer.elapsedMs + Math.max(0, nowMs - Date.parse(timer.startedAt));
}

export function startTimer(
  problemId: string,
  language: string,
  now: Date | string = new Date(),
): PracticeTimerRecord {
  const existing = readTimer(problemId, language);
  if (existing?.running) return existing;
  const iso = toIso(now);
  return writeTimer({
    problemId,
    language,
    elapsedMs: existing?.elapsedMs ?? 0,
    running: true,
    startedAt: iso,
    updatedAt: iso,
  });
}

export function pauseTimer(
  problemId: string,
  language: string,
  now: Date | string = new Date(),
): PracticeTimerRecord {
  const existing = readTimer(problemId, language);
  const iso = toIso(now);
  if (!existing) {
    return writeTimer({
      problemId,
      language,
      elapsedMs: 0,
      running: false,
      startedAt: null,
      updatedAt: iso,
    });
  }
  if (!existing.running) return existing;
  return writeTimer({
    ...existing,
    elapsedMs: getTimerElapsedMs(existing, iso),
    running: false,
    startedAt: null,
    updatedAt: iso,
  });
}

export function resetTimer(problemId: string, language: string): void {
  removeStoredItem(practiceTimerKey(problemId, language));
}

export function formatPracticeTimer(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${String(hours).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

type ReviewProblem = string | {
  id?: string;
  slug?: string;
  problemId?: string;
};

function reviewProblemId(problem: ReviewProblem): string {
  if (typeof problem === "string") return problem;
  return problem.problemId ?? problem.slug ?? problem.id ?? "";
}

/**
 * Orders problems for review without mutating the input. Retry-marked problems
 * come first, then solved problems whose nextReviewAt is due, then unattempted
 * problems, then future review items. Within each group the earliest review
 * date wins and input order breaks ties.
 */
export function sortProblemsForReview<T extends ReviewProblem>(
  problems: readonly T[],
  records: PracticeAttemptSource,
  now: Date | string = new Date(),
): T[] {
  const latest = getLatestAttempts(records);
  const nowMs = Date.parse(toIso(now));
  return problems
    .map((problem, index) => {
      const record = latest[reviewProblemId(problem)] ?? null;
      const due = Boolean(record && Date.parse(record.nextReviewAt) <= nowMs);
      const rank = record?.outcome === "retry" ? 0 : record && due ? 1 : !record ? 2 : 3;
      return {
        problem,
        index,
        rank,
        reviewMs: record ? Date.parse(record.nextReviewAt) : Number.POSITIVE_INFINITY,
      };
    })
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.reviewMs !== b.reviewMs) return a.reviewMs - b.reviewMs;
      return a.index - b.index;
    })
    .map((entry) => entry.problem);
}
