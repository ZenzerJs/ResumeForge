import { describe, it, expect, beforeAll, vi } from "vitest";
import { POST as syncHandler } from "@/app/api/jobs/sync-pittcsc/route";
import { POST as promoteHandler } from "@/app/api/jobs/promote-discovered/route";
import { GET as getDiscoveredHandler } from "@/app/api/jobs/discovered/route";
import { prisma } from "@/lib/prisma";
import { postingTime } from "@/lib/jobs/expiry";
import { authedRequest, createTestUser } from "./helpers/auth";

describe("Pitt CSC / Simplify Ingestion & Promotion API", () => {
  beforeAll(async () => {
    await prisma.discoveredJob.deleteMany({ where: { company: "Stripe" } });
  });

  it("syncs GFM markdown table into DiscoveredJob records", async () => {
    const sampleMarkdown = `
| Company | Role | Location | Application Link | Date Posted |
| :--- | :--- | :--- | :--- | :--- |
| **[Stripe](https://stripe.com)** | Backend Intern | Seattle, WA | [Apply](https://simplify.jobs/p/stripe1) | 12 hours ago |
`;

    const req = new Request("http://localhost/api/jobs/sync-pittcsc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.JOB_SYNC_SECRET}`,
      },
      body: JSON.stringify({ rawMarkdown: sampleMarkdown }),
    });

    const res = await syncHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.processed).toBe(1);

    // Verify in DB
    const discovered = await prisma.discoveredJob.findFirst({
      where: { company: "Stripe" },
    });
    expect(discovered).not.toBeNull();
    expect(discovered?.roleTitle).toBe("Backend Intern");
    expect(discovered?.datePostedAt).not.toBeNull();
    const expectedPostedAt = postingTime(discovered!.datePosted, discovered!.createdAt);
    expect(Math.abs(new Date(discovered!.datePostedAt!).getTime() - expectedPostedAt.getTime())).toBeLessThan(5_000);
  });

  it("retains source age across repeated relative and missing dates, and accepts a later-discovered original date", async () => {
    const secret = process.env.JOB_SYNC_SECRET;
    process.env.JOB_SYNC_SECRET = "expiry-test";
    const sync = async (date: string) => syncHandler(new Request("http://localhost/api/jobs/sync-pittcsc", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer expiry-test" },
      body: JSON.stringify({ rawMarkdown: `| Company | Role | Location | Application Link | Date Posted |\n| --- | --- | --- | --- | --- |\n| Expiry fixture | Engineer | Remote | [Apply](https://example.com/expiry-fixture) | ${date} |` }),
    }));
    try {
      expect((await sync("3 days ago")).status).toBe(200);
      const first = await prisma.discoveredJob.findFirst({ where: { company: "Expiry fixture" } });
      expect(first).not.toBeNull();
      expect(first?.datePostedAt).not.toBeNull();
      const firstExpected = postingTime(first!.datePosted, first!.createdAt);
      expect(Math.abs(new Date(first!.datePostedAt!).getTime() - firstExpected.getTime())).toBeLessThan(5_000);

      await sync("1 day ago");
      await sync("");
      const repeated = await prisma.discoveredJob.findUnique({ where: { id: first!.id } });
      expect(repeated?.datePosted).toBe("3 days ago");
      expect(repeated?.datePostedAt).not.toBeNull();
      const repeatedExpected = postingTime(repeated!.datePosted, repeated!.createdAt);
      expect(Math.abs(new Date(repeated!.datePostedAt!).getTime() - repeatedExpected.getTime())).toBeLessThan(5_000);

      await prisma.discoveredJob.update({ where: { id: first!.id }, data: { datePosted: null, datePostedAt: null } });
      const original = new Date(Date.now() - 80 * 86_400_000).toISOString();
      await sync(original);
      const learned = await prisma.discoveredJob.findUnique({ where: { id: first!.id } });
      expect(learned?.datePosted).toBe(original);
      expect(learned?.datePostedAt).not.toBeNull();
      expect(new Date(learned!.datePostedAt!).getTime()).toBe(Date.parse(original));
    } finally {
      if (secret === undefined) delete process.env.JOB_SYNC_SECRET; else process.env.JOB_SYNC_SECRET = secret;
      await prisma.discoveredJob.deleteMany({ where: { company: "Expiry fixture" } });
    }
  });

  it("fetches discovered jobs via GET /api/jobs/discovered", async () => {
    const req = new Request("http://localhost/api/jobs/discovered?search=Stripe");
    const res = await getDiscoveredHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.length).toBeGreaterThan(0);
  });

  it("filters discovered jobs by postedWithin", async () => {
    const req = new Request(
      "http://localhost/api/jobs/discovered?search=Stripe&postedWithin=1d",
    );
    const res = await getDiscoveredHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.meta.postedWithin).toBe("1d");
    // Stripe sample is "12 hours ago" — should remain in 1d window
    expect(json.data.some((j: { company: string }) => j.company === "Stripe")).toBe(true);
  });

  it("excludes expired rows and returns filtered results in a single query", async () => {
    const now = Date.now();
    const expiredAt = new Date(now - 75 * 86_400_000);
    const freshAt = new Date(now - 2 * 86_400_000);
    const recentCreatedAt = new Date(now - 3_600_000);

    await prisma.discoveredJob.createMany({
      data: [
        {
          externalId: "bounded-query-fresh",
          company: "BoundedQueryCo",
          roleTitle: "Fresh Intern",
          location: "Remote",
          applyUrl: "https://example.com/fresh",
          datePosted: "2 days ago",
          datePostedAt: freshAt,
          jobType: "Internship",
          isClosed: false,
          createdAt: recentCreatedAt,
        },
        {
          externalId: "bounded-query-expired",
          company: "BoundedQueryCo",
          roleTitle: "Expired Intern",
          location: "Remote",
          applyUrl: "https://example.com/expired",
          datePosted: expiredAt.toISOString(),
          datePostedAt: expiredAt,
          jobType: "Internship",
          isClosed: false,
          createdAt: recentCreatedAt,
        },
        {
          externalId: "bounded-query-legacy-fresh",
          company: "BoundedQueryCo",
          roleTitle: "Legacy Fresh Intern",
          location: "Remote",
          applyUrl: "https://example.com/legacy-fresh",
          datePosted: "2 days ago",
          datePostedAt: null,
          jobType: "Internship",
          isClosed: false,
          createdAt: recentCreatedAt,
        },
        {
          externalId: "bounded-query-legacy-expired",
          company: "BoundedQueryCo",
          roleTitle: "Legacy Expired Intern",
          location: "Remote",
          applyUrl: "https://example.com/legacy-expired",
          datePosted: "90 days ago",
          datePostedAt: null,
          jobType: "Internship",
          isClosed: false,
          createdAt: recentCreatedAt,
        },
      ],
    });

    const findManySpy = vi.spyOn(prisma.discoveredJob, "findMany");
    try {
      const resAll = await getDiscoveredHandler(
        new Request("http://localhost/api/jobs/discovered?search=BoundedQueryCo"),
      );
      expect(resAll.status).toBe(200);
      expect(findManySpy).toHaveBeenCalledTimes(1);
      const jsonAll = await resAll.json();
      expect(jsonAll.success).toBe(true);
      const titlesAll = jsonAll.data.map((j: { roleTitle: string }) => j.roleTitle);
      expect(titlesAll).toEqual(["Fresh Intern", "Legacy Fresh Intern"]);
      expect(jsonAll.meta.count).toBe(2);

      findManySpy.mockClear();
      const res1d = await getDiscoveredHandler(
        new Request("http://localhost/api/jobs/discovered?search=BoundedQueryCo&postedWithin=1d"),
      );
      expect(res1d.status).toBe(200);
      expect(findManySpy).toHaveBeenCalledTimes(1);
      const json1d = await res1d.json();
      expect(json1d.success).toBe(true);
      expect(json1d.data).toEqual([]);
      expect(json1d.meta.count).toBe(0);
    } finally {
      findManySpy.mockRestore();
      await prisma.discoveredJob.deleteMany({ where: { company: "BoundedQueryCo" } });
    }
  });

  it("fills the page after expired legacy rows, even across tied capture times", async () => {
    const company = "LegacyPageCo";
    const createdAt = new Date(Date.now() - 3600_000);
    const rows = Array.from({ length: 402 }, (_, index) => ({
      id: "legacy-row-" + String(index).padStart(3, "0"),
      externalId: "legacy-page-" + index,
      company,
      roleTitle: "Legacy Intern " + index,
      location: "Remote",
      applyUrl: "https://example.com/jobs/" + index,
      datePostedAt: null,
      datePosted: index >= 201 ? "90 days ago" : "2 hours ago",
      createdAt,
      jobType: "Internship",
      isClosed: false,
    }));
    await prisma.discoveredJob.createMany({ data: rows });
    try {
      const res = await getDiscoveredHandler(
        new Request("http://localhost/api/jobs/discovered?search=LegacyPageCo&postedWithin=1d"),
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.meta.count).toBe(200);
      expect(json.data.map((row: { id: string }) => row.id)).toEqual(
        rows.slice(1, 201).reverse().map((row) => row.id),
      );
    } finally {
      await prisma.discoveredJob.deleteMany({ where: { company } });
    }
  });

  it("promotes a discovered job into active Job tracker with status SAVED", async () => {
    const discovered = await prisma.discoveredJob.findFirst({
      where: { company: "Stripe" },
    });
    expect(discovered).not.toBeNull();

    const { cookie } = await createTestUser();
    const req = authedRequest(
      "http://localhost/api/jobs/promote-discovered",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discoveredJobId: discovered!.id }),
      },
      cookie
    );

    const res = await promoteHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.jobId).toBeTruthy();

    // Verify in active Job table
    const activeJob = await prisma.job.findUnique({
      where: { id: json.jobId },
    });
    expect(activeJob).not.toBeNull();
    expect(activeJob?.company).toBe("Stripe");
    expect(activeJob?.status).toBe("SAVED");
  });

  it("skips updates for unchanged rows and only updates on mutable field changes or legacy datePostedAt backfill", async () => {
    const company = "DiffSyncCo";
    const makeSyncReq = (rows: string[]) =>
      syncHandler(
        new Request("http://localhost/api/jobs/sync-pittcsc", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.JOB_SYNC_SECRET}`,
          },
          body: JSON.stringify({
            rawMarkdown: [
              "| Company | Role | Location | Application Link | Date Posted |",
              "| :--- | :--- | :--- | :--- | :--- |",
              ...rows,
            ].join("\n"),
          }),
        }),
      );

    const initialRow = `| **[${company}](https://example.com)** | Software Intern | Toronto, ON | [Apply](https://example.com/diff-sync-1) | 2 days ago |`;

    await prisma.discoveredJob.deleteMany({ where: { company } });

    const updateSpy = vi.spyOn(prisma.discoveredJob, "update");
    const originalDescriptor = Object.getOwnPropertyDescriptor(prisma, "$transaction");
    const originalTransaction = prisma.$transaction;
    const txSpy = vi.fn(originalTransaction);
    Object.defineProperty(prisma, "$transaction", {
      value: txSpy,
      configurable: true,
      writable: true,
    });

    try {
      // Initial sync creates the row without issuing updates
      const initialRes = await makeSyncReq([initialRow]);
      expect(initialRes.status).toBe(200);
      expect(await initialRes.json()).toEqual({ success: true, processed: 1 });
      expect(updateSpy).toHaveBeenCalledTimes(0);
      expect(txSpy).toHaveBeenCalledTimes(0);

      // Repeated identical sync (including relative date) issues 0 updates and 0 transactions
      updateSpy.mockClear();
      txSpy.mockClear();
      const repeatRes = await makeSyncReq([initialRow]);
      expect(repeatRes.status).toBe(200);
      expect(await repeatRes.json()).toEqual({ success: true, processed: 1 });
      expect(updateSpy).toHaveBeenCalledTimes(0);
      expect(txSpy).toHaveBeenCalledTimes(0);

      // Mutable field change (location) issues 1 update and 1 transaction
      updateSpy.mockClear();
      txSpy.mockClear();
      const movedRow = `| **[${company}](https://example.com)** | Software Intern | Vancouver, BC | [Apply](https://example.com/diff-sync-1) | 2 days ago |`;
      const movedRes = await makeSyncReq([movedRow]);
      expect(movedRes.status).toBe(200);
      expect(await movedRes.json()).toEqual({ success: true, processed: 1 });
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(txSpy).toHaveBeenCalledTimes(1);

      const afterMove = await prisma.discoveredJob.findFirst({ where: { company } });
      expect(afterMove?.location).toBe("Vancouver, BC");

      // Closing the listing (isClosed change) issues 1 update and 1 transaction
      updateSpy.mockClear();
      txSpy.mockClear();
      const closedRow = `| ~~${company}~~ | Software Intern | Vancouver, BC | [Apply](https://example.com/diff-sync-1) | 2 days ago |`;
      const closedRes = await makeSyncReq([closedRow]);
      expect(closedRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(txSpy).toHaveBeenCalledTimes(1);

      const afterClose = await prisma.discoveredJob.findFirst({ where: { company } });
      expect(afterClose?.isClosed).toBe(true);

      // Duplicate externalId rows in a single payload compare against latest queued state
      updateSpy.mockClear();
      txSpy.mockClear();
      const reopenedRow = `| ${company} | Software Intern | Waterloo, ON | [Apply](https://example.com/diff-sync-1) | 2 days ago |`;
      const dupRes = await makeSyncReq([reopenedRow, reopenedRow]);
      expect(dupRes.status).toBe(200);
      expect(await dupRes.json()).toEqual({ success: true, processed: 2 });
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(txSpy).toHaveBeenCalledTimes(1);

      // Conflicting duplicates in the same feed settle on the last mutable state.
      // The final state already matches the database; replay must not toggle it twice.
      updateSpy.mockClear();
      txSpy.mockClear();
      const netZero = await makeSyncReq([closedRow, reopenedRow]);
      expect(await netZero.json()).toEqual({ success: true, processed: 2 });
      expect(updateSpy).not.toHaveBeenCalled();
      expect(txSpy).not.toHaveBeenCalled();

      // Legacy row with datePostedAt: null is backfilled with 1 update, then skipped on repeat
      await prisma.discoveredJob.update({
        where: { id: afterClose!.id },
        data: { datePostedAt: null },
      });
      updateSpy.mockClear();
      txSpy.mockClear();
      const backfillRes = await makeSyncReq([reopenedRow]);
      expect(backfillRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(txSpy).toHaveBeenCalledTimes(1);

      const afterBackfill = await prisma.discoveredJob.findUnique({ where: { id: afterClose!.id } });
      expect(afterBackfill?.datePostedAt).not.toBeNull();

      updateSpy.mockClear();
      txSpy.mockClear();
      const postBackfillRepeatRes = await makeSyncReq([reopenedRow]);
      expect(postBackfillRepeatRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledTimes(0);
      expect(txSpy).toHaveBeenCalledTimes(0);

      // Unsafe applyUrl normalizes to "" and does not cause repeated updates
      const unsafeRow = `| ${company} | Security Intern | Remote | [Apply](javascript:alert(1)) | 1 day ago |`;
      updateSpy.mockClear();
      txSpy.mockClear();
      const unsafeFirstRes = await makeSyncReq([unsafeRow]);
      expect(unsafeFirstRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledTimes(0);
      expect(txSpy).toHaveBeenCalledTimes(0);

      const unsafeSecondRes = await makeSyncReq([unsafeRow]);
      expect(unsafeSecondRes.status).toBe(200);
      expect(updateSpy).toHaveBeenCalledTimes(0);
      expect(txSpy).toHaveBeenCalledTimes(0);
    } finally {
      updateSpy.mockRestore();
      if (originalDescriptor) Object.defineProperty(prisma, "$transaction", originalDescriptor);
      else delete (prisma as unknown as Record<string, unknown>).$transaction;
      await prisma.discoveredJob.deleteMany({ where: { company } });
    }
  });

  it("returns 401 when JOB_SYNC_SECRET is missing", async () => {
    const previous = process.env.JOB_SYNC_SECRET;
    delete process.env.JOB_SYNC_SECRET;
    try {
      const req = new Request("http://localhost/api/jobs/sync-pittcsc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawMarkdown: "| Company | Role |\n| x | y |" }),
      });
      const res = await syncHandler(req);
      expect(res.status).toBe(401);
    } finally {
      if (previous) process.env.JOB_SYNC_SECRET = previous;
    }
  });
});
