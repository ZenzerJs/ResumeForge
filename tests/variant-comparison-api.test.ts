import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/variants/[id]/comparison/route";

const db = vi.hoisted(() => ({
  resumeVariant: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  resume: { findFirst: vi.fn() },
  patch: { findMany: vi.fn() },
  evidenceItem: { findMany: vi.fn() },
}));
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (run: (tx: typeof db) => unknown) => run(db) } }));
vi.mock("@/lib/security/auth-request", () => ({ getRequestUserId: auth }));

const url = "http://localhost/api/variants/current/comparison";
const context = { params: Promise.resolve({ id: "current" }) };
const stamp = new Date("2026-10-01T10:00:00.000Z");
const master = {
  id: "r1", title: "Master", typstSource: "= Master", updatedAt: stamp, factSnapshot: { skills: ["Go"] },
};
const current = {
  id: "current", masterResumeId: master.id, jobId: "j1", createdAt: stamp, masterResume: master,
  typstContent: "= Current",
};
const previous = {
  id: "prior", variantTitle: "Earlier draft", typstContent: "= Earlier\n- Built APIs\n",
  updatedAt: stamp, factSnapshot: { skills: ["Python"] },
};
const owner = { masterResume: { userId: "alice", isMaster: true }, job: { OR: [{ userId: null }, { userId: "alice" }] } };
const scope = {
  ...owner, id: { not: "current" }, masterResumeId: master.id, jobId: "j1", createdAt: { lte: stamp },
};
const selected = { id: previous.id, updatedAt: stamp.toISOString() };
const restore = (body: unknown = selected) =>
  POST(new Request(url, { method: "POST", body: JSON.stringify(body) }), context);
const hash = () => createHash("sha256").update(JSON.stringify([master, current, previous])).digest("hex");

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue("alice");
  db.resumeVariant.findFirst.mockResolvedValueOnce(current).mockResolvedValue(previous);
  db.resumeVariant.findMany.mockResolvedValue([previous]);
  db.resume.findFirst.mockResolvedValue(master);
  db.resumeVariant.create.mockResolvedValue({ id: "new-draft" });
  db.patch.findMany.mockResolvedValue([]);
});

describe("RF-05 comparison API", () => {
  it("scopes both versions and accepted patches and resolves only verified owner citations", async () => {
    const patch = {
      targetSection: "Experience", afterContent: "Built APIs", evidenceCitations: '["e1"]',
      citations: [] as { evidenceId: string | null; bulletId: string | null }[],
    };
    const cited = (evidenceId: string | null, bulletId: string | null = null) =>
      ({ ...patch, citations: [{ evidenceId, bulletId }] });
    db.patch.findMany.mockResolvedValue([
      patch, cited(null, "b1"), cited("e2", "b1"), cited("foreign"), cited("archived"),
      cited("e1", "unverified"), cited(null), { ...patch, evidenceCitations: "invalid" },
    ]);
    const item = {
      id: "e1", userId: "alice", status: "verified", title: "Project", verifiedSummary: "Built an API",
      bullets: [
        { id: "b1", evidenceId: "e1", verified: true, text: "Implemented endpoints" },
        { id: "unverified", evidenceId: "e1", verified: false, text: "Unverified" },
      ],
    };
    db.evidenceItem.findMany.mockResolvedValue([
      item, { ...item, id: "e2", bullets: [] }, { ...item, id: "foreign", userId: "bob" },
      { ...item, id: "archived", status: "archived" },
    ]);
    const response = await GET(new Request(url), context);
    expect(response.status).toBe(200);
    expect(db.resumeVariant.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: current.id, ...owner } }));
    expect(db.resumeVariant.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: scope }));
    expect(db.patch.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { variantId: current.id, status: "ACCEPTED", variant: owner },
    }));
    expect(await response.json()).toEqual({
      baselines: [
        { id: "master", title: master.title, source: master.typstSource, updatedAt: selected.updatedAt },
        { id: previous.id, title: previous.variantTitle, source: previous.typstContent, updatedAt: selected.updatedAt },
      ],
      citations: ["Built an API", "Implemented endpoints"].map(text =>
        ({ section: "Experience", after: "Built APIs", title: "Project", text })),
    });
  });

  it.each(["master", "prior"])("RF-05-3 restores %s as an independent editable draft", async id => {
    const original = hash();
    const response = await restore({ ...selected, id });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "new-draft" });
    if (id === "master") {
      expect(db.resume.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: master.id, userId: "alice", isMaster: true },
      }));
    } else {
      expect(db.resumeVariant.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { AND: [scope, { id }] },
      }));
    }
    expect(db.resumeVariant.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        masterResumeId: master.id, jobId: current.jobId, status: "DRAFT",
        variantTitle: expect.stringContaining("Restored"),
        typstContent: id === "master" ? master.typstSource : previous.typstContent,
        factSnapshot: id === "master" ? master.factSnapshot : previous.factSnapshot,
      },
      select: { id: true },
    });
    expect(hash()).toBe(original);
  });

  it("does not allow guests or a missing current variant to inspect or restore versions", async () => {
    auth.mockResolvedValue(null);
    expect((await GET(new Request(url), context)).status).toBe(404);
    expect((await restore()).status).toBe(404);
    expect(db.resumeVariant.findFirst).not.toHaveBeenCalled();
    auth.mockResolvedValue("bob");
    db.resumeVariant.findFirst.mockReset().mockResolvedValue(null);
    expect((await GET(new Request(url), context)).status).toBe(404);
    expect((await restore()).status).toBe(404);
    expect(db.resumeVariant.create).not.toHaveBeenCalled();
  });

  it.each([
    ["stale", { ...selected, updatedAt: new Date(0).toISOString() }, 409],
    ["self", { ...selected, id: current.id }, 404],
    ["missing", selected, 404],
    ["empty", selected, 404],
    ["injected source", { ...selected, source: "replacement" }, 400],
  ] as const)("rejects %s without writing", async (reason, input, status) => {
    if (reason === "missing") db.resumeVariant.findFirst.mockResolvedValue(null);
    if (reason === "empty") db.resumeVariant.findFirst.mockResolvedValue({ ...previous, typstContent: "  " });
    const response = await restore(input);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: expect.any(String) });
    expect(db.resumeVariant.create).not.toHaveBeenCalled();
  });
});
