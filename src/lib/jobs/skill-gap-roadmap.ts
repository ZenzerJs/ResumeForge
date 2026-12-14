import {
  DOMAIN_TERMS_DICTIONARY,
  ROLE_SKILLS,
  TECH_ALIASES,
  TECH_SKILLS_DICTIONARY,
} from "@/lib/jd-parser/dictionary";
import {
  extractApplyUrlFromNotes,
  extractPostingDateFromNotes,
} from "@/lib/ingestion/helpers";
import { reconcilePostingIdentity } from "@/lib/jobs/job-intelligence";
import { postingTime } from "@/lib/jobs/expiry";
import {
  hasUnverifiedMarker,
  matchSkillToken,
} from "@/lib/matching/matcher";

export type SkillGapTimeWindow = "all" | "7d" | "30d" | "90d";
export type SkillGapRoleFamily =
  | "all"
  | "frontend"
  | "backend"
  | "full-stack"
  | "data"
  | "ai-ml"
  | "devops"
  | "mobile"
  | "design"
  | "product"
  | "qa"
  | "security"
  | "other";

export interface SkillGapJobInput {
  id: string;
  company?: string | null;
  roleTitle?: string | null;
  notes?: string | null;
  applyUrl?: string | null;
  createdAt?: string | Date | null;
  postedDate?: string | null;
  extractedRequirements?: {
    requiredSkills?: readonly string[] | null;
    preferredSkills?: readonly string[] | null;
  } | string | null;
  requirements?: {
    requiredSkills?: readonly string[] | null;
    preferredSkills?: readonly string[] | null;
  } | string | null;
}

export interface SkillGapEvidenceInput {
  id: string;
  type?: string | null;
  title?: string | null;
  organization?: string | null;
  verifiedSummary?: string | null;
  tags?: readonly string[] | null;
  status?: string | null;
  bullets?: readonly {
    id?: string | null;
    text?: string | null;
    technologies?: readonly string[] | null;
    verified?: boolean | null;
  }[] | null;
}

export interface SkillGapContributingJob {
  id: string;
  company: string;
  roleTitle: string;
  postedDate: string | null;
}

export interface SkillGapCount {
  numerator: number;
  denominator: number;
  dateRange: {
    earliest: string | null;
    latest: string | null;
  };
  contributingJobs: SkillGapContributingJob[];
}

export type SkillGapCoverageState = "covered" | "planned-unverified" | "learning-need";

export interface SkillGapCoverage {
  state: SkillGapCoverageState;
  label: "Covered" | "Planned — unverified" | "Learning need";
  verifiedEvidence?: {
    id: string;
    title: string;
  };
  unverifiedEvidence?: {
    id: string;
    title: string;
  };
}

export interface SkillGapSkillRow {
  skill: string;
  required: SkillGapCount;
  preferred: SkillGapCount;
  coverage: SkillGapCoverage;
}

export interface SkillGapExclusion {
  jobId: string;
  company: string;
  roleTitle: string;
  reason: "no_extractable_skills";
  detail: string;
}

export interface SkillGapRoadmap {
  roleQuery: string;
  roleFamily: SkillGapRoleFamily;
  timeWindow: SkillGapTimeWindow;
  denominator: number;
  duplicateCount: number;
  excludedCount: number;
  exclusions: SkillGapExclusion[];
  dateRange: {
    earliest: string | null;
    latest: string | null;
  };
  eligibleJobs: SkillGapContributingJob[];
  skills: SkillGapSkillRow[];
}

export interface SkillGapRoadmapOptions {
  roleQuery?: string | null;
  roleFamily?: SkillGapRoleFamily | null;
  timeWindow?: SkillGapTimeWindow | null;
  now?: Date | string;
}

const DAY_MS = 86_400_000;
const TIME_WINDOW_DAYS: Record<Exclude<SkillGapTimeWindow, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

