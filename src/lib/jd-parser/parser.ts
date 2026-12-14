import { TECH_SKILLS_DICTIONARY, TECH_ALIASES, DOMAIN_TERMS_DICTIONARY, ROLE_SKILLS } from "./dictionary";
import { JobRequirements, JobRequirementsSchema, type RequirementTerm } from "./types";

const skills = new Map<string, string>();
for (const name of TECH_SKILLS_DICTIONARY) skills.set(name.toLowerCase(), name);
for (const [alias, name] of Object.entries(TECH_ALIASES)) skills.set(alias, name);
for (const [name, aliases] of Object.entries(ROLE_SKILLS)) {
  for (const phrase of [name, ...aliases]) skills.set(phrase.toLowerCase(), name);
}

// Longest phrase first prevents Node.js and React.js from also emitting JavaScript.
const skillPattern = new RegExp(
  "(?<![\\w])(?:" + [...skills.keys()].sort((a, b) => b.length - a.length)
    .map(key => escapeRegExp(key).replaceAll(" ", "[ \\t]+")).join("|") + ")(?![\\w])", "gi"
);
const domains = DOMAIN_TERMS_DICTIONARY.map(term => ({
  term, pattern: new RegExp("\\b" + escapeRegExp(term) + "\\b", "i"),
}));
const priority = { inferred: 0, preferred: 1, required: 2, excluded: 3 };
const requiredHeader = /^(?:required(?: skills| qualifications)?|qualifications|must[ -]haves?|requirements|what you bring|minimum qualifications|basic qualifications|what we're looking for)\b/i;
const preferredHeader = /^(?:preferred(?: skills| qualifications)?|nice[ -]to[ -]haves?|pluses|bonus|desirable|additional qualifications)\b/i;

function classify(clause: string, section: RequirementTerm["classification"]) {
  if (/\b(?:not (?:needed|required|necessary|mandatory)|no .{0,80}(?:required|necessary|needed)|without (?:any )?(?:prior )?experience)\b/i.test(clause)) return "excluded";
  if (/\b(?:preferred|nice[ -]to[ -]have|a plus|a bonus|optional|desirable|an asset)\b/i.test(clause)) return "preferred";
  if (/\b(?:must|required|mandatory|we need|you need)\b/i.test(clause)) return "required";
  if (section === "inferred" && /\b(?:experience (?:with|in)|proficien(?:cy|t) in)\b/i.test(clause)) return "required";
  return section;
}

export function parseJobDescription(rawText: string): JobRequirements {
  // Preserve UTF-16 offsets in the submitted text, including sanitized HTML.
  const text = (rawText || "").replace(/<\/?[a-z][^>]*>|&nbsp;/gi, tag =>
    (/^<\/?(?:li|br|p|div|h[1-6])\b/i.test(tag) ? "\n" : " ").padEnd(tag.length)
  );
  const lines = text.split(/\r?\n/);
  const terms = new Map<string, RequirementTerm>();
  let section: RequirementTerm["classification"] = "inferred";
  for (const part of text.matchAll(/(?:[^\n;•|.!?]|\.(?=\S))+/g)) {
    const clause = part[0];
    const clean = clause.trim().replace(/^[#*\-\s]+/, "");
    if (!clean) continue;
    const header = preferredHeader.test(clean) ? "preferred" : requiredHeader.test(clean) ? "required" : null;
    if (header) section = header;
    else if (/^(?:benefits|about us|responsibilities|what we offer|our team)\b/i.test(clean)) section = "inferred";

    const context = header ?? classify(clause, section);
    for (const hit of clause.matchAll(skillPattern)) {
      const term = skills.get(hit[0].toLowerCase().replace(/\s+/g, " "))!;
      const before = clause.slice(Math.max(0, hit.index - 100), hit.index);
      const after = clause.slice(hit.index + hit[0].length, hit.index + hit[0].length + 100);
      if (term === "Go" && /^\s+(?:to|through|beyond|above|live|ahead)\b/i.test(after)) continue;
      if (term === "Excel" && /^\s+(?:in|at)\b/i.test(after)) continue;
      if (term === "Portfolio" && /^\s+of\s+(?:clients|companies|products|investments)\b/i.test(after)) continue;
      const local = before.split(/,|\b(?:but|while|whereas)\b/i).pop()! + hit[0] +
        after.split(/,|\b(?:but|while|whereas)\b/i, 1)[0];
      const classification = classify(local, context);
      const previous = terms.get(term);
      if (previous && priority[previous.classification] >= priority[classification]) continue;
      const start = part.index + hit.index;
      const end = start + hit[0].length;
      terms.set(term, { term, classification, source: "posting", start, end, phrase: rawText.slice(start, end) });
    }
  }
  const findings = [...terms.values()];
  return JobRequirementsSchema.parse({
    // Preserve unsectioned technical skills for existing consumers.
    requiredSkills: findings.filter(t => t.classification === "required" ||
      (t.classification === "inferred" && !Object.hasOwn(ROLE_SKILLS, t.term))).map(t => t.term),
    preferredSkills: findings.filter(t => t.classification === "preferred").map(t => t.term),
    domainTerms: domains.filter(d => d.pattern.test(text)).map(d => d.term),
    ...(findings.length && { terms: findings }),
    roleTitle: extractRoleTitle(lines),
    company: extractCompany(lines),
    location: extractLocation(lines),
  });
}

// Reuse only the decision, never the offsets of an older posting.
export function applyRequirementCorrections(
  parsed: JobRequirements,
  corrections: RequirementTerm[],
): JobRequirements {
  if (!corrections.length) return parsed;
  const terms = new Map(parsed.terms?.map(t => [t.term.toLowerCase(), t]));
  const required = new Map(parsed.requiredSkills.map(term => [term.toLowerCase(), term]));
  const preferred = new Map(parsed.preferredSkills.map(term => [term.toLowerCase(), term]));
  for (const correction of corrections) {
    if (correction.source !== "manual") continue;
    const key = correction.term.toLowerCase();
    const current = terms.get(key);
    const term = current?.term ?? correction.term;
    terms.set(key, { ...current, term, classification: correction.classification, source: "manual" });
    required.delete(key);
    preferred.delete(key);
    if (correction.classification === "required") required.set(key, term);
    if (correction.classification === "preferred") preferred.set(key, term);
  }
  return { ...parsed, terms: [...terms.values()], requiredSkills: [...required.values()], preferredSkills: [...preferred.values()] };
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
