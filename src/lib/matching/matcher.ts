import { JobRequirements } from "@/lib/jd-parser/types";

export interface BulletWithTags {
  id: string;
  text: string;
  technologies: string[];
  roleAffinity: string[];
  verified: boolean;
  orderIndex?: number;
}

export interface EvidenceItemWithBullets {
  id: string;
  type: string;
  title: string;
  organization?: string | null;
  dates?: string | null;
  verifiedSummary: string;
  tags: string[];
  status: string; // verified | draft | archived
  bullets: BulletWithTags[];
}

export interface MatchedBullet {
  id: string;
  text: string;
  technologies: string[];
  verified: boolean;
  matchedRequirements: string[];
}

export interface RankedEvidenceMatch {
  id: string;
  title: string;
  type: string;
  organization: string | null;
  dates: string | null;
  status: string;
  isDraft: boolean;
  verifiedSummary: string;
  tags: string[];
  score: number;
  matchPercentage: number;
  matchedRequirements: string[];
  matchedBullets: MatchedBullet[];
}

export interface MatchEvidenceOptions {
  /**
   * When true, includes draft items and unverified bullets (still excluding archived items).
   * Defaults to false so verified match scoring never leaks draft or unverified evidence.
   */
  includeDrafts?: boolean;
}

const UNVERIFIED_MARKER_RE = /\[\s*(?:UNVERIFIED|PLANNED)\b[^\]]*\]/i;

