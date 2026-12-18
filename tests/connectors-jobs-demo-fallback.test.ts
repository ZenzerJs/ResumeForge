import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { findManyMock, countMock, ftsMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  countMock: vi.fn(),
  ftsMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    ingestedJob: {
      findMany: findManyMock,
      count: countMock,
    },
  },
}));

vi.mock("@/lib/db/search-fts", () => ({
  findFtsMatchingIngestedJobIds: ftsMock,
}));

vi.mock("@/lib/security/auth-request", () => ({
  getRequestUserId: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/scoring/user-evidence", () => ({
  loadScoringEvidence: vi.fn().mockResolvedValue({
    candidateSkills: [],
    evidenceItemsForMatching: [],
  }),
}));

import { GET } from "@/app/api/connectors/jobs/route";

describe("GET /api/connectors/jobs DEMO_MODE fallback", () => {
  const originalDemoMode = process.env.DEMO_MODE;

  beforeEach(() => {
    vi.clearAllMocks();
    ftsMock.mockResolvedValue(null);
  });

  afterEach(() => {
    if (originalDemoMode === undefined) {
      delete process.env.DEMO_MODE;
    } else {
      process.env.DEMO_MODE = originalDemoMode;
    }
  });

  it("returns 200 with demo job fixtures when DEMO_MODE=true and Postgres throws", async () => {
    process.env.DEMO_MODE = "true";
    findManyMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:5432"));

    const res = await GET(new NextRequest("http://localhost/api/connectors/jobs?limit=40&page=1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.demoFallback).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.meta.total).toBe(body.data.length);
    for (const item of body.data as Record<string, unknown>[]) {
      expect(item).not.toHaveProperty("descriptionHtml");
      expect(typeof item.description).toBe("string");
    }
  });

  it("returns 200 with filtered demo job fixtures when DEMO_MODE=true and Postgres is empty", async () => {
    process.env.DEMO_MODE = "true";
    findManyMock.mockResolvedValueOnce([]);
    countMock.mockResolvedValueOnce(0);

    const res = await GET(
      new NextRequest("http://localhost/api/connectors/jobs?company=Shopify&workplace=REMOTE")
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.demoFallback).toBe(true);
    expect(body.data.length).toBe(1);
    expect(body.data[0].companyName).toBe("Shopify");
  });

  it("still returns 500 when DEMO_MODE is false and Postgres throws", async () => {
    process.env.DEMO_MODE = "false";
    findManyMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:5432"));

    const res = await GET(new NextRequest("http://localhost/api/connectors/jobs"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("still validates source parameter with 400 in DEMO_MODE", async () => {
    process.env.DEMO_MODE = "true";
    const res = await GET(new NextRequest("http://localhost/api/connectors/jobs?source=BOGUS"));
    expect(res.status).toBe(400);
  });
});
