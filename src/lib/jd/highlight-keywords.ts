/**
 * Robust JD keyword highlight tokenizer.
 * Handles tokens with non-word punctuation symbols like C++, C#, .NET, Node.js, AWS/GCP, and CI/CD.
 */

export interface HighlightToken {
  text: string;
  isMatch: boolean;
}

const HIGHLIGHT_CACHE_MAX = 128;
const highlightMatcherCache = new Map<
  string,
  { regex: RegExp; lowerSkillsSet: Set<string> }
>();

function getHighlightMatcher(validSkills: string[]): {
  regex: RegExp;
  lowerSkillsSet: Set<string>;
} {
  // Sort by length descending so longer compound terms match first (e.g. "JavaScript" before "Java", "ASP.NET" before ".NET")
  const sortedSkills = [...validSkills].sort((a, b) => b.length - a.length || a.localeCompare(b));
  const key = sortedSkills.join("\u0000");
  const cached = highlightMatcherCache.get(key);
  if (cached) return cached;

  const escaped = sortedSkills.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // Match terms using lookbehind and lookahead so symbols like C++, C#, .NET, and AWS/GCP match correctly
  const regex = new RegExp(`((?<![a-zA-Z0-9])(?:${escaped.join("|")})(?![a-zA-Z0-9]))`, "gi");
  const lowerSkillsSet = new Set(sortedSkills.map((s) => s.toLowerCase()));
  const entry = { regex, lowerSkillsSet };

  if (highlightMatcherCache.size >= HIGHLIGHT_CACHE_MAX) {
    const oldestKey = highlightMatcherCache.keys().next().value;
    if (oldestKey !== undefined) {
      highlightMatcherCache.delete(oldestKey);
    }
  }
  highlightMatcherCache.set(key, entry);
  return entry;
}

export function tokenizeHighlightedJd(text: string, skills: string[]): HighlightToken[] {
  if (!text) return [];

  const validSkills = skills
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (validSkills.length === 0) {
    return [{ text, isMatch: false }];
  }

  const { regex, lowerSkillsSet } = getHighlightMatcher(validSkills);
  const parts = text.split(regex);

  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      isMatch: lowerSkillsSet.has(part.toLowerCase()),
    }));
}
