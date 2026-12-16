import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyProposalBatch, createDiagnosticProposalBatch, createProposalBatch } from "@/lib/ai/patch-batches";
import type { PatchProposal } from "@/lib/ai/patch-schema";

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  resume: { findFirst: vi.fn() },
  job: { findFirst: vi.fn() },
  evidenceItem: { findMany: vi.fn() },
  patchProposalBatch: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  resumeVariant: { create: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) },
}));

const proposal: PatchProposal = {
  id: "preview", operation: "MODIFY_BULLET", targetSection: "experience",
  before: "Built an API.", after: "Developed an API.",
  evidenceIds: ["E1"], rationale: "Use a clearer verb.", confidence: 1,
};
const invented = "Reduced latency by 35%.";
const evidence = {
  id: "E1", userId: "owner", status: "verified", title: "API", tags: "[]",
  verifiedSummary: proposal.before,
  bullets: [{ id: "B1", evidenceId: "E1", text: proposal.before, verified: true, technologies: "[]" }],
};
const preview = (changes: Partial<PatchProposal> = {}) => createProposalBatch({
  userId: "owner", masterResumeId: "master", jobId: "job",
  proposals: [{ ...proposal, ...changes }], gaps: [],
});

async function prepareApply(changes: Partial<PatchProposal> = {}, legacyAfter?: string) {
  const { batch, verified } = await preview(changes);
  const stored = tx.patchProposalBatch.create.mock.calls[0][0].data;
  tx.patchProposalBatch.findFirst.mockResolvedValue({
    ...stored, id: batch.batchId, status: "OPEN",
    proposals: legacyAfter ? [{ ...stored.proposals[0], after: legacyAfter }] : stored.proposals,
  });
  return {
    userId: "owner", batchId: batch.batchId, revisionToken: batch.revisionToken,
    acceptedPatchIds: [verified[0].id], acknowledgedSkills: [], variantTitle: "Variant",
  };
}

describe("RF-33-2 proposal batch validation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.resume.findFirst.mockResolvedValue({
      id: "master", typstSource: proposal.before, factSnapshot: {}, updatedAt: new Date(),
    });
    tx.job.findFirst.mockResolvedValue({ id: "job" });
    tx.evidenceItem.findMany.mockResolvedValue([evidence, { ...evidence, id: "E2", bullets: [] }]);
    tx.patchProposalBatch.create.mockResolvedValue({ id: "batch" });
  });

  it("returns current excerpts without persisting review metadata", async () => {
    const result = await preview({ claimReview: { kind: "quote", sources: [] } });
    expect(result.verified[0].claimReview).toEqual({
      kind: "review", sources: [{ id: "E1", text: evidence.verifiedSummary }],
    });
    expect(tx.patchProposalBatch.create.mock.calls[0][0].data.proposals[0]).not.toHaveProperty("claimReview");
  });

  it("checks a complete diagnostic metric against its verified summary", async () => {
    tx.resume.findFirst.mockResolvedValue({
      id: "master", typstSource: "// RF_BULLET:B1\n- Reduced latency by 15%.\n",
      factSnapshot: {}, updatedAt: new Date(),
    });
    tx.evidenceItem.findMany.mockResolvedValue([{ ...evidence, verifiedSummary: invented }]);
    const result = await createDiagnosticProposalBatch({
      userId: "owner", jobId: "job", descriptors: [{ evidenceId: "E1", targetBulletId: "B1" }],
    });
    expect(result.verified[0].after).toContain(invented);
    expect(result.verified[0].claimReview?.sources).toContainEqual({ id: "E1", text: invented });
  });

  it("rejects a verified bullet paired with another verified item before persistence", async () => {
    await expect(preview({ citations: [{ evidenceId: "E2", bulletId: "B1" }] }))
      .rejects.toThrow("does not belong");
    expect(tx.patchProposalBatch.create).not.toHaveBeenCalled();
  });

  it("rejects invented metrics before persistence", async () => {
    await expect(preview({ after: invented })).rejects.toMatchObject({ category: "evidence_unavailable" });
    expect(tx.patchProposalBatch.create).not.toHaveBeenCalled();
  });

  it("rechecks archived evidence even without a client evidence revision", async () => {
    const input = await prepareApply({ citations: [{ evidenceId: "E1", bulletId: "B1" }] });
    tx.evidenceItem.findMany.mockResolvedValue([{ ...evidence, status: "archived" }]);
    await expect(applyProposalBatch(input)).rejects.toMatchObject({ category: "evidence_unavailable" });
    expect(tx.resumeVariant.create).not.toHaveBeenCalled();
    expect(tx.patchProposalBatch.update).not.toHaveBeenCalled();
  });

  it("detects edits to structured-only citations after preview", async () => {
    const input = await prepareApply({ evidenceIds: [], citations: [{ bulletId: "B1" }] });
    tx.evidenceItem.findMany.mockResolvedValue([{
      ...evidence, bullets: [{ ...evidence.bullets[0], text: "Updated the API." }],
    }]);
    await expect(applyProposalBatch(input)).rejects.toMatchObject({ category: "evidence_changed" });
    expect(tx.resumeVariant.create).not.toHaveBeenCalled();
  });

  it("rechecks unsupported metrics on a legacy batch with unchanged citations", async () => {
    const input = await prepareApply({}, invented);
    await expect(applyProposalBatch(input)).rejects.toMatchObject({
      name: "PatchBatchError", category: "evidence_unavailable",
    });
    expect(tx.resumeVariant.create).not.toHaveBeenCalled();
    expect(tx.patchProposalBatch.update).not.toHaveBeenCalled();
  });
});
