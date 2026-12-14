import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/command-search/route";

const { viewer, jobs, variants, evidence, resumes } = vi.hoisted(() => ({
  viewer: vi.fn(),
  jobs: vi.fn(),
  variants: vi.fn(),
  evidence: vi.fn(),
  resumes: vi.fn(),
}));
vi.mock("@/lib/security/auth-request", () => ({ getRequestUserId: viewer }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    job: { findMany: jobs },
    resumeVariant: { findMany: variants },
    evidenceItem: { findMany: evidence },
    resume: { findMany: resumes },
  },
}));

function search(body: string) {
  return POST(new Request("http://localhost/api/command-search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  }));
}

const lookups = [jobs, variants, evidence, resumes];

describe("POST /api/command-search", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.mockResolvedValue("owner");
    for (const lookup of lookups) lookup.mockResolvedValue([]);
  });

  it("skips all lookups for guests and empty queries", async () => {
    viewer.mockResolvedValueOnce(null);
    for (const query of ["engineer", "  "]) {
      const response = await search(JSON.stringify({ query, userId: "owner" }));
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.json()).toEqual({ items: [] });
    }
    for (const lookup of lookups) expect(lookup).not.toHaveBeenCalled();
  });

  it("rejects malformed and oversized queries before searching", async () => {
    for (const body of ["{", "{}", '{"query":123}', JSON.stringify({ query: "x".repeat(101) })]) {
      const response = await search(body);
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    for (const lookup of lookups) expect(lookup).not.toHaveBeenCalled();
  });

  it("limits title searches to accessible records and returns only labels and context", async () => {
    const job = { roleTitle: "Engineer", company: "Acme" };
    jobs.mockResolvedValue([{ id: "j", ...job, rawDescription: "private" }]);
    variants.mockResolvedValue([{ id: "v", variantTitle: "Engineering", job }]);
    evidence.mockResolvedValue([{ id: "e", title: "Engineer", organization: "Corp" }]);
    resumes.mockResolvedValue([{ id: "r", title: "Engineer CV", typstSource: "private" }]);
    const response = await search(JSON.stringify({ query: " Eng ", userId: "other" }));
    const userId = "owner";
    const match = { contains: "Eng", mode: "insensitive" };
    const active = { not: "ARCHIVED" };
    const visibleJob = {
      status: active,
      OR: [
        { userId, applications: { none: { userId, status: "ARCHIVED" } } },
        { userId: null, applications: { some: { userId, status: active } } },
      ],
    };
    for (const lookup of lookups) expect(lookup.mock.calls[0][0].take).toBe(3);
    expect(jobs.mock.calls[0][0].where).toEqual({
      AND: [visibleJob, { OR: [{ roleTitle: match }, { company: match }] }],
    });
    expect(variants.mock.calls[0][0].where).toEqual({
      masterResume: { userId }, job: visibleJob, status: active, variantTitle: match,
    });
    expect(evidence.mock.calls[0][0].where).toEqual({
      userId, status: { not: "archived" }, title: match,
    });
    expect(resumes.mock.calls[0][0].where).toEqual({ userId, title: match });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ items: [
      { kind: "job", id: "j", title: "Engineer", context: "Acme" },
      { kind: "variant", id: "v", title: "Engineering", context: "Engineer · Acme" },
      { kind: "evidence", id: "e", title: "Engineer", context: "Corp" },
      { kind: "resume", id: "r", title: "Engineer CV" },
    ] });
  });

  it("treats SQL pattern characters as literal text", async () => {
    await search(JSON.stringify({ query: "a_b%\\c" }));
    expect(resumes.mock.calls[0][0].where.title.contains).toBe("a\\_b\\%\\\\c");
  });

  it("withholds database error details", async () => {
    evidence.mockRejectedValue(new Error("private details"));
    const response = await search('{"query":"eng"}');
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain("private details");
  });
});
