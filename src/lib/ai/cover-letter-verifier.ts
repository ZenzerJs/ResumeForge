/**
 * Cover Letter Evidence Grounding Verifier Service
 *
 * Verifies that all evidenceIds cited in a generated cover letter correspond to valid,
 * verified EvidenceItem or Bullet records in the candidate's Evidence Bank.
 */

import { CoverLetterResponseSchema, type CoverLetterResponse } from "./cover-letter-schema";
import { extractJsonObject } from "./json-response";
import { coverLetterFailure } from "./cover-letter-failure";
import { extractCandidateNameFromTypst, replacePlaceholderSignature } from "../export/resume-text";
import { hasUnverifiedMarker } from "../matching/matcher";
import type { EvidenceItemForPrompt } from "./types";

export function verifiedLetterEvidence(items: EvidenceItemForPrompt[]) {
  return items
    .filter((item) => item.status === "verified" && !hasUnverifiedMarker(item.title) && !hasUnverifiedMarker(item.verifiedSummary))
    .map((item) => ({
      ...item,
      bullets: item.bullets.filter((bullet) => bullet.verified && !hasUnverifiedMarker(bullet.text)),
    }));
}

export function buildCoverLetterEvidenceContext(
  evidenceItems: EvidenceItemForPrompt[],
  masterTypstSource?: string | null,
  providedCandidateName?: unknown
): {
  activeEvidenceItems: EvidenceItemForPrompt[];
  activeEvidenceIds: string[];
  resolvedCandidateName: string;
} {
  const activeEvidenceItems = verifiedLetterEvidence(evidenceItems);
  const activeEvidenceIds: string[] = [];
  for (const item of activeEvidenceItems) {
    activeEvidenceIds.push(item.id);
    if (Array.isArray(item.bullets)) {
      for (const bullet of item.bullets) {
        activeEvidenceIds.push(bullet.id);
      }
    }
  }
  const providedName =
    typeof providedCandidateName === "string" ? providedCandidateName.trim() : "";
  const resolvedCandidateName =
    providedName && providedName.toLowerCase() !== "candidate"
      ? providedName
      : extractCandidateNameFromTypst(masterTypstSource) || "Candidate";

  return {
    activeEvidenceItems,
    activeEvidenceIds,
    resolvedCandidateName,
  };
}

export interface CoverLetterPayload {
  salutation?: string;
  openingParagraph?: string;
  bodyParagraphs?: string[];
  closingParagraph?: string;
  fullMarkdown?: string;
  evidenceCitations?: string[];
}

export interface VerificationResult {
  verified: boolean;
  validCitations: string[];
  invalidCitations: string[];
  reason?: string;
}

export type ValidatedCoverLetterOutput =
  | { ok: true; data: CoverLetterResponse }
  | {
      ok: false;
      status: 422;
      body: ReturnType<typeof coverLetterFailure>;
    };

export function parseAndVerifyCoverLetterOutput(
  rawJson: string,
  resolvedCandidateName: string,
  activeEvidenceIds: string[]
): ValidatedCoverLetterOutput {
  let parsedResponse: unknown;
  try {
    parsedResponse = extractJsonObject(rawJson);
  } catch {
    return {
      ok: false,
      status: 422,
      body: { ...coverLetterFailure("validation"), error: "AI provider returned malformed non-JSON output for cover letter." },
    };
  }

  // Do not pad missing paragraphs or coerce invalid citations into a saveable draft.
  if (parsedResponse && typeof parsedResponse === "object" && "error" in parsedResponse) {
    return { ok: false, status: 422, body: coverLetterFailure("validation") };
  }
  if (parsedResponse && typeof parsedResponse === "object" &&
    "fullMarkdown" in parsedResponse && typeof parsedResponse.fullMarkdown === "string") {
    parsedResponse.fullMarkdown = replacePlaceholderSignature(parsedResponse.fullMarkdown, resolvedCandidateName);
  }
  const schemaValidation = CoverLetterResponseSchema.safeParse(parsedResponse);
  if (!schemaValidation.success) {
    return {
      ok: false,
      status: 422,
      body: coverLetterFailure(schemaValidation.error.issues.every(issue => issue.path[0] === "evidenceCitations")
        ? "citations" : "validation"),
    };
  }

  const coverLetter = schemaValidation.data;
  const groundingVerification = verifyCoverLetterGrounding(coverLetter, activeEvidenceIds);
  if (!groundingVerification.verified) {
    return {
      ok: false,
      status: 422,
      body: coverLetterFailure("citations"),
    };
  }

  return { ok: true, data: coverLetter };
}

export function verifyCoverLetterGrounding(
  coverLetter: CoverLetterPayload,
  activeEvidenceIds: string[]
): VerificationResult {
  const citations = coverLetter.evidenceCitations || [];
  const activeSet = new Set(activeEvidenceIds);

  const validCitations: string[] = [];
  const invalidCitations: string[] = [];

  for (const citationId of citations) {
    if (activeSet.has(citationId)) {
      validCitations.push(citationId);
    } else {
      invalidCitations.push(citationId);
    }
  }

  if (invalidCitations.length > 0) {
    return {
      verified: false,
      validCitations,
      invalidCitations,
      reason: `Cover letter cited ${invalidCitations.length} invalid/non-existent evidence ID(s): ${invalidCitations.join(", ")}. Grounding contract broken.`,
    };
  }

  if (citations.length === 0) {
    return {
      verified: false,
      validCitations: [],
      invalidCitations: [],
      reason:
        "Cover letter must cite at least one Evidence Bank ID. Verify an evidence item before drafting.",
    };
  }

  return {
    verified: true,
    validCitations,
    invalidCitations: [],
  };
}