export const SKILL_GAP_ROLE_FAMILIES: readonly Exclude<SkillGapRoleFamily, "all">[] = [
  "frontend",
  "backend",
  "full-stack",
  "data",
  "ai-ml",
  "devops",
  "mobile",
  "design",
  "product",
  "qa",
  "security",
  "other",
];

export function isSkillGapTimeWindow(value: unknown): value is SkillGapTimeWindow {
  return value === "all" || value === "7d" || value === "30d" || value === "90d";
}

export function isSkillGapRoleFamily(value: unknown): value is SkillGapRoleFamily {
  return value === "all" || SKILL_GAP_ROLE_FAMILIES.includes(value as Exclude<SkillGapRoleFamily, "all">);
}

function normalizeLookupKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .replace(/\s+/g, " ");
}

const canonicalByLookupKey = new Map<string, string>();
const aliasPhrases: Array<{ phrase: string; canonical: string }> = [];

function registerSkillPhrase(phrase: string, canonical: string): void {
  const cleanPhrase = phrase.trim();
  const cleanCanonical = canonical.trim();
  if (!cleanPhrase || !cleanCanonical) return;
  canonicalByLookupKey.set(normalizeLookupKey(cleanPhrase), cleanCanonical);
  aliasPhrases.push({ phrase: cleanPhrase, canonical: cleanCanonical });
}

for (const skill of TECH_SKILLS_DICTIONARY) registerSkillPhrase(skill, skill);
for (const term of DOMAIN_TERMS_DICTIONARY) registerSkillPhrase(term, term);
for (const [alias, canonical] of Object.entries(TECH_ALIASES)) {
  registerSkillPhrase(alias, canonical);
}
for (const [canonical, aliases] of Object.entries(ROLE_SKILLS)) {
  registerSkillPhrase(canonical, canonical);
  for (const alias of aliases) registerSkillPhrase(alias, canonical);
}

export function normalizeSkillLabel(skill: string): string {
  const compact = skill.trim().replace(/\s+/g, " ");
  if (!compact) return "";
  return canonicalByLookupKey.get(normalizeLookupKey(compact)) ?? compact;
}

function canonicalSkillKey(skill: string): string {
  return normalizeLookupKey(normalizeSkillLabel(skill));
}

function uniqueCanonicalSkills(skills: readonly string[] | null | undefined): string[] {
  const byKey = new Map<string, string>();
  for (const raw of skills ?? []) {
    const canonical = normalizeSkillLabel(String(raw ?? ""));
    if (!canonical) continue;
    const key = canonicalSkillKey(canonical);
    if (!byKey.has(key)) byKey.set(key, canonical);
  }
  return Array.from(byKey.values());
}

function parseRequirements(input: SkillGapJobInput): {
  requiredSkills: string[];
  preferredSkills: string[];
} {
  let raw = input.extractedRequirements ?? input.requirements;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as NonNullable<typeof input.extractedRequirements>;
    } catch {
      raw = null;
    }
  }
  return {
    requiredSkills: uniqueCanonicalSkills(
      raw && typeof raw === "object" ? raw.requiredSkills ?? [] : []
    ),
    preferredSkills: uniqueCanonicalSkills(
      raw && typeof raw === "object" ? raw.preferredSkills ?? [] : []
    ),
  };
}

