import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  PDF_PARSE_CONCURRENCY,
  runWithConcurrency,
  type PdfEvidenceSaveItem,
} from "@/components/evidence/bulk-pdf-dropzone";
import {
  appendGuestEvidenceItemsToStorage,
  persistPdfEvidenceItems,
} from "@/components/library/library-workspace";
import { POST as evidencePOST, GET as evidenceGET } from "@/app/api/evidence/route";
import { resetMockStore } from "@/lib/db-mock";
import { prisma } from "@/lib/prisma";
import { authedRequest, createTestUser } from "./helpers/auth";

function makePdfSaveItem(index: number, fileHex = "0123456789abcdef0123456789abcdef"): PdfEvidenceSaveItem {
  return {
    importId: `pdf-import-${fileHex}-${index}`,
    type: index % 2 === 0 ? "experience" : "project",
    title: `Imported Entry ${index}`,
    organization: `Org ${index}`,
    dates: "2025 - 2026",
    verifiedSummary: `Summary for imported entry ${index}`,
    tags: ["TypeScript", "PostgreSQL"],
    status: "draft",
    bullets: [
      {
        text: `Built feature ${index} with measurable impact.`,
        verified: false,
      },
      {
        text: `Improved throughput by ${10 + index}% in service ${index}.`,
        verified: false,
      },
    ],
  };
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const getItem = vi.fn((key: string) => (store.has(key) ? store.get(key)! : null));
  const setItem = vi.fn((key: string, value: string) => {
    store.set(key, value);
  });
  return { store, getItem, setItem };
}

