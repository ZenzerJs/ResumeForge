import { describe, expect, it } from "vitest";
import { assessPatchClaim, reviewVerifiedClaims } from "@/lib/ai/claim-review";
import { createVerifiedEvidenceRegistry, PatchProposalSchema, verifyEvidenceCitations } from "@/lib/ai/patch-schema";

const items = [{
  id: "E1", status: "verified", verifiedSummary: "Built an API.",
  bullets: [
    { id: "B1", text: "Reduced latency by 35 ms.", verified: true, technologies: ["Go"] },
    { id: "B2", text: "Used Kubernetes. Improved latency by 35%.", verified: false },
  ],
}, { id: "E2", status: "verified", verifiedSummary: "Reduced latency by 35%.", bullets: [] }];
const patch = PatchProposalSchema.parse({
  id: "P", operation: "MODIFY_BULLET", targetSection: "Projects",
  before: "API project", after: "Built an API.", evidenceIds: ["E1"],
  rationale: "Clarity", confidence: 1,
  claimReview: { kind: "quote", sources: [{ id: "E1", text: "Fake" }] },
});
const registry = createVerifiedEvidenceRegistry(items);

describe("RF-33 claim review", () => {
  it("derives excerpts from verified citations, ignoring model-supplied labels", () => {
    expect(patch).not.toHaveProperty("claimReview");
    expect(assessPatchClaim({ ...patch, after: "- Built an API" }, items)).toEqual({
      kind: "quote", sources: [{ id: "E1", text: "Built an API." }],
    });
    expect(assessPatchClaim({ ...patch, after: "Led an API project." }, items).kind).toBe("review");
    expect(assessPatchClaim({ ...patch, after: "// RF_BULLET:abc-123-def\n- Built an API." }, items).kind).toBe("quote");
  });

  it.each(["35%", "35 percent", "35\\%", "135 ms", "$35", "3.5x"])("blocks unsupported %s even with a valid citation", quantity => {
    const claim = assessPatchClaim({ ...patch, evidenceIds: ["E2"],
      citations: [{ evidenceId: "E1", bulletId: "B1" }], after: "Improved latency by " + quantity }, items);
    expect(claim.kind).toBe("unsupported");
    expect(claim.sources).toEqual([{ id: "B1", text: "Reduced latency by 35 ms." }]);
  });

  it("allows a supported quantity for human review and skips embedded product digits", () => {
    expect(assessPatchClaim({ ...patch, evidenceIds: ["B1"], after: "Cut S3 latency by 35ms." }, items).kind).toBe("review");
  });

  it("rejects false pairings and invented metrics, reports a missing requirement once", () => {
    const result = reviewVerifiedClaims(verifyEvidenceCitations({
      patches: [
        patch, { ...patch, id: "bad-link", citations: [{ evidenceId: "E2", bulletId: "B1" }] },
        { ...patch, id: "metric", after: "Reduced latency by 35%" },
        { ...patch, id: "skill", after: "Built an API on Kubernetes." },
      ], gaps: [],
    }, registry), items, ["Go", "Kubernetes", "kubernetes"]);
    expect(result.verified.map(p => p.id)).toEqual(["P"]);
    expect(result.verified[0].claimReview?.kind).toBe("quote");
    expect(result.rejected.map(r => r.patch.id)).toEqual(["bad-link", "metric", "skill"]);
    expect(result.gaps.map(gap => gap.requirement)).toEqual(["Kubernetes"]);
  });
});
