import { hasUnverifiedMarker, matchSkillToken } from "@/lib/matching/matcher";
import type { PatchProposal, VerificationResult } from "./patch-schema";

export type ClaimEvidence = {
  id: string;
  title?: string;
  status: string;
  verifiedSummary?: string | null;
  tags?: string[] | string;
  bullets: readonly {
    id: string;
    text: string;
    verified: boolean;
    technologies?: string[] | string;
  }[];
};

type Excerpt = { id: string; text: string };
export type ClaimReview = { kind: "quote" | "review"; sources: Excerpt[] };
type Assessment = ClaimReview | { kind: "unsupported"; sources: Excerpt[]; reason: string };

function clean(text: string) {
  return text.trim().replace(/^[-•]\s+/, "").replace(/\.$/, "").replace(/\s+/g, " ");
}

// Preserve units and magnitude. A duration of 35 ms cannot substantiate a
// reduction of 35%. Ignore embedded version numbers such as S3 and OAuth2.
function quantities(text: string) {
  const normalized = text.normalize("NFKC").replace(/\\([%$])/g, "$1")
    .replace(/(\d)\s+percent\b/gi, "$1%").replace(/(\d),(?=\d{3}\b)/g, "$1");
  const pattern = /(?<![\p{L}\d_])[$€£]?\d+(?:\.\d+)?(?:\s?(?:%|×|x\b|[kmb]\b|ms\b|seconds?\b|minutes?\b|hours?\b|days?\b|months?\b|years?\b|[kmgt]b\b|users?\b|requests?\b|customers?\b|teams?\b|engineers?\b))?\+?(?![\p{L}\d_])/giu;
  return Array.from(normalized.matchAll(pattern), match => match[0].toLowerCase().replace(/\s/g, "").replace("×", "x"));
}

// Call only after ownership, status and paired citation IDs have been validated.
// A paired reference scopes the claim to the bullet, not its siblings.
export function assessPatchClaim(patch: PatchProposal, items: readonly ClaimEvidence[]): Assessment {
  const refs = patch.citations?.length
    ? patch.citations.map(ref => ref.bulletId || ref.evidenceId)
    : patch.evidenceIds;
  const ids = new Set(refs);
  const sources: Excerpt[] = [];
  for (const item of items) {
    if (item.status !== "verified" || hasUnverifiedMarker(item.title)) continue;
    if (ids.has(item.id) && item.verifiedSummary?.trim() && !hasUnverifiedMarker(item.verifiedSummary)) {
      sources.push({ id: item.id, text: item.verifiedSummary });
    }
    for (const bullet of item.bullets) {
      if (ids.has(bullet.id) && bullet.verified && bullet.text?.trim() && !hasUnverifiedMarker(bullet.text)) {
        sources.push({ id: bullet.id, text: bullet.text });
      }
    }
  }
  const wording = clean(patch.after.replace(/^[ \t]*\/\/ RF_BULLET:[\w-]+[ \t]*$/gm, ""));
  if (wording && sources.some(source => clean(source.text) === wording)) return { kind: "quote", sources };

  const supported = new Set(sources.flatMap(source => quantities(source.text)));
  const missing = quantities(wording).find(value => !supported.has(value));
  if (missing) {
    return { kind: "unsupported", sources, reason: "The cited evidence does not support the quantity “" + missing + "”." };
  }
  return { kind: "review", sources };
}

export function reviewVerifiedClaims(
  result: VerificationResult,
  items: readonly ClaimEvidence[],
  requiredSkills: readonly string[],
): VerificationResult {
  const verified: PatchProposal[] = [];
  const rejected = [...result.rejected];
  const gaps = [...result.gaps];
  for (const patch of result.verified) {
    const claimReview = assessPatchClaim(patch, items);
    if (claimReview.kind === "unsupported") rejected.push({ patch, reason: claimReview.reason });
    else verified.push({ ...patch, claimReview });
  }

  const facts = items.filter(item => item.status === "verified" && !hasUnverifiedMarker(item.title))
    .flatMap(item => [
      item.verifiedSummary,
      ...(Array.isArray(item.tags) ? item.tags : []),
      ...item.bullets.filter(b => b.verified && !hasUnverifiedMarker(b.text))
        .flatMap(b => [b.text, ...(Array.isArray(b.technologies) ? b.technologies : [])]),
    ]).filter((text): text is string => Boolean(text) && !hasUnverifiedMarker(text));
  for (const raw of requiredSkills) {
    const skill = raw.trim();
    if (!skill) continue;
    if (facts.some(text => matchSkillToken(text, skill))) continue;
    if (!gaps.some(gap => gap.requirement.trim().toLowerCase() === skill.toLowerCase())) gaps.push({
      requirement: skill, severity: "MODERATE",
      recommendation: "No matching verified evidence found. Add a verified example before claiming this skill.",
    });
    for (let i = verified.length - 1; i >= 0; i--) {
      const patch = verified[i];
      if (matchSkillToken(patch.after, skill) && !matchSkillToken(patch.before, skill)) {
        rejected.push({ patch, reason: "No verified evidence supports the new skill “" + skill + "”." });
        verified.splice(i, 1);
      }
    }
  }
  return { verified, rejected, gaps };
}
