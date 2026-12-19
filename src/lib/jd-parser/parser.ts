import { TECH_SKILLS_DICTIONARY, TECH_ALIASES, DOMAIN_TERMS_DICTIONARY } from "./dictionary";
import { JobRequirements, JobRequirementsSchema } from "./types";

// Preserve the original per-line precedence: dictionary entries first, then aliases.
const TECH_RULES = [
  ...TECH_SKILLS_DICTIONARY.map((term) => ({ term, canonical: term })),
  ...Object.entries(TECH_ALIASES).map(([term, canonical]) => ({ term, canonical })),
];
const TECH_PATTERNS = [...new Set(TECH_RULES.map(({ term }) => term.toLowerCase()))]
  .sort((a, b) => b.length - a.length);
const TECH_MATCHERS = TECH_RULES.map(({ term }) =>
  new RegExp("\\b" + escapeRegExp(term) + "\\b", "i")
);

// One compound match can imply multiple rules, e.g. Next.js also matches "js".
const RULES_BY_MATCH = new Map(TECH_PATTERNS.map((pattern) => [
  pattern,
  TECH_MATCHERS.flatMap((matcher, index) =>
    TECH_RULES[index].term.toLowerCase() === pattern || matcher.test(pattern) ? [index] : []
  ),
]));
const COMBINED_TECH_TERMS_REGEX = new RegExp(
  "\\b(?:" + TECH_PATTERNS.map(escapeRegExp).join("|") + ")\\b",
  "gi"
);

const DOMAIN_CANONICAL_BY_LOWER = new Map<string, string>(
  DOMAIN_TERMS_DICTIONARY.map((term) => [term.toLowerCase(), term])
);

const COMBINED_DOMAIN_TERMS_REGEX = new RegExp(
  `\\b(?:${[...DOMAIN_TERMS_DICTIONARY]
    .sort((a, b) => b.length - a.length)
    .map((term) => escapeRegExp(term))
    .join("|")})\\b`,
  "gi"
);

export function parseJobDescription(rawText: string): JobRequirements {
  if (!rawText || !rawText.trim()) {
    return JobRequirementsSchema.parse({
      requiredSkills: [],
      preferredSkills: [],
      domainTerms: [],
    });
  }

  const lines = rawText.split(
    /\r?\n|(?<=[.;•|])\s+(?=(?:required|preferred|nice[\s-]to[\s-]have|bonus)(?:\s+(?:skills|qualifications))?\s*:)/i
  );
  const requiredSkillsSet = new Set<string>();
  const preferredSkillsSet = new Set<string>();
  const domainTermsSet = new Set<string>();

  const requiredHeaderRegex = /^(?:[#*\-•]+\s*)*(?:required|qualifications|must[\s-]have|requirements|what you bring|minimum qualifications|basic qualifications|what we're looking for)\b/i;
  const preferredHeaderRegex = /^(?:[#*\-•]+\s*)*(?:preferred|nice[\s-]to[\s-]have|pluses|bonus|desirable|additional qualifications|preferred qualifications)\b/i;

  let currentSection: "required" | "preferred" | "general" = "general";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Check if line is a section header
    if (
      /^(?:preferred|nice[\s-]to[\s-]have|bonus)(?:\s+(?:skills|qualifications))?\s*:/i.test(trimmed) ||
      (preferredHeaderRegex.test(trimmed) && trimmed.length < 80)
    ) {
      currentSection = "preferred";
    } else if (
      /^required(?:\s+(?:skills|qualifications))?\s*:/i.test(trimmed) ||
      (requiredHeaderRegex.test(trimmed) && trimmed.length < 80)
    ) {
      currentSection = "required";
    }

    // Match tech skills and aliases in a single combined alternation pass
    const targetSkillsSet =
      currentSection === "preferred" ? preferredSkillsSet : requiredSkillsSet;
    const matchedRules = new Set<number>();
    for (const match of trimmed.matchAll(COMBINED_TECH_TERMS_REGEX)) {
      for (const index of RULES_BY_MATCH.get(match[0].toLowerCase()) ?? []) {
        matchedRules.add(index);
      }
    }
    for (const index of [...matchedRules].sort((a, b) => a - b)) {
      targetSkillsSet.add(TECH_RULES[index].canonical);
    }

    // Match domain terms in a single combined alternation pass
    COMBINED_DOMAIN_TERMS_REGEX.lastIndex = 0;
    let domainMatch: RegExpExecArray | null;
    while ((domainMatch = COMBINED_DOMAIN_TERMS_REGEX.exec(trimmed)) !== null) {
      const canonical = DOMAIN_CANONICAL_BY_LOWER.get(domainMatch[0].toLowerCase());
      if (canonical) {
        domainTermsSet.add(canonical);
      }
    }
  }

  // Remove items from preferred if they are already in required
  const requiredSkills = Array.from(requiredSkillsSet);
  const preferredSkills = Array.from(preferredSkillsSet).filter(
    (skill) => !requiredSkillsSet.has(skill)
  );
  const domainTerms = Array.from(domainTermsSet);

  // Attempt role title, company, and location extraction from header lines
  const roleTitle = extractRoleTitle(lines);
  const company = extractCompany(lines);
  const location = extractLocation(lines);

  return JobRequirementsSchema.parse({
    requiredSkills,
    preferredSkills,
    domainTerms,
    roleTitle,
    company,
    location,
  });
}

function extractRoleTitle(lines: string[]): string | undefined {
  // First check explicit Title: / Role: / Position: header lines in first 15 lines
  for (const line of lines.slice(0, 15)) {
    const trimmed = line.trim();
    const titleMatch = trimmed.match(/^(?:title|role|position|job title):\s*(.+)$/i);
    if (titleMatch && titleMatch[1].trim()) {
      return titleMatch[1].trim();
    }
  }

  const rolePatterns = [
    /(?:software|senior|staff|lead|principal|junior)?\s*(?:engineer|developer|architect|data scientist)\b/i,
    /(?:frontend|back-end|backend|fullstack|full-stack|ai\/ml|data|devops)\s*(?:engineer|developer|lead)?\b/i,
  ];

  for (const line of lines.slice(0, 5)) {
    const trimmed = line.trim();
    for (const pattern of rolePatterns) {
      if (pattern.test(trimmed) && trimmed.length < 80) {
        return trimmed;
      }
    }
  }
  return undefined;
}

function extractCompany(lines: string[]): string | undefined {
  for (const line of lines.slice(0, 15)) {
    const trimmed = line.trim();
    const match = trimmed.match(/^(?:company|organization|employer|company name):\s*(.+)$/i);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return undefined;
}

function extractLocation(lines: string[]): string | undefined {
  for (const line of lines.slice(0, 15)) {
    const trimmed = line.trim();
    const match = trimmed.match(/^(?:location|place|job location|office location):\s*(.+)$/i);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return undefined;
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
