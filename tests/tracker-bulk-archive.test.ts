import { afterEach, expect, it, vi } from "vitest";
import { applyArchive, archiveItems, changeLocalArchive } from "@/components/tracker/bulk-archive";
import type { JobItem } from "@/components/tracker/job-types";

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock("@/lib/workspace-storage", () => ({ workspaceStorage: storage, workspaceInvalidated: () => false }));

const job: JobItem = {
  id: "one", status: "APPLIED", appliedAt: "2025-05-14", appliedVariantId: "R2",
  source: "pasted", createdAt: "2025-05-10", roleTitle: "Analyst", notes: "Contact Sam",
  extractedRequirements: { requiredSkills: [], preferredSkills: [], domainTerms: [] },
};

afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("preserves guest data and will not undo over changed notes or deleted jobs", () => {
  const { next, result } = changeLocalArchive([job], archiveItems([job]), "archive");
  expect(next).toEqual([{ ...job, status: "ARCHIVED" }]);
  expect(changeLocalArchive(next, result.changed, "undo").next).toEqual([job]);
  const edited = [{ ...next[0], notes: "New note" }];
  expect(changeLocalArchive(edited, result.changed, "undo").next).toEqual(edited);
  expect(changeLocalArchive([], result.changed, "undo").result.unavailable).toHaveLength(1);
  expect(job.status).toBe("APPLIED");
});

it("reports a failed guest write once per ID without any account fallback", async () => {
  storage.getItem.mockReturnValue(JSON.stringify([job]));
  storage.setItem.mockImplementation(() => { throw new Error("quota"); });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const result = await applyArchive("archive", archiveItems([job, job]), true);
  expect(result.changed).toHaveLength(0);
  expect(result.failed).toHaveLength(1);
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

it("only sends revision fields and treats absent results as unconfirmed", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ results: [] }));
  vi.stubGlobal("fetch", fetch);
  const items = archiveItems([job]);
  const result = await applyArchive("archive", items, false);
  expect(result.failed).toEqual(items);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    action: "archive", items: [{ id: job.id, status: job.status, applicationUpdatedAt: null }],
  });
});
