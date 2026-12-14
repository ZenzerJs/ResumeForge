import { beforeEach, describe, expect, it, vi } from "vitest";
import { getEvidenceUsage } from "@/lib/db/evidence-usage";
import { matchEvidenceToRequirements } from "@/lib/matching/matcher";

const db = vi.hoisted(() => ({
  evidenceItem: { findMany: vi.fn() },
  patch: { findMany: vi.fn() },
  patchProposalBatch: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const job = { id: "j1", company: "Northwind", roleTitle: "Developer" };
const variant = { id: "v1", variantTitle: "Draft A", createdAt: new Date("2026-12-12"), job };
const item = {
  id: "e1", status: "verified", bullets: [{ id: "b1", verified: true }, { id: "b2", verified: true }],
};
const patch = { variant, citations: [{ evidenceId: "e1", bulletId: "b1" }], evidenceCitations: "[]" };
const proposal = {
  id: "p1", operation: "MODIFY_BULLET", targetSection: "Projects", before: "A", after: "B",
  evidenceIds: ["e1", "b1"], rationale: "Clarify", confidence: 1,
};

describe("RF-18 accepted citation history", () => {
  beforeEach(() => {
    db.evidenceItem.findMany.mockResolvedValue([item]);
    db.patch.findMany.mockResolvedValue([]);
    db.patchProposalBatch.findMany.mockResolvedValue([]);
  });

  it("counts each role and version once across repeated item, bullet and legacy references", async () => {
    db.patch.findMany.mockResolvedValue([
      patch, patch, { ...patch, citations: [{ evidenceId: null, bulletId: "b2" }] },
      { ...patch, variant: { ...variant, id: "v2" }, citations: [], evidenceCitations: '["b1","e1"]' },
    ]);
    const [usage] = await getEvidenceUsage("alice");
    expect(usage.accepted).toHaveLength(1);
    expect(usage.accepted[0].versions.map(v => v.id)).toEqual(["v1", "v2"]);
  });

  it("queries accepted edits only, with owner and job isolation, and separates unopened suggestions", async () => {
    db.patchProposalBatch.findMany.mockResolvedValue([{ job, proposals: [proposal, proposal] }]);
    expect(await getEvidenceUsage("alice")).toEqual([{ id: "e1", suggested: [job], accepted: [] }]);
    expect(db.patch.findMany.mock.lastCall?.[0].where).toMatchObject({
      status: "ACCEPTED", operation: { not: "REPORT_GAP" },
      variant: { masterResume: { userId: "alice" }, job: { OR: [{ userId: null }, { userId: "alice" }] } },
    });
    expect(db.patchProposalBatch.findMany.mock.lastCall?.[0].where).toMatchObject({
      userId: "alice", masterResume: { userId: "alice" }, status: "OPEN", expiresAt: { gt: expect.any(Date) },
    });
    expect(db.evidenceItem.findMany.mock.lastCall?.[0].where).toEqual({ userId: "alice" });
  });

  it("excludes unresolved or mismatched normalized citations even when legacy references would match", async () => {
    db.patch.findMany.mockResolvedValue([
      { ...patch, citations: [{ evidenceId: "e1", bulletId: "foreign" }], evidenceCitations: '["e1"]' },
      { ...patch, citations: [], evidenceCitations: '["foreign"]' },
      { ...patch, citations: [], evidenceCitations: "malformed" },
    ]);
    expect(await getEvidenceUsage("bob")).toEqual([]);
  });

  it("retains historical provenance through archive but excludes suggestions and fresh matches", async () => {
    db.evidenceItem.findMany.mockResolvedValue([{ ...item, status: "archived" }]);
    db.patch.findMany.mockResolvedValue([patch]);
    db.patchProposalBatch.findMany.mockResolvedValue([{ job, proposals: [proposal] }]);
    const [usage] = await getEvidenceUsage("alice");
    expect(usage.accepted[0].versions[0].id).toBe("v1");
    expect(usage.suggested).toEqual([]);
    expect(matchEvidenceToRequirements([{
      id: "e1", type: "project", status: "archived", title: "Python", verifiedSummary: "Python",
      tags: ["Python"], bullets: [],
    }], { requiredSkills: ["Python"], preferredSkills: [], domainTerms: [] })).toEqual([]);
  });
});