describe("Bulk PDF Evidence Import Optimization", () => {
  beforeEach(() => {
    resetMockStore();
    vi.restoreAllMocks();
  });

  describe("Bounded-concurrency PDF parsing runner", () => {
    it("processes files concurrently up to the configured concurrency bound", async () => {
      const inputs = Array.from({ length: 9 }, (_, i) => `resume-${i}.pdf`);
      let active = 0;
      let maxActive = 0;
      const processed: string[] = [];

      await runWithConcurrency(inputs, PDF_PARSE_CONCURRENCY, async (name) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        processed.push(name);
        active -= 1;
      });

      expect(PDF_PARSE_CONCURRENCY).toBeGreaterThanOrEqual(3);
      expect(PDF_PARSE_CONCURRENCY).toBeLessThanOrEqual(4);
      expect(maxActive).toBeGreaterThan(1);
      expect(maxActive).toBeLessThanOrEqual(PDF_PARSE_CONCURRENCY);
      expect(processed).toHaveLength(inputs.length);
      expect(new Set(processed)).toEqual(new Set(inputs));
    });

    it("handles empty file lists and isolates per-file errors", async () => {
      await runWithConcurrency([], 4, async () => {
        throw new Error("Should not run");
      });

      const outcomes: Record<string, string> = {};
      await runWithConcurrency(["ok-1.pdf", "bad.pdf", "ok-2.pdf", "ok-3.pdf"], 3, async (name) => {
        try {
          await new Promise((resolve) => setTimeout(resolve, 5));
          if (name === "bad.pdf") {
            throw new Error("Corrupted PDF");
          }
          outcomes[name] = "Indexed";
        } catch (err) {
          outcomes[name] = `Error: ${err instanceof Error ? err.message : String(err)}`;
        }
      });

      expect(outcomes["ok-1.pdf"]).toBe("Indexed");
      expect(outcomes["bad.pdf"]).toBe("Error: Corrupted PDF");
      expect(outcomes["ok-2.pdf"]).toBe("Indexed");
      expect(outcomes["ok-3.pdf"]).toBe("Indexed");
    });
  });

  describe("POST /api/evidence batch creation", () => {
    it("rejects unauthenticated batch requests with 401", async () => {
      const res = await evidencePOST(
        new Request("http://localhost:3000/api/evidence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: [makePdfSaveItem(0)] }),
        })
      );
      expect(res.status).toBe(401);
    });

    it("validates batch payloads and rejects empty, oversized, malformed, and duplicate-importId batches", async () => {
      const owner = await createTestUser();

      const emptyRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: [] }),
          },
          owner.cookie
        )
      );
      expect(emptyRes.status).toBe(400);

      const oversized = Array.from({ length: 101 }, (_, i) => makePdfSaveItem(i));
      const oversizedRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: oversized }),
          },
          owner.cookie
        )
      );
      expect(oversizedRes.status).toBe(400);

      const duplicateImportIds = [makePdfSaveItem(0), makePdfSaveItem(0)];
      const dupRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: duplicateImportIds }),
          },
          owner.cookie
        )
      );
      expect(dupRes.status).toBe(400);

      const invalidItemRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              items: [{ type: "experience", title: "", verifiedSummary: "Missing title" }],
            }),
          },
          owner.cookie
        )
      );
      expect(invalidItemRes.status).toBe(400);
    });

    it("persists a batch of evidence items and bullets in a single transaction scoped to the user", async () => {
      const owner = await createTestUser();
      const other = await createTestUser();
      const items = [makePdfSaveItem(0), makePdfSaveItem(1), makePdfSaveItem(2)];

      const createManyItemsSpy = vi.spyOn(prisma.evidenceItem, "createMany");
      const createManyBulletsSpy = vi.spyOn(prisma.bullet, "createMany");

      const res = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
          },
          owner.cookie
        )
      );

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(3);
      expect(json.data.map((entry: { id: string }) => entry.id)).toEqual(
        items.map((item) => item.importId)
      );
      expect(json.data[0].bullets).toHaveLength(2);
      expect(json.data[0].tags).toEqual(["TypeScript", "PostgreSQL"]);
      expect(createManyItemsSpy).toHaveBeenCalledTimes(1);
      expect(createManyBulletsSpy).toHaveBeenCalledTimes(1);

      // Verify user scoping via GET /api/evidence
      const ownerListRes = await evidenceGET(
        authedRequest("http://localhost:3000/api/evidence", { method: "GET" }, owner.cookie)
      );
      const ownerListJson = await ownerListRes.json();
      expect(ownerListJson.data).toHaveLength(3);

      const otherListRes = await evidenceGET(
        authedRequest("http://localhost:3000/api/evidence", { method: "GET" }, other.cookie)
      );
      const otherListJson = await otherListRes.json();
      expect(otherListJson.data).toHaveLength(0);
    });

    it("supports raw array payloads, idempotent retries for the owner, and rejects cross-user importId conflicts with 409", async () => {
      const owner = await createTestUser();
      const other = await createTestUser();
      const items = [makePdfSaveItem(0), makePdfSaveItem(1)];

      const firstRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(items),
          },
          owner.cookie
        )
      );
      expect(firstRes.status).toBe(201);

      // Retry by the same owner is idempotent and does not duplicate items or bullets
      const retryRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
          },
          owner.cookie
        )
      );
      expect(retryRes.status).toBe(200);
      const retryJson = await retryRes.json();
      expect(retryJson.success).toBe(true);
      expect(retryJson.data).toHaveLength(2);
      expect(retryJson.data[0].bullets).toHaveLength(2);

      // Foreign user attempting to reuse owner's importId gets 409 and no data
      const conflictRes = await evidencePOST(
        authedRequest(
          "http://localhost:3000/api/evidence",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
          },
          other.cookie
        )
      );
      expect(conflictRes.status).toBe(409);
      const conflictJson = await conflictRes.json();
      expect(conflictJson.success).toBe(false);
      expect(conflictJson).not.toHaveProperty("data");
    });
  });

  describe("Evidence Bank ingest persistence (authenticated and guest mode)", () => {
    it("sends a single batched POST /api/evidence request in authenticated mode", async () => {
      const items = Array.from({ length: 6 }, (_, i) => makePdfSaveItem(i));
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe("/api/evidence");
        expect(init?.method).toBe("POST");
        const parsed = JSON.parse(String(init?.body));
        expect(parsed.items).toHaveLength(6);
        return new Response(JSON.stringify({ success: true, data: parsed.items }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      });

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: false,
        accountScope: { userId: "user-1", demoMode: false, scopeResolved: true },
        fetchImpl: fetchMock as unknown as typeof fetch,
      });

      expect(failed).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("saves valid peers through the authenticated route despite invalid fields and duplicate IDs", async () => {
      const owner = await createTestUser();
      const first = makePdfSaveItem(0);
      const malformed = { ...makePdfSaveItem(1), title: "" };
      const last = makePdfSaveItem(2);
      const duplicate = { ...first, title: "Duplicate entry" };
      const items = [first, malformed, duplicate, last];
      const storage = createMemoryStorage();
      const requests: string[][] = [];
      const fetchImpl: typeof fetch = async (input, init) => {
        expect(input).toBe("/api/evidence");
        const parsed = JSON.parse(String(init?.body)) as { items: PdfEvidenceSaveItem[] };
        requests.push(parsed.items.map((item) => item.title));
        return evidencePOST(authedRequest(
          "http://localhost:3000/api/evidence",
          init ?? {},
          owner.cookie
        ));
      };

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: false,
        accountScope: { userId: owner.user.id, demoMode: false, scopeResolved: true },
        fetchImpl,
        storage,
      });

      expect(failed).toEqual([malformed, duplicate]);
      expect(requests[0]).toEqual(items.map((item) => item.title));
      expect(requests.at(-1)).toEqual([first.title, last.title]);
      expect(requests.length).toBeLessThanOrEqual(3);
      const persisted = await prisma.evidenceItem.findMany({
        where: { userId: owner.user.id },
        orderBy: { id: "asc" },
      });
      expect(persisted.map((item) => item.id)).toEqual([first.importId, last.importId]);
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it("does not replay a batch if the 400 response does not identify valid failure positions", async () => {
      const items = [makePdfSaveItem(0), makePdfSaveItem(1)];
      const fetchImpl = vi.fn(async () => Response.json(
        { success: false, invalidItemIndices: [0, items.length] },
        { status: 400 }
      ));

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: false,
        accountScope: { userId: "user-1", demoMode: false, scopeResolved: true },
        fetchImpl,
      });

      expect(failed).toEqual(items);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("returns failed items without touching guest storage when authenticated save fails", async () => {
      const items = [makePdfSaveItem(0), makePdfSaveItem(1)];
      const storage = createMemoryStorage();
      const fetchMock = vi.fn(
        async () =>
          new Response(JSON.stringify({ success: false, error: "Server error" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
      );

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: false,
        accountScope: { userId: "user-1", demoMode: false, scopeResolved: true },
        fetchImpl: fetchMock as unknown as typeof fetch,
        storage,
      });

      expect(failed).toEqual(items);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it("batch-appends all extracted items and writes localStorage once in guest/demo mode", async () => {
      const existing = [
        {
          id: "guest-evi-existing-1",
          userId: "guest",
          type: "experience",
          title: "Existing Item",
          verifiedSummary: "Already in storage",
          tags: [],
          status: "verified",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          bullets: [],
        },
      ];
      const storage = createMemoryStorage({
        resumeforge_guest_evidence: JSON.stringify(existing),
      });
      const items = Array.from({ length: 5 }, (_, i) => makePdfSaveItem(i));
      const fetchMock = vi.fn();

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: true,
        accountScope: { userId: null, demoMode: true, scopeResolved: true },
        fetchImpl: fetchMock as unknown as typeof fetch,
        storage,
      });

      expect(failed).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.getItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledTimes(1);

      const saved = JSON.parse(storage.store.get("resumeforge_guest_evidence") ?? "[]");
      expect(saved).toHaveLength(6);
      expect(saved.slice(0, 5).map((entry: { id: string }) => entry.id)).toEqual(
        items.map((item) => `guest-evi-${item.importId}`)
      );
      expect(saved[5].id).toBe("guest-evi-existing-1");

      // Re-importing the exact same items skips rewriting localStorage
      storage.getItem.mockClear();
      storage.setItem.mockClear();
      const addedOnRetry = appendGuestEvidenceItemsToStorage(items, storage);
      expect(addedOnRetry).toEqual([]);
      expect(storage.getItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it("falls back to a single guest localStorage write on 401 when scope is resolved as guest", async () => {
      const items = [makePdfSaveItem(0), makePdfSaveItem(1), makePdfSaveItem(2)];
      const storage = createMemoryStorage();
      const fetchMock = vi.fn(
        async () =>
          new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })
      );

      const failed = await persistPdfEvidenceItems(items, {
        demoMode: false,
        accountScope: { userId: null, demoMode: false, scopeResolved: true },
        fetchImpl: fetchMock as unknown as typeof fetch,
        storage,
      });

      expect(failed).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.getItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledTimes(1);

      const saved = JSON.parse(storage.store.get("resumeforge_guest_evidence") ?? "[]");
      expect(saved).toHaveLength(3);
    });
  });
});