export function hasUnverifiedMarker(text: string | null | undefined): boolean {
  if (!text || !text.includes("[")) return false;
  return UNVERIFIED_MARKER_RE.test(text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SKILL_REGEX_CACHE = new Map<string, RegExp>();
const MAX_SKILL_REGEX_CACHE = 2000;

function getSkillTokenRegex(trimmed: string): RegExp {
  const cacheKey = trimmed.toLowerCase();
  const cached = SKILL_REGEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const escaped = escapeRegExp(trimmed).replace(/\s+/g, "\\s+");
  const startsWithDot = trimmed.startsWith(".");
  const isSingleChar = trimmed.length === 1;

  const leftBoundary = startsWithDot
    ? "(?<![A-Za-z0-9_])"
    : isSingleChar
      ? "(?<![A-Za-z0-9_.-])"
      : "(?<![A-Za-z0-9_.])";

  const rightBoundary = isSingleChar
    ? "(?![A-Za-z0-9_+#&-])"
    : "(?![A-Za-z0-9_+#])";

  const regex = new RegExp(`${leftBoundary}${escaped}${rightBoundary}`, "i");
  if (SKILL_REGEX_CACHE.size >= MAX_SKILL_REGEX_CACHE) {
    const oldestKey = SKILL_REGEX_CACHE.keys().next().value;
    if (oldestKey !== undefined) SKILL_REGEX_CACHE.delete(oldestKey);
  }
  SKILL_REGEX_CACHE.set(cacheKey, regex);
  return regex;
}

/**
 * Boundary-aware skill token matcher.
 * Prevents short tokens (Go, C, R, AI, SQL) from matching inside unrelated words
 * (algorithm, cargo, sqlite, postgresql, react) while handling C++, C#, .NET, Node.js, Next.js.
 */
export function matchSkillToken(
  text: string | null | undefined,
  skill: string
): boolean {
  if (!text || !skill) return false;
  const trimmed = skill.trim();
  if (!trimmed) return false;

  return getSkillTokenRegex(trimmed).test(text);
}

interface RequirementEntry {
  label: string;
  key: string;
  weight: number;
  regex: RegExp;
}

interface CombinedRequirementMatcher {
  entries: RequirementEntry[];
  /** Combined global regexes (at most 3 boundary classes) for single-pass text scanning */
  combinedRegexes: Array<{ regex: RegExp; keyToEntry: Map<string, RequirementEntry> }>;
  /** Requirements checked separately so a consuming match cannot hide another. */
  overlapFallback: RequirementEntry[];
}

const COMBINED_MATCHER_CACHE = new Map<string, CombinedRequirementMatcher>();
const MAX_COMBINED_MATCHER_CACHE = 200;

function buildCombinedRequirementMatcher(entries: RequirementEntry[]): CombinedRequirementMatcher {
  if (entries.length <= 3) {
    return { entries, combinedRegexes: [], overlapFallback: entries };
  }

  // Compiled entries retain display labels, which must match this request's labels.
  const cacheKey = JSON.stringify(entries.map((entry) => entry.label));
  const cached = COMBINED_MATCHER_CACHE.get(cacheKey);
  if (cached) return cached;

  // Group by boundary class so combined alternation preserves exact matchSkillToken boundaries
  const groups: Record<"dot" | "single" | "normal", RequirementEntry[]> = {
    dot: [],
    single: [],
    normal: [],
  };
  for (const e of entries) {
    if (e.label.startsWith(".")) groups.dot.push(e);
    else if (e.label.length === 1) groups.single.push(e);
    else groups.normal.push(e);
  }

  const combinedRegexes: Array<{ regex: RegExp; keyToEntry: Map<string, RequirementEntry> }> = [];
  const overlapFallback: RequirementEntry[] = [];

  const compileGroup = (
    list: RequirementEntry[],
    leftBoundary: string,
    rightBoundary: string
  ) => {
    if (list.length === 0) return;
    // Sort longest-first so multi-word/extended tokens match before shorter prefixes
    const sorted = [...list].sort((a, b) => b.key.length - a.key.length);
    const keyToEntry = new Map<string, RequirementEntry>();
    const patterns: string[] = [];

    // A consuming alternation misses "learning engineer" after it consumes
    // "machine learning". All our boundaries forbid an adjacent ASCII word
    // character, so another term can only start at an interior token boundary.
    const firstTokens = new Set(sorted.map(({ key }) => /^\w+/.exec(key)?.[0] ?? key[0]));
    for (let i = 0; i < sorted.length; i++) {
      const entry = sorted[i]!;
      // Non-ASCII literals and irregular whitespace use their own exact
      // case-insensitive regex rather than assumptions about case folding.
      const mayHideStart = /[^ -~]| {2}/.test(entry.key) ||
        Array.from(entry.key.matchAll(/\w+|[^\s]/g)).some(({ 0: token, index }) =>
          index > 0 && !/\w/.test(entry.key[index - 1]) && firstTokens.has(token)
        );
      if (mayHideStart) {
        overlapFallback.push(entry);
        continue;
      }
      // Check if this key is a substring of any longer key in the same group;
      // if so, also keep it in overlapFallback so consuming the longer match never hides it.
      let isSubOfLonger = false;
      for (let j = 0; j < i; j++) {
        if (sorted[j]!.key.includes(entry.key)) {
          isSubOfLonger = true;
          break;
        }
      }
      if (isSubOfLonger) {
        overlapFallback.push(entry);
      } else {
        keyToEntry.set(entry.key, entry);
        patterns.push(escapeRegExp(entry.label).replace(/\s+/g, "\\s+"));
      }
    }

    if (patterns.length > 0) {
      const regex = new RegExp(
        `${leftBoundary}(?:${patterns.join("|")})${rightBoundary}`,
        "gi"
      );
      combinedRegexes.push({ regex, keyToEntry });
    }
  };

  compileGroup(groups.normal, "(?<![A-Za-z0-9_.])", "(?![A-Za-z0-9_+#])");
  compileGroup(groups.dot, "(?<![A-Za-z0-9_])", "(?![A-Za-z0-9_+#])");
  compileGroup(groups.single, "(?<![A-Za-z0-9_.-])", "(?![A-Za-z0-9_+#&-])");

  const result: CombinedRequirementMatcher = { entries, combinedRegexes, overlapFallback };
  if (COMBINED_MATCHER_CACHE.size >= MAX_COMBINED_MATCHER_CACHE) {
    const oldest = COMBINED_MATCHER_CACHE.keys().next().value;
    if (oldest !== undefined) COMBINED_MATCHER_CACHE.delete(oldest);
  }
  COMBINED_MATCHER_CACHE.set(cacheKey, result);
  return result;
}

const COMPOUND_TAG_RE = /[\s/,;()&|.+-]/;

function scanTextForRequirements(
  text: string | null | undefined,
  matcher: CombinedRequirementMatcher,
  outLabels: Set<string>,
  alsoRecord?: Set<string>
): void {
  if (!text) return;
  for (let i = 0; i < matcher.combinedRegexes.length; i++) {
    const { regex, keyToEntry } = matcher.combinedRegexes[i]!;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const lower = m[0].toLowerCase();
      const entry = keyToEntry.get(lower) ?? keyToEntry.get(lower.replace(/\s+/g, " "));
      if (entry) {
        outLabels.add(entry.label);
        alsoRecord?.add(entry.label);
      }
    }
  }
  for (let i = 0; i < matcher.overlapFallback.length; i++) {
    const entry = matcher.overlapFallback[i]!;
    if (!outLabels.has(entry.label) && entry.regex.test(text)) {
      outLabels.add(entry.label);
      alsoRecord?.add(entry.label);
    }
  }
}

function scanSkillListForRequirements(
  list: string[],
  entryByKey: Map<string, RequirementEntry>,
  matcher: CombinedRequirementMatcher,
  outLabels: Set<string>,
  alsoRecord?: Set<string>
): void {
  for (let i = 0; i < list.length; i++) {
    const trimmed = list[i]!.trim();
    if (!trimmed) continue;
    const exact = entryByKey.get(trimmed.toLowerCase());
    if (exact) {
      outLabels.add(exact.label);
      alsoRecord?.add(exact.label);
    }
    // Single alphanumeric tokens (no spaces/punctuation) can only match via exact lookup above,
    // because matchSkillToken enforces alphanumeric boundaries on both sides.
    if (trimmed.length > 1 && COMPOUND_TAG_RE.test(trimmed)) {
      scanTextForRequirements(trimmed, matcher, outLabels, alsoRecord);
    }
  }
}

export function matchEvidenceToRequirements(
  evidenceItems: EvidenceItemWithBullets[],
  requirements: JobRequirements,
  options: MatchEvidenceOptions = {}
): RankedEvidenceMatch[] {
  const { includeDrafts = false } = options;
  const { requiredSkills = [], preferredSkills = [], domainTerms = [] } = requirements;

  // Deduplicate requirements case-insensitively, keeping highest weight:
  // requiredSkills (3) > preferredSkills (2) > domainTerms (1)
  const requirementEntries: Array<{
    label: string;
    key: string;
    weight: number;
    regex: RegExp;
  }> = [];
  const seenReqKeys = new Map<string, number>();

  const addReqs = (list: string[], weight: number) => {
    for (const raw of list) {
      const label = raw.trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const existingIdx = seenReqKeys.get(key);
      if (existingIdx !== undefined) {
        if (weight > requirementEntries[existingIdx].weight) {
          requirementEntries[existingIdx] = {
            label,
            key,
            weight,
            regex: requirementEntries[existingIdx].regex,
          };
        }
        continue;
      }
      seenReqKeys.set(key, requirementEntries.length);
      requirementEntries.push({
        label,
        key,
        weight,
        regex: getSkillTokenRegex(label),
      });
    }
  };

  addReqs(requiredSkills, 3);
  addReqs(preferredSkills, 2);
  addReqs(domainTerms, 1);

  const totalPossiblePoints = requirementEntries.reduce((sum, req) => sum + req.weight, 0);
  const combinedMatcher = buildCombinedRequirementMatcher(requirementEntries);
  const entryByKey = new Map<string, RequirementEntry>();
  for (const req of requirementEntries) {
    entryByKey.set(req.key, req);
  }

  const results: RankedEvidenceMatch[] = [];

  for (const item of evidenceItems) {
    // Rule 1: Exclude archived items entirely
    if (item.status === "archived") {
      continue;
    }

    const itemHasUnverifiedMarker =
      hasUnverifiedMarker(item.title) ||
      hasUnverifiedMarker(item.verifiedSummary) ||
      hasUnverifiedMarker(item.organization) ||
      item.tags.some((t) => hasUnverifiedMarker(t));

    const isItemVerified = item.status === "verified" && !itemHasUnverifiedMarker;

    // Rule 2: Exclude draft/unverified items from verified match scoring unless includeDrafts is set
    if (!includeDrafts && !isItemVerified) {
      continue;
    }

    // Rule 3: Only check verified bullets (without [UNVERIFIED]/[PLANNED] markers) in verified mode
    const eligibleBullets = includeDrafts
      ? item.bullets
      : item.bullets.filter((b) => b.verified && !hasUnverifiedMarker(b.text));

    const bulletMatchesMap = new Map<string, Set<string>>();
    const itemMatchedReqsSet = new Set<string>();
    for (const b of eligibleBullets) {
      const matchedReqs = new Set<string>();
      scanSkillListForRequirements(b.technologies, entryByKey, combinedMatcher, matchedReqs, itemMatchedReqsSet);
      scanTextForRequirements(b.text, combinedMatcher, matchedReqs, itemMatchedReqsSet);
      if (matchedReqs.size > 0) {
        bulletMatchesMap.set(b.id, matchedReqs);
      }
    }

    // Scan item metadata once via combined regexes instead of O(R) per-requirement regex loops
    scanSkillListForRequirements(item.tags, entryByKey, combinedMatcher, itemMatchedReqsSet);
    scanTextForRequirements(item.title, combinedMatcher, itemMatchedReqsSet);
    scanTextForRequirements(item.verifiedSummary, combinedMatcher, itemMatchedReqsSet);

    let score = 0;
    const orderedMatchedReqs: string[] = [];
    for (const req of requirementEntries) {
      if (itemMatchedReqsSet.has(req.label)) {
        score += req.weight;
        orderedMatchedReqs.push(req.label);
      }
    }

    // Only include bullets that actually matched at least one requirement
    const matchedBullets: MatchedBullet[] = [];
    for (const b of eligibleBullets) {
      const matchedReqs = bulletMatchesMap.get(b.id);
      if (matchedReqs && matchedReqs.size > 0) {
        const orderedBulletReqs: string[] = [];
        for (const req of requirementEntries) {
          if (matchedReqs.has(req.label)) orderedBulletReqs.push(req.label);
        }
        matchedBullets.push({
          id: b.id,
          text: b.text,
          technologies: b.technologies,
          verified: b.verified,
          matchedRequirements: orderedBulletReqs,
        });
      }
    }

    // Only include items that have at least one match or non-zero score
    if (score > 0 || orderedMatchedReqs.length > 0) {
      const matchPercentage =
        totalPossiblePoints > 0
          ? Math.min(100, Math.round((score / totalPossiblePoints) * 100))
          : 0;

      results.push({
        id: item.id,
        title: item.title,
        type: item.type,
        organization: item.organization || null,
        dates: item.dates || null,
        status: item.status,
        isDraft: !isItemVerified,
        verifiedSummary: item.verifiedSummary,
        tags: item.tags,
        score,
        matchPercentage,
        matchedRequirements: orderedMatchedReqs,
        matchedBullets,
      });
    }
  }

  // Sort descending by score
  return results.sort((a, b) => b.score - a.score);
}
