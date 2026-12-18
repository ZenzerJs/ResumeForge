import { describe, it, expect, afterAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createJob, deleteJob, getJobsList } from "@/lib/db/jobs";
import { upsertApplication } from "@/lib/db/applications";
import { matchesWorkplaceFilter } from "@/lib/ingestion/helpers";
import { createTestUser } from "./helpers/auth";

describe("matchesWorkplaceFilter", () => {
  it("classifies remote, hybrid, and on-site from notes", () => {
    expect(matchesWorkplaceFilter("Location: Remote | Date Posted: 1 day ago", "remote")).toBe(true);
    expect(matchesWorkplaceFilter("Location: Chicago, IL (Hybrid)", "hybrid")).toBe(true);
    expect(matchesWorkplaceFilter("Location: Austin, TX", "onsite")).toBe(true);
    expect(matchesWorkplaceFilter("Location: Remote", "onsite")).toBe(false);
    expect(matchesWorkplaceFilter("Location: Austin, TX", "remote")).toBe(false);
    expect(matchesWorkplaceFilter("Location: Remote", "all")).toBe(true);
  });
});

describe("getJobsList location and workplace filters", () => {
  const createdIds: string[] = [];
  let userId: string;

  it("filters by location substring and workplace type", async () => {
    const { user } = await createTestUser();
    userId = user.id;

    const chicago = await createJob({
      userId,
      company: "LocFilter Chicago Co",
      roleTitle: "Engineer",
      rawDescription: "TypeScript required.",
      notes: "Location: Chicago, IL | Date Posted: 1 day ago",
    });
    const remote = await createJob({
      userId,
      company: "LocFilter Remote Co",
      roleTitle: "Engineer",
      rawDescription: "TypeScript required.",
      notes: "Location: Remote | Date Posted: 1 day ago",
    });
    const hybrid = await createJob({
      userId,
      company: "LocFilter Hybrid Co",
      roleTitle: "Engineer",
      rawDescription: "TypeScript required.",
      notes: "Location: New York, NY (Hybrid) | Date Posted: 1 day ago",
    });
    createdIds.push(chicago.id, remote.id, hybrid.id);

    const byCity = await getJobsList({ q: "LocFilter", location: "Chicago", userId });
    expect(byCity.data.map((j) => j.company)).toEqual(["LocFilter Chicago Co"]);

    const byRemote = await getJobsList({ q: "LocFilter", workplace: "remote", userId });
    expect(byRemote.data.map((j) => j.company)).toEqual(["LocFilter Remote Co"]);

    const byHybrid = await getJobsList({ q: "LocFilter", workplace: "hybrid", userId });
    expect(byHybrid.data.map((j) => j.company)).toEqual(["LocFilter Hybrid Co"]);

    const byOnsite = await getJobsList({ q: "LocFilter", workplace: "onsite", userId });
    expect(byOnsite.data.map((j) => j.company)).toEqual(["LocFilter Chicago Co"]);
  });

  afterAll(async () => {
    await Promise.all(createdIds.map((id) => deleteJob(id, userId)));
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });
});

describe("getJobsList beyond the old 200-row cap", () => {
  const token = `CapProbe${Date.now()}`;

  afterAll(async () => {
    await prisma.job.deleteMany({
      where: {
        OR: [{ company: { contains: "CapProbe" } }, { company: "CountProbe" }],
      },
    });
  });

  it("counts every matching job, not only the first 200", async () => {
    for (let i = 0; i < 201; i++) {
      await createJob({
        company: `${token} Co`,
        roleTitle: `${token} Role ${i}`,
        rawDescription: "TypeScript required.",
      });
    }

    const list = await getJobsList({ q: token, limit: 40 });
    expect(list.meta.total).toBe(201);
    expect(list.meta.totalPages).toBe(6);
    expect(list.data).toHaveLength(40);
  }, 120_000);

  it("counts applied and interviewing across the full set, not the current page", async () => {
    const { user } = await createTestUser();
    await createJob({
      company: "CountProbe",
      roleTitle: "Saved seat",
      rawDescription: "TypeScript required.",
    });
    const applied = await createJob({
      company: "CountProbe",
      roleTitle: "Applied seat",
      rawDescription: "TypeScript required.",
    });
    const interviewing = await createJob({
      company: "CountProbe",
      roleTitle: "Interview seat",
      rawDescription: "TypeScript required.",
    });
    await upsertApplication(user.id, applied.id, { status: "APPLIED" });
    await upsertApplication(user.id, interviewing.id, { status: "INTERVIEWING" });

    const page = await getJobsList({ q: "CountProbe", userId: user.id, limit: 1, page: 1 });
    expect(page.data).toHaveLength(1);
    expect(page.meta.total).toBe(3);
    expect(page.meta.counts).toEqual({ applied: 2, interviewing: 1 });
  });
});

