import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/recent/route";

const { viewer, jobs, variants } = vi.hoisted(() => ({
  viewer: vi.fn(),
  jobs: vi.fn(),
  variants: vi.fn(),
}));
vi.mock("@/lib/security/auth-request", () => ({ getRequestUserId: viewer }));
vi.mock("@/lib/prisma", () => ({
  prisma: { job: { findMany: jobs }, resumeVariant: { findMany: variants } },
}));

function recent(query: string) {
  return GET(new Request(`http://localhost/api/recent?${query}`));
}

describe("GET /api/recent", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    viewer.mockResolvedValue("owner");
    jobs.mockResolvedValue([]);
    variants.mockResolvedValue([]);
  });

  it("does not read records for guests even if an account ID is supplied", async () => {
    viewer.mockResolvedValue(null);
    const response = await recent("userId=owner&job=J1&variant=R2");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ items: [] });
    expect(jobs).not.toHaveBeenCalled();
    expect(variants).not.toHaveBeenCalled();
  });

  it("selects only current labels under the authenticated owner's access filters", async () => {
    jobs.mockResolvedValue([{ id: "J1", roleTitle: "Engineer", company: "Acme" }]);
    variants.mockResolvedValue([{ id: "R2", variantTitle: "Engineering resume" }]);
    const query = "userId=other&variant=R2&job=J1&variant=R2&job=gone&variant=revoked";
    const response = await recent(query);
    const visibleJob = {
      OR: [{ userId: null }, { userId: "owner" }],
      status: { not: "ARCHIVED" },
      applications: { none: { userId: "owner", status: "ARCHIVED" } },
    };
    expect(jobs).toHaveBeenCalledWith({
      where: { id: { in: ["J1", "gone"] }, ...visibleJob },
      select: { id: true, roleTitle: true, company: true },
    });
    expect(variants).toHaveBeenCalledWith({
      where: {
        id: { in: ["R2", "revoked"] },
        masterResume: { userId: "owner" },
        job: visibleJob,
      },
      select: { id: true, variantTitle: true },
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      items: [
        { kind: "variant", id: "R2", title: "Engineering resume" },
        { kind: "job", id: "J1", title: "Engineer (Acme)" },
      ],
    });

    jobs.mockResolvedValue([{ id: "J1", roleTitle: "New title", company: null }]);
    variants.mockResolvedValue([]);
    expect(await (await recent(query)).json()).toEqual({
      items: [{ kind: "job", id: "J1", title: "New title" }],
    });
  });

  it("bounds both lookups to six distinct valid references combined", async () => {
    await recent("job=bad..id&variant=%2F&job=1&job=1&variant=1&job=2&job=3&job=4&job=5&variant=6");
    expect(jobs.mock.calls[0][0].where.id.in).toEqual(["1", "2", "3", "4", "5"]);
    expect(variants.mock.calls[0][0].where.id.in).toEqual(["1"]);
  });

  it("returns an uncached generic error when the lookup fails", async () => {
    jobs.mockRejectedValue(new Error("private details"));
    const response = await recent("job=J1");
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toContain("private details");
    expect(variants).not.toHaveBeenCalled();
  });
});
