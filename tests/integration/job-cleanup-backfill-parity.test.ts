import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/jobs/cleanup/route";
import { cleanupStalePositions } from "@/lib/db/jobs";
import { prisma } from "@/lib/prisma";

// This diagnostic deliberately uses the actual SQL backfill, not a handcrafted
// imitation of its existing post-migration values. Run in a disposable schema.
const migration = readFileSync(
  "prisma/migrations/20261214000000_perf_db_api_optimizations/migration.sql",
  "utf8"
);
function statementFrom(anchor: string): string {
  const start = migration.indexOf(anchor);
  expect(start).toBeGreaterThanOrEqual(0);
  return migration.slice(start, migration.indexOf(";\n\n", start) + 1);
}

const now = new Date("2026-12-22T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
afterAll(() => prisma.$disconnect());

describe("historical visibility audit stays equivalent after the promoted-date backfill", () => {
  it("uses the same non-destructive policy through the authenticated cleanup route", async () => {
    const localNow = new Date();
    const oldDate = new Date(localNow.getTime() - 90 * 86_400_000);
    const before = await cleanupStalePositions();
    const expired = await prisma.job.create({
      data: {
        rawDescription: "Synthetic old job", notes: "Posted: today",
        createdAt: oldDate, postedAt: localNow,
      },
    });
    const active = await prisma.job.create({
      data: {
        rawDescription: "Synthetic active job", notes: `Posted: ${localNow.toISOString()}`,
        createdAt: oldDate, postedAt: oldDate,
      },
    });

    try {
      const response = await POST(new NextRequest("http://localhost/api/jobs/cleanup", {
        method: "POST",
        body: JSON.stringify({ dryRun: false }),
        headers: {
          Authorization: `Bearer ${process.env.JOB_SYNC_SECRET}`,
          "Content-Type": "application/json",
        },
      }));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        success: true,
        data: {
          dryRun: false,
          expired: { jobs: before.expired.jobs + 1 },
          totalDeleted: 0,
        },
      });
      expect(await prisma.job.count({ where: { id: { in: [expired.id, active.id] } } })).toBe(2);
    } finally {
      await prisma.job.deleteMany({ where: { id: { in: [expired.id, active.id] } } });
    }
  });

  it.each([
    ["relative date survives backfill", "10 days ago", ago(55), 1, ago(55)],
    ["ISO boundary timestamp survives backfill", ago(60).toISOString(), ago(90), 0, new Date("2026-10-23T00:00:00Z")],
  ] as const)("%s", async (_name, raw, createdAt, expectedExpired, storedAfterBackfill) => {
    const job = await prisma.job.create({
      data: { rawDescription: "Synthetic listing", notes: `Posted: ${raw}`, postedAt: null, createdAt },
    });
    const discovered = await prisma.discoveredJob.create({
      data: {
        externalId: `parity-${job.id}`, company: "Example", roleTitle: "Synthetic listing",
        location: "Remote", applyUrl: "https://example.com/job", datePosted: raw, datePostedAt: null, createdAt,
      },
    });

    try {
      const before = await cleanupStalePositions({ now, maxAgeDays: 60, dryRun: true });
      expect(before.expired).toEqual({ jobs: expectedExpired, ingestedJobs: 0, discoveredJobs: expectedExpired });

      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(statementFrom("CREATE OR REPLACE FUNCTION pg_temp.try_parse_iso_timestamp"));
        const jobUpdate = statementFrom('UPDATE "Job"');
        const jobWhere = 'WHERE "postedAt" IS NULL OR "dedupeKey" IS NULL;';
        expect(jobUpdate).toContain(jobWhere);
        await tx.$executeRawUnsafe(
          jobUpdate.replace(jobWhere, 'WHERE ("postedAt" IS NULL OR "dedupeKey" IS NULL) AND "id" = $1;'),
          job.id
        );
        const discoveredUpdate = migration.slice(migration.indexOf('UPDATE "DiscoveredJob"'));
        const discoveredWhere = 'WHERE "datePostedAt" IS NULL;';
        const discoveredStatement = discoveredUpdate.slice(0, discoveredUpdate.indexOf(";") + 1);
        expect(discoveredStatement).toContain(discoveredWhere);
        await tx.$executeRawUnsafe(
          discoveredStatement.replace(discoveredWhere, 'WHERE "datePostedAt" IS NULL AND "id" = $1;'),
          discovered.id
        );
      });

      expect((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).postedAt).toEqual(storedAfterBackfill);
      expect((await prisma.discoveredJob.findUniqueOrThrow({ where: { id: discovered.id } })).datePostedAt).toEqual(storedAfterBackfill);
      const after = await cleanupStalePositions({ now, maxAgeDays: 60, dryRun: true });
      expect(after.totalDeleted).toBe(0);
      expect(after.expired).toEqual(before.expired);
    } finally {
      await prisma.discoveredJob.delete({ where: { id: discovered.id } });
      await prisma.job.delete({ where: { id: job.id } });
    }
  });
});