describe("getJobsList location exclusion and Phase 1 query bounds", () => {
  const createdIds: string[] = [];
  let userId: string | undefined;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdIds.length > 0 && userId) {
      await Promise.all(createdIds.map((id) => deleteJob(id, userId)));
    }
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  it("never matches company or roleTitle alone for location while matching notes and rawDescription", async () => {
    const { user } = await createTestUser();
    userId = user.id;

    const companyOnly = await createJob({
      userId,
      company: "LocExcl Chicago Logistics",
      roleTitle: "Chicago Principal Engineer",
      rawDescription: "Remote distributed systems role.",
      notes: "Location: Austin, TX | Date Posted: 1 day ago",
    });
    const notesMatch = await createJob({
      userId,
      company: "LocExcl Midwest Co",
      roleTitle: "Backend Engineer",
      rawDescription: "TypeScript and PostgreSQL.",
      notes: "Location: Chicago, IL | Date Posted: 1 day ago",
    });
    const descMatch = await createJob({
      userId,
      company: "LocExcl Pasted Co",
      roleTitle: "Fullstack Engineer",
      rawDescription: "Join our Chicago engineering office to build APIs.",
      notes: null,
    });
    createdIds.push(companyOnly.id, notesMatch.id, descMatch.id);

    const res = await getJobsList({ q: "LocExcl", location: "Chicago", userId });
    const ids = res.data.map((j) => j.id);
    expect(ids).toContain(notesMatch.id);
    expect(ids).toContain(descMatch.id);
    expect(ids).not.toContain(companyOnly.id);
    expect(res.meta.total).toBe(2);
  });

  it("uses PostgreSQL Phase 1 $queryRaw without unbounded findMany or Phase 1 extractedRequirements", async () => {
    const { user } = await createTestUser();
    const uid = user.id;
    const jobA = await createJob({
      userId: uid,
      company: "BoundedProbe Co",
      roleTitle: "Engineer A",
      rawDescription: "TypeScript required.",
    });
    const jobB = await createJob({
      userId: uid,
      company: "BoundedProbe Co",
      roleTitle: "Engineer B",
      rawDescription: "PostgreSQL required.",
    });

    const prismaWithRaw = prisma as unknown as { $queryRaw?: (...args: unknown[]) => Promise<unknown> };
    const hadOwnQueryRaw = Object.prototype.hasOwnProperty.call(prismaWithRaw, "$queryRaw");
    const originalQueryRaw = prismaWithRaw.$queryRaw;

    try {
      // 1. When $queryRaw returns Phase 1 rows (real Postgres path), findMany must only run
      //    once for Phase 2 hydration with <= limit IDs.
      const findManySpy = vi.spyOn(prisma.job, "findMany");
      const queryRawMock = vi.fn().mockResolvedValueOnce([
        { total: 2, applied_count: 1, interviewing_count: 0, job_id: jobB.id },
      ]);
      prismaWithRaw.$queryRaw = queryRawMock;

      const pgRes = await getJobsList({ userId: uid, limit: 1, page: 1 });
      expect(pgRes.meta.total).toBe(2);
      expect(pgRes.meta.totalPages).toBe(2);
      expect(pgRes.meta.counts).toEqual({ applied: 1, interviewing: 0 });
      expect(pgRes.data.map((j) => j.id)).toEqual([jobB.id]);
      expect(queryRawMock).toHaveBeenCalledTimes(1);

      expect(findManySpy).toHaveBeenCalledTimes(1);
      const phase2Args = findManySpy.mock.calls[0]?.[0] as {
        where?: { id?: { in?: string[] } };
        omit?: Record<string, boolean>;
      };
      expect(phase2Args?.where?.id?.in).toEqual([jobB.id]);
      expect(phase2Args?.where?.id?.in?.length).toBeLessThanOrEqual(1);
      expect(phase2Args?.omit).toMatchObject({
        rawDescription: true,
        normalized: true,
        formattedJd: true,
      });

      // 2. Even in the unit-test fallback path (when $queryRaw is mocked/unavailable),
      //    Phase 1 select must never fetch extractedRequirements JSON.
      findManySpy.mockClear();
      prismaWithRaw.$queryRaw = vi.fn().mockResolvedValue(undefined);

      const fallbackRes = await getJobsList({ q: "BoundedProbe", userId: uid, limit: 1, page: 1 });
      expect(fallbackRes.data).toHaveLength(1);
      expect(fallbackRes.meta.total).toBe(2);
      expect(findManySpy).toHaveBeenCalledTimes(2);
      const phase1FallbackSelect = (
        findManySpy.mock.calls[0]?.[0] as { select?: Record<string, unknown> }
      )?.select;
      expect(phase1FallbackSelect).toBeDefined();
      expect(phase1FallbackSelect?.extractedRequirements).toBeUndefined();
    } finally {
      if (hadOwnQueryRaw) {
        prismaWithRaw.$queryRaw = originalQueryRaw;
      } else {
        delete prismaWithRaw.$queryRaw;
      }
      await Promise.all([deleteJob(jobA.id, uid), deleteJob(jobB.id, uid)]);
      await prisma.user.deleteMany({ where: { id: uid } });
    }
  });
});