function jobLabel(job: SkillGapJobInput): { company: string; roleTitle: string } {
  return {
    company: job.company?.trim() || "Unknown company",
    roleTitle: job.roleTitle?.trim() || "Untitled role",
  };
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function effectivePostingTime(job: SkillGapJobInput, now: Date): number | null {
  const rawPosted = job.postedDate?.trim() || extractPostingDateFromNotes(job.notes) || null;
  const capturedAt = toValidDate(job.createdAt) ?? (rawPosted ? now : null);
  if (!rawPosted && !capturedAt) return null;
  return postingTime(rawPosted, capturedAt ?? now, now).getTime();
}

function isoDate(time: number | null): string | null {
  return time == null ? null : new Date(time).toISOString();
}

function representativeSkillCount(job: SkillGapJobInput): number {
  const reqs = parseRequirements(job);
  return new Set([...reqs.requiredSkills, ...reqs.preferredSkills].map(canonicalSkillKey)).size;
}

function chooseRepresentative(candidates: SkillGapJobInput[]): SkillGapJobInput {
  return candidates.reduce((best, candidate) => {
    const skillDelta = representativeSkillCount(candidate) - representativeSkillCount(best);
    if (skillDelta > 0) return candidate;
    if (skillDelta < 0) return best;
    const candidateTime = toValidDate(candidate.createdAt)?.getTime() ?? 0;
    const bestTime = toValidDate(best.createdAt)?.getTime() ?? 0;
    return candidateTime < bestTime ? candidate : best;
  }, candidates[0]!);
}

export function inferRoleFamily(roleTitle?: string | null): Exclude<SkillGapRoleFamily, "all"> {
  const title = (roleTitle ?? "").trim().toLowerCase();
  if (!title) return "other";
  if (/\b(product manager|product owner|program manager|project manager)\b/.test(title)) return "product";
  if (/\b(product designer|ux|user experience|user research|ui designer|visual designer)\b/.test(title)) return "design";
  if (/\b(full[-\s]?stack)\b/.test(title)) return "full-stack";
  if (/\b(front[-\s]?end|frontend|web developer|react|ui engineer)\b/.test(title)) return "frontend";
  if (/\b(back[-\s]?end|backend|server|api engineer)\b/.test(title)) return "backend";
  if (/\b(machine learning|ml\b|ai\b|artificial intelligence|llm|deep learning)\b/.test(title)) return "ai-ml";
  if (/\b(data engineer|data scientist|data analyst|analytics|business intelligence)\b/.test(title)) return "data";
  if (/\b(devops|site reliability|sre\b|platform engineer|infrastructure|cloud engineer)\b/.test(title)) return "devops";
  if (/\b(ios|android|mobile|react native)\b/.test(title)) return "mobile";
  if (/\b(qa\b|quality assurance|test engineer|sdet)\b/.test(title)) return "qa";
  if (/\b(security|appsec|infosec)\b/.test(title)) return "security";
  return "other";
}

function matchesRoleFilter(job: SkillGapJobInput, roleQuery: string, roleFamily: SkillGapRoleFamily): boolean {
  const family = inferRoleFamily(job.roleTitle);
  if (roleFamily !== "all" && family !== roleFamily) return false;
  const query = normalizeLookupKey(roleQuery);
  if (!query) return true;
  const haystack = normalizeLookupKey(`${job.roleTitle ?? ""} ${family} ${job.company ?? ""}`);
  return haystack.includes(query);
}

function matchesTimeWindow(postingTimeMs: number | null, timeWindow: SkillGapTimeWindow, now: Date): boolean {
  if (timeWindow === "all") return true;
  if (postingTimeMs == null) return false;
  return postingTimeMs >= now.getTime() - TIME_WINDOW_DAYS[timeWindow] * DAY_MS;
}

function emptyCount(denominator: number): SkillGapCount {
  return {
    numerator: 0,
    denominator,
    dateRange: { earliest: null, latest: null },
    contributingJobs: [],
  };
}

function itemHasUnverifiedMarker(item: SkillGapEvidenceInput): boolean {
  return (
    hasUnverifiedMarker(item.title) ||
    hasUnverifiedMarker(item.verifiedSummary) ||
    hasUnverifiedMarker(item.organization) ||
    (item.tags ?? []).some((tag) => hasUnverifiedMarker(tag))
  );
}

function canonicalTermMatches(term: string, skill: string): boolean {
  const clean = term.trim();
  if (!clean) return false;
  return canonicalSkillKey(clean) === canonicalSkillKey(skill) || matchSkillToken(clean, skill);
}

function freeTextMatchesSkill(text: string | null | undefined, skill: string): boolean {
  if (!text || !skill) return false;
  if (matchSkillToken(text, skill)) return true;
  const wantedKey = canonicalSkillKey(skill);
  for (const entry of aliasPhrases) {
    if (canonicalSkillKey(entry.canonical) !== wantedKey) continue;
    if (matchSkillToken(text, entry.phrase)) return true;
  }
  return false;
}

function evidenceMatchesSkill(
  item: SkillGapEvidenceInput,
  skill: string,
  mode: "verified" | "any"
): boolean {
  if (!item.id?.trim() || item.status === "archived") return false;
  const itemMarkedUnverified = itemHasUnverifiedMarker(item);
  if (mode === "verified" && (item.status !== "verified" || itemMarkedUnverified)) return false;

  for (const tag of item.tags ?? []) {
    if (canonicalTermMatches(tag, skill)) return true;
  }

  if (freeTextMatchesSkill(item.title, skill) || freeTextMatchesSkill(item.verifiedSummary, skill)) {
    return true;
  }

  for (const bullet of item.bullets ?? []) {
    const bulletMarkedUnverified = hasUnverifiedMarker(bullet.text);
    const bulletEligible =
      mode === "any" || (bullet.verified === true && !bulletMarkedUnverified);
    if (!bulletEligible) continue;
    for (const tech of bullet.technologies ?? []) {
      if (canonicalTermMatches(tech, skill)) return true;
    }
    if (freeTextMatchesSkill(bullet.text, skill)) return true;
  }

  return false;
}

function evidenceDisplay(item: SkillGapEvidenceInput): { id: string; title: string } {
  return {
    id: item.id,
    title: item.title?.trim() || "Untitled evidence",
  };
}

function coverageForSkill(skill: string, evidence: readonly SkillGapEvidenceInput[]): SkillGapCoverage {
  const verified = evidence.find((item) => evidenceMatchesSkill(item, skill, "verified"));
  if (verified) {
    return {
      state: "covered",
      label: "Covered",
      verifiedEvidence: evidenceDisplay(verified),
    };
  }

  const unverified = evidence.find((item) => evidenceMatchesSkill(item, skill, "any"));
  if (unverified) {
    return {
      state: "planned-unverified",
      label: "Planned — unverified",
      unverifiedEvidence: evidenceDisplay(unverified),
    };
  }

  return {
    state: "learning-need",
    label: "Learning need",
  };
}

export function buildSkillGapRoadmap(
  jobs: readonly SkillGapJobInput[],
  evidence: readonly SkillGapEvidenceInput[],
  options: SkillGapRoadmapOptions = {}
): SkillGapRoadmap {
  const now = toValidDate(options.now) ?? new Date();
  const roleQuery = options.roleQuery?.trim() ?? "";
  const roleFamily = options.roleFamily ?? "all";
  const timeWindow = options.timeWindow ?? "all";
  const usableJobs = jobs.filter((job) => job?.id?.trim());

  const reconciled = reconcilePostingIdentity(
    usableJobs.map((job) => ({
      id: job.id,
      applyUrl: job.applyUrl ?? extractApplyUrlFromNotes(job.notes),
      notes: job.notes,
      company: job.company,
      roleTitle: job.roleTitle,
    }))
  );
  const jobById = new Map(usableJobs.map((job) => [job.id, job]));
  const representatives: SkillGapJobInput[] = [];
  let duplicateCount = 0;

  for (const group of reconciled.mergedGroups) {
    const members = group.memberIds
      .map((id) => jobById.get(id))
      .filter((job): job is SkillGapJobInput => Boolean(job));
    if (members.length === 0) continue;
    duplicateCount += Math.max(0, members.length - 1);
    representatives.push(chooseRepresentative(members));
  }

  const eligible: Array<SkillGapContributingJob & { source: SkillGapJobInput; postingTimeMs: number | null }> = [];
  const exclusions: SkillGapExclusion[] = [];

  for (const job of representatives) {
    if (!matchesRoleFilter(job, roleQuery, roleFamily)) continue;
    const postingTimeMs = effectivePostingTime(job, now);
    if (!matchesTimeWindow(postingTimeMs, timeWindow, now)) continue;

    const requirements = parseRequirements(job);
    const hasRequired = requirements.requiredSkills.length > 0;
    const hasPreferred = requirements.preferredSkills.length > 0;
    const labels = jobLabel(job);
    if (!hasRequired && !hasPreferred) {
      exclusions.push({
        jobId: job.id,
        company: labels.company,
        roleTitle: labels.roleTitle,
        reason: "no_extractable_skills",
        detail: "No extractable required or preferred skills",
      });
      continue;
    }

    eligible.push({
      id: job.id,
      company: labels.company,
      roleTitle: labels.roleTitle,
      postedDate: isoDate(postingTimeMs),
      source: job,
      postingTimeMs,
    });
  }

  eligible.sort((a, b) => (b.postingTimeMs ?? 0) - (a.postingTimeMs ?? 0) || a.company.localeCompare(b.company));
  const denominator = eligible.length;
  const postingTimes = eligible.map((job) => job.postingTimeMs).filter((time): time is number => time != null);
  const earliest = postingTimes.length > 0 ? isoDate(Math.min(...postingTimes)) : null;
  const latest = postingTimes.length > 0 ? isoDate(Math.max(...postingTimes)) : null;
  const dateRange = { earliest, latest };

  interface Aggregate {
    skill: string;
    requiredJobs: typeof eligible;
    preferredJobs: typeof eligible;
  }
  const aggregates = new Map<string, Aggregate>();

  for (const job of eligible) {
    const requirements = parseRequirements(job.source);
    for (const rawSkill of requirements.requiredSkills) {
      const key = canonicalSkillKey(rawSkill);
      const aggregate = aggregates.get(key) ?? {
        skill: normalizeSkillLabel(rawSkill),
        requiredJobs: [],
        preferredJobs: [],
      };
      if (!aggregate.requiredJobs.some((entry) => entry.id === job.id)) aggregate.requiredJobs.push(job);
      aggregates.set(key, aggregate);
    }
    for (const rawSkill of requirements.preferredSkills) {
      const key = canonicalSkillKey(rawSkill);
      const aggregate = aggregates.get(key) ?? {
        skill: normalizeSkillLabel(rawSkill),
        requiredJobs: [],
        preferredJobs: [],
      };
      if (!aggregate.preferredJobs.some((entry) => entry.id === job.id)) aggregate.preferredJobs.push(job);
      aggregates.set(key, aggregate);
    }
  }

  function countFor(jobsForSkill: typeof eligible): SkillGapCount {
    const times = jobsForSkill.map((job) => job.postingTimeMs).filter((time): time is number => time != null);
    return {
      numerator: jobsForSkill.length,
      denominator,
      dateRange: {
        earliest: times.length > 0 ? isoDate(Math.min(...times)) : null,
        latest: times.length > 0 ? isoDate(Math.max(...times)) : null,
      },
      contributingJobs: jobsForSkill.map(({ source: _source, postingTimeMs: _time, ...job }) => job),
    };
  }

  const skills = Array.from(aggregates.values())
    .map((aggregate) => ({
      skill: aggregate.skill,
      required: aggregate.requiredJobs.length > 0 ? countFor(aggregate.requiredJobs) : emptyCount(denominator),
      preferred: aggregate.preferredJobs.length > 0 ? countFor(aggregate.preferredJobs) : emptyCount(denominator),
      coverage: coverageForSkill(aggregate.skill, evidence),
    }))
    .sort(
      (a, b) =>
        b.required.numerator - a.required.numerator ||
        b.preferred.numerator - a.preferred.numerator ||
        a.skill.localeCompare(b.skill)
    );

  return {
    roleQuery,
    roleFamily,
    timeWindow,
    denominator,
    duplicateCount,
    excludedCount: exclusions.length,
    exclusions,
    dateRange,
    eligibleJobs: eligible.map(({ source: _source, postingTimeMs: _time, ...job }) => job),
    skills,
  };
}
