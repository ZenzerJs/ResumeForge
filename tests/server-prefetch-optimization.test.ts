import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { resetMockStore } from "@/lib/db-mock";
import { createSessionToken } from "@/lib/security/session";
import { invalidateSessionVersionCache } from "@/lib/security/auth-request";
import {
  clearClientCache,
  EVIDENCE_CACHE_KEY,
  fetchMasterResumeCached,
  invalidateResumesCache,
  MASTER_RESUME_CACHE_KEY,
  RESUMES_CACHE_KEY,
  seedClientCache,
} from "@/lib/client-cache";
import { GET as getResumesRoute } from "@/app/api/resumes/route";

const mockGetServerUserId = vi.fn<() => Promise<string | null>>();

vi.mock("@/lib/security/server-session", () => ({
  getServerUserId: () => mockGetServerUserId(),
}));

import * as resumesDb from "@/lib/db/resumes";
import * as factsExtract from "@/lib/facts/extract";
import {
  prefetchLibraryEvidence,
  prefetchResumesAndEvidence,
  prefetchTrackerResumesAndEvidence,
} from "@/lib/workspace/server-prefetch";

describe("SSR prefetch optimization (evidence dedupe & tracker lightweight prefetch)", () => {
  beforeEach(() => {
    resetMockStore();
    invalidateSessionVersionCache();
    clearClientCache();
    mockGetServerUserId.mockReset();
    delete process.env.DEMO_MODE;
    process.env.APP_ACCESS_SECRET = "test-prefetch-secret-1234567890";
  });

  it("prefetchLibraryEvidence serializes evidence once for guests and omits ?status=active", async () => {
    mockGetServerUserId.mockResolvedValue(null);

    const entries = await prefetchLibraryEvidence();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.key).toBe(EVIDENCE_CACHE_KEY);
    expect(entries[0]?.value).toEqual({ success: true, data: [], guest: true });
    expect(entries.some((e) => e.key.includes("status=active"))).toBe(false);
  });

  it("prefetchLibraryEvidence serializes full evidence once for authenticated users without duplicating active items", async () => {
    const user = await prisma.user.create({
      data: {
        email: "lib-dedupe@example.com",
        username: "lib_dedupe",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    mockGetServerUserId.mockResolvedValue(user.id);

    await prisma.evidenceItem.create({
      data: {
        userId: user.id,
        type: "experience",
        title: "Active Verified Item",
        verifiedSummary: "Built APIs",
        status: "verified",
      },
    });
    await prisma.evidenceItem.create({
      data: {
        userId: user.id,
        type: "project",
        title: "Draft Item",
        verifiedSummary: "Draft project",
        status: "draft",
      },
    });
    await prisma.evidenceItem.create({
      data: {
        userId: user.id,
        type: "experience",
        title: "Archived Item",
        verifiedSummary: "Old work",
        status: "archived",
      },
    });

    const entries = await prefetchLibraryEvidence();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.key).toBe(EVIDENCE_CACHE_KEY);
    expect(entries.some((e) => e.key === `${EVIDENCE_CACHE_KEY}?status=active`)).toBe(false);

    const payload = entries[0]?.value as {
      success: boolean;
      data: Array<{ title: string; status: string }>;
      counts?: { verified: number; draft: number; archived: number; active: number; total: number };
    };
    expect(payload.success).toBe(true);
    expect(payload.data).toHaveLength(3);
    expect(payload.data.map((item) => item.status).sort()).toEqual([
      "archived",
      "draft",
      "verified",
    ]);
    expect(payload.counts).toMatchObject({
      verified: 1,
      draft: 1,
      archived: 1,
      active: 2,
      total: 3,
    });
  });

  it("prefetchTrackerResumesAndEvidence returns minimal master resume text and skips full resumes & tailoring validation", async () => {
    const user = await prisma.user.create({
      data: {
        email: "tracker-opt@example.com",
        username: "tracker_opt",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    mockGetServerUserId.mockResolvedValue(user.id);

    const master = await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Master Resume",
        typstSource: "= Master Typst Content",
        isMaster: true,
        isProtected: true,
        factSnapshot: { companies: ["Acme"], skills: ["TypeScript"] },
      },
    });
    await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Tailored Variant 1",
        typstSource: "= Non-Master Variant",
        isMaster: false,
        isProtected: false,
      },
    });
    await prisma.evidenceItem.create({
      data: {
        userId: user.id,
        type: "experience",
        title: "Platform Engineer",
        verifiedSummary: "Scaled systems",
        status: "verified",
      },
    });

    const getResumesSpy = vi.spyOn(resumesDb, "getResumes");
    const validationSpy = vi.spyOn(factsExtract, "buildTailoringValidationContext");

    const entries = await prefetchTrackerResumesAndEvidence();

    expect(getResumesSpy).not.toHaveBeenCalled();
    expect(validationSpy).not.toHaveBeenCalled();
    getResumesSpy.mockRestore();
    validationSpy.mockRestore();

    expect(entries.map((e) => e.key)).toEqual([MASTER_RESUME_CACHE_KEY, EVIDENCE_CACHE_KEY]);
    expect(entries.some((e) => e.key === RESUMES_CACHE_KEY)).toBe(false);

    const masterPayload = entries[0]?.value as {
      success: boolean;
      data: Array<Record<string, unknown>>;
      validationContext?: unknown;
    };
    expect(masterPayload.success).toBe(true);
    expect(masterPayload.validationContext).toBeUndefined();
    expect(masterPayload.data).toEqual([
      {
        id: master.id,
        isMaster: true,
        typstSource: "= Master Typst Content",
      },
    ]);
    expect("factSnapshot" in masterPayload.data[0]!).toBe(false);
    expect("title" in masterPayload.data[0]!).toBe(false);
  });

  it("prefetchTrackerResumesAndEvidence falls back to the latest non-master resume when no master exists", async () => {
    const user = await prisma.user.create({
      data: {
        email: "tracker-fallback@example.com",
        username: "tracker_fallback",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    mockGetServerUserId.mockResolvedValue(user.id);

    const older = await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Older Draft",
        typstSource: "= Older Draft",
        isMaster: false,
        updatedAt: new Date("2026-01-01T00:00:00Z"),
      },
    });
    const newer = await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Newer Draft",
        typstSource: "= Newer Draft",
        isMaster: false,
        updatedAt: new Date("2026-06-01T00:00:00Z"),
      },
    });
    expect(older.id).not.toBe(newer.id);

    const entries = await prefetchTrackerResumesAndEvidence();
    const masterPayload = entries[0]?.value as {
      data: Array<{ id: string; isMaster: boolean; typstSource: string }>;
    };
    expect(masterPayload.data).toEqual([
      {
        id: newer.id,
        isMaster: false,
        typstSource: "= Newer Draft",
      },
    ]);
  });

  it("prefetchTrackerResumesAndEvidence seeds guest payloads when unauthenticated", async () => {
    mockGetServerUserId.mockResolvedValue(null);

    const entries = await prefetchTrackerResumesAndEvidence();

    expect(entries.map((e) => e.key)).toEqual([MASTER_RESUME_CACHE_KEY, EVIDENCE_CACHE_KEY]);
    expect(entries[0]?.value).toEqual({ success: true, data: [], guest: true });
    expect(entries[1]?.value).toEqual({ success: true, data: [], guest: true });
  });

  it("prefetchResumesAndEvidence still seeds full resumes and validationContext for editor/tailor routes", async () => {
    const user = await prisma.user.create({
      data: {
        email: "editor-full@example.com",
        username: "editor_full",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    mockGetServerUserId.mockResolvedValue(user.id);

    await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Master Resume",
        typstSource: "= Master Typst",
        isMaster: true,
        isProtected: true,
        factSnapshot: {
          identity: { name: "Jane Doe" },
          experiences: [],
          projects: [],
          skills: ["TypeScript"],
          education: [],
          metrics: [],
        },
      },
    });
    await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Variant Resume",
        typstSource: "= Variant Typst",
        isMaster: false,
      },
    });

    const entries = await prefetchResumesAndEvidence();
    expect(entries.map((e) => e.key)).toEqual([RESUMES_CACHE_KEY, EVIDENCE_CACHE_KEY]);
    const resumesPayload = entries[0]?.value as {
      success: boolean;
      data: Array<{ title: string }>;
      validationContext: unknown;
    };
    expect(resumesPayload.success).toBe(true);
    expect(resumesPayload.data).toHaveLength(2);
    expect(resumesPayload.validationContext).not.toBeNull();
  });

  it("GET /api/resumes?fields=master returns minimal master resume text with validationContext null", async () => {
    const user = await prisma.user.create({
      data: {
        email: "api-master@example.com",
        username: "api_master",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    const token = await createSessionToken(user.id, Date.now(), 0);
    const headers = { cookie: `rf_session=${token}` };

    const master = await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Master",
        typstSource: "= Minimal Master",
        isMaster: true,
        isProtected: true,
        factSnapshot: { skills: ["Rust"] },
      },
    });
    await prisma.resume.create({
      data: {
        userId: user.id,
        title: "Secondary",
        typstSource: "= Secondary",
        isMaster: false,
      },
    });

    const res = await getResumesRoute(
      new Request("http://localhost/api/resumes?fields=master", { headers })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("private");
    const json = await res.json();
    expect(json).toEqual({
      success: true,
      data: [{ id: master.id, isMaster: true, typstSource: "= Minimal Master" }],
      validationContext: null,
    });
  });

  it("fetchMasterResumeCached hits seeded cache and is invalidated by invalidateResumesCache", async () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    const originalFetch = globalThis.fetch;
    (globalThis as { window?: unknown }).window = {};
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: [{ id: "m2", isMaster: true, typstSource: "= Refetched Master" }],
      }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    try {
      seedClientCache(MASTER_RESUME_CACHE_KEY, {
        success: true,
        data: [{ id: "m1", isMaster: true, typstSource: "= Seeded Master" }],
      });

      const cached = await fetchMasterResumeCached<{
        success: boolean;
        data: Array<{ id: string; typstSource: string }>;
      }>();
      expect(cached.data[0]?.typstSource).toBe("= Seeded Master");
      expect(mockFetch).not.toHaveBeenCalled();

      invalidateResumesCache();

      const refetched = await fetchMasterResumeCached<{
        success: boolean;
        data: Array<{ id: string; typstSource: string }>;
      }>();
      expect(refetched.data[0]?.typstSource).toBe("= Refetched Master");
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(MASTER_RESUME_CACHE_KEY);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = originalWindow;
      }
    }
  });
});
