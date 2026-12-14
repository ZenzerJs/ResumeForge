import { CoverLetterResponseSchema } from "./cover-letter-schema";
import { hasUnverifiedMarker, matchSkillToken } from "../matching/matcher";

export type LetterEvidence = { id: string; title: string; status: string; verifiedSummary: string };

/** Reuse verified wording verbatim. Requirements influence order only, never claims. */
export function buildCoverLetterTemplate(input: {
  evidence: LetterEvidence[];
  company?: string;
  roleTitle?: string;
  candidateName?: string | null;
  requirements?: Record<string, unknown>;
}) {
  const terms = new Set(
    [input.requirements?.requiredSkills, input.requirements?.preferredSkills]
      .flatMap((skills) => Array.isArray(skills) ? skills : [])
      .filter((skill): skill is string => typeof skill === "string" && !!skill.trim())
      .map((skill) => skill.trim().toLowerCase())
  );
  const unique = new Map<string, { id: string; summary: string; score: number }>();
  for (const item of input.evidence) {
    const summary = item.verifiedSummary?.trim();
    if (item.status !== "verified" || !item.id || !summary || unique.has(summary)) continue;
    if (hasUnverifiedMarker(item.title) || hasUnverifiedMarker(summary)) continue;
    let score = 0;
    for (const term of terms) if (matchSkillToken(summary, term)) score++;
    unique.set(summary, { id: item.id, summary, score });
  }
  const selected = [...unique.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  if (!selected.length) return null;

  const role = input.roleTitle?.trim();
  const company = input.company?.trim();
  const title = `Cover Letter — ${role || company || "Application"}`;
  const salutation = company ? `Dear ${company} hiring team,` : "Dear Hiring Team,";
  const openingParagraph = role
    ? `I’m applying for the ${role} position${company ? ` at ${company}` : ""}.`
    : "I’m writing to apply for the opening on your team.";
  const bodyParagraphs = selected.map(({ summary }) =>
    summary.length >= 30 ? summary : `One example of my work is the following. ${summary}`
  );
  const closingParagraph = "Thank you for considering my application. I’d welcome the chance to discuss how this work relates to your team’s priorities.";
  const signature = `Sincerely,\n${input.candidateName?.trim() || "[Your Name]"}`;
  return CoverLetterResponseSchema.parse({
    title, salutation, openingParagraph, bodyParagraphs, closingParagraph,
    fullMarkdown: [`# ${title}`, salutation, openingParagraph, ...bodyParagraphs, closingParagraph, signature].join("\n\n"),
    evidenceCitations: selected.map((item) => item.id),
  });
}
