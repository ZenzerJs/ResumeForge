import { describe, expect, it, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { isBoardEligible, postingTime, stablePostingDate, jobMaxAgeDays } from "@/lib/jobs/expiry";
import { POST } from "@/app/api/jobs/cleanup/route";
import * as jobs from "@/lib/db/jobs";
import { cleanupStalePositions } from "@/lib/db/jobs";
import { prisma } from "@/lib/prisma";
import { resetMockStore } from "@/lib/db-mock";

const now = new Date("2026-10-21T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

afterEach(() => { delete process.env.JOB_BOARD_MAX_AGE_DAYS; delete process.env.JOB_SYNC_SECRET; vi.restoreAllMocks(); });

describe("job board expiry", () => {
  it("uses strict 60 and 30 day boundaries", () => {
    expect(jobMaxAgeDays()).toBe(60);
    expect(isBoardEligible(null, ago(60), now)).toBe(true);
    expect(isBoardEligible(null, ago(60.01), now)).toBe(false);
    process.env.JOB_BOARD_MAX_AGE_DAYS = "30";
    expect(isBoardEligible(null, ago(30), now)).toBe(true);
    expect(isBoardEligible(null, ago(30.01), now)).toBe(false);
  });
  it("anchors relative dates and falls back for missing or future dates", () => {
    expect(postingTime("3 days ago", ago(10), now)).toEqual(ago(13));
    expect(postingTime(null, ago(10), now)).toEqual(ago(10));
    expect(postingTime("2099-01-01", ago(10), now)).toEqual(ago(10));
    expect(isBoardEligible(ago(5).toISOString(), ago(90), now)).toBe(true);
  });
  it("only refreshes an existing posting for a newer valid absolute date", () => {
    expect(stablePostingDate(null, ago(80).toISOString(), ago(10), now)).toBe(ago(80).toISOString());
    expect(stablePostingDate("3 days ago", "1 day ago", ago(90), now)).toBe("3 days ago");
    expect(stablePostingDate("3 days ago", null, ago(90), now)).toBe("3 days ago");
    expect(stablePostingDate("3 days ago", "2099-01-01", ago(90), now)).toBe("3 days ago");
    expect(stablePostingDate("3 days ago", ago(2).toISOString(), ago(90), now)).toBe(ago(2).toISOString());
  });
  it("requires authentication and reports failures without exposing details", async () => {
    process.env.JOB_SYNC_SECRET = "test-secret";
    expect((await POST(new NextRequest("http://localhost/api/jobs/cleanup", { method: "POST" }))).status).toBe(401);
    vi.spyOn(jobs, "cleanupStalePositions").mockRejectedValueOnce(new Error("private failure"));
    const response = await POST(new NextRequest("http://localhost/api/jobs/cleanup", { method: "POST", headers: { Authorization: "Bearer test-secret" } }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ success: false, error: "Position cleanup failed" });
  });
  it("never deletes records and gives identical repeated audits", async () => {
    const first = await cleanupStalePositions({ now, dryRun: true });
    const second = await cleanupStalePositions({ now, dryRun: true });
    expect(first).toEqual(second);
    expect(first.totalDeleted).toBe(0);
  });

  it("audits all three tables with raw date priority and protects linked history", async () => {
    const user = await prisma.user.create({
      data: { email: "cleanup@test.invalid", username: "cleanup-user", passwordHash: "hash" },
    });
    const resume = await prisma.resume.create({
      data: { userId: user.id, title: "Master", typstSource: "resume", isMaster: true },
    });

    // Active jobs (should never be counted as expired or preserved)
    const activeJob = await prisma.job.create({
      data: { company: "ActiveCo", rawDescription: "fresh", postedAt: ago(10), createdAt: ago(10) },
    });
    await prisma.job.create({
      data: { company: "BoundaryCo", rawDescription: "exact boundary", notes: `Date Posted: ${ago(60).toISOString()}`, postedAt: ago(61), createdAt: ago(90) },
    });
    await prisma.job.create({
      data: { company: "LegacyFreshCo", rawDescription: "legacy fresh note", postedAt: ago(90), notes: `Posted: ${ago(5).toISOString()}`, createdAt: ago(90) },
    });
    await prisma.jobApplication.create({ data: { userId: user.id, jobId: activeJob.id, status: "APPLIED" } });

    // Expired jobs across indexed, future-fallback, null-notes, and legacy-notes paths
    const expiredIndexedApp = await prisma.job.create({
      data: { company: "OldAppCo", rawDescription: "old", postedAt: ago(70), createdAt: ago(70) },
    });
    const expiredFutureFallback = await prisma.job.create({
      data: { company: "FutureCo", rawDescription: "future date", notes: "Posted: 2099-01-01", postedAt: ago(5), createdAt: ago(80) },
    });
    const expiredNullNotes = await prisma.job.create({
      data: { company: "NullNotesCo", rawDescription: "old null", postedAt: ago(5), notes: null, createdAt: ago(75) },
    });
    const expiredLegacyNotes = await prisma.job.create({
      data: { company: "LegacyOldCo", rawDescription: "legacy old", postedAt: null, notes: "Posted: 10 days ago", createdAt: ago(55) },
    });

    await prisma.jobApplication.create({ data: { userId: user.id, jobId: expiredIndexedApp.id, status: "SAVED" } });
    // Two variants on one expired job should still increment preserved.variants by 1
    await prisma.resumeVariant.create({
      data: { masterResumeId: resume.id, jobId: expiredFutureFallback.id, variantTitle: "V1", typstContent: "v1" },
    });
    await prisma.resumeVariant.create({
      data: { masterResumeId: resume.id, jobId: expiredFutureFallback.id, variantTitle: "V2", typstContent: "v2" },
    });
    await prisma.coverLetter.create({
      data: {
        userId: user.id,
        jobId: expiredNullNotes.id,
        title: "CL",
        openingParagraph: "o",
        bodyParagraphs: "[]",
        closingParagraph: "c",
        fullMarkdown: "m",
      },
    });
    await prisma.patchProposalBatch.create({
      data: {
        userId: user.id,
        masterResumeId: resume.id,
        jobId: expiredLegacyNotes.id,
        revisionToken: "rev",
        masterFingerprint: "mf",
        jobFingerprint: "jf",
        citationFingerprint: "cf",
        proposals: [],
        gaps: [],
        expiresAt: new Date(now.getTime() + 86_400_000),
      },
    });

    // IngestedJob rows: 2 active (recent + future with fresh createdAt), 2 expired (1 linked, 1 unlinked)
    await prisma.ingestedJob.create({
      data: {
        fingerprint: "ing-active", externalId: "1", source: "GREENHOUSE", companyName: "Co", title: "SWE",
        location: "Remote", description: "d", descriptionHtml: "<p>d</p>", applyUrl: "https://example.com/1",
        postedAt: ago(20), createdAt: ago(90),
      },
    });
    await prisma.ingestedJob.create({
      data: {
        fingerprint: "ing-future-fresh", externalId: "2", source: "GREENHOUSE", companyName: "Co", title: "SWE",
        location: "Remote", description: "d", descriptionHtml: "<p>d</p>", applyUrl: "https://example.com/2",
        postedAt: new Date("2099-01-01T00:00:00Z"), createdAt: ago(15),
      },
    });
    await prisma.ingestedJob.create({
      data: {
        fingerprint: "ing-expired-linked", externalId: "3", source: "LEVER", companyName: "Co", title: "SWE",
        location: "Remote", description: "d", descriptionHtml: "<p>d</p>", applyUrl: "https://example.com/3",
        postedAt: ago(75), createdAt: ago(75), trackedJobId: expiredIndexedApp.id,
      },
    });
    await prisma.ingestedJob.create({
      data: {
        fingerprint: "ing-expired-null", externalId: "4", source: "LEVER", companyName: "Co", title: "SWE",
        location: "Remote", description: "d", descriptionHtml: "<p>d</p>", applyUrl: "https://example.com/4",
        postedAt: null, createdAt: ago(65), trackedJobId: null,
      },
    });

    // DiscoveredJob rows: 2 active (indexed + legacy), 3 expired (indexed, null-datePosted, legacy datePosted)
    await prisma.discoveredJob.create({
      data: {
        externalId: "disc-active", company: "Co", roleTitle: "Intern", location: "Remote",
        applyUrl: "https://example.com/d1", datePostedAt: ago(30), createdAt: ago(30),
      },
    });
    await prisma.discoveredJob.create({
      data: {
        externalId: "disc-legacy-active", company: "Co", roleTitle: "Intern", location: "Remote",
        applyUrl: "https://example.com/d2", datePostedAt: null, datePosted: "2 days ago", createdAt: ago(10),
      },
    });
    await prisma.discoveredJob.create({
      data: {
        externalId: "disc-expired-indexed", company: "Co", roleTitle: "Intern", location: "Remote",
        applyUrl: "https://example.com/d3", datePostedAt: ago(70), createdAt: ago(70),
      },
    });
    await prisma.discoveredJob.create({
      data: {
        externalId: "disc-expired-null", company: "Co", roleTitle: "Intern", location: "Remote",
        applyUrl: "https://example.com/d4", datePostedAt: null, datePosted: null, createdAt: ago(70),
      },
    });
    await prisma.discoveredJob.create({
      data: {
        externalId: "disc-expired-legacy", company: "Co", roleTitle: "Intern", location: "Remote",
        applyUrl: "https://example.com/d5", datePostedAt: null, datePosted: "10 days ago", createdAt: ago(55),
      },
    });

    const ingestedFindManySpy = vi.spyOn(prisma.ingestedJob, "findMany");
    const jobFindManySpy = vi.spyOn(prisma.job, "findMany");

    const result = await cleanupStalePositions({ now, dryRun: false });

    expect(result).toEqual({
      dryRun: false,
      maxAgeDays: 60,
      cutoffDate: ago(60).toISOString(),
      expired: { jobs: 4, ingestedJobs: 2, discoveredJobs: 3 },
      preserved: { applications: 1, variants: 1, coverLetters: 1, proposalBatches: 1, linkedIngestedJobs: 1 },
      deletedJobs: 0,
      deletedIngestedJobs: 0,
      deletedDiscoveredJobs: 0,
      totalDeleted: 0,
    });

    // IngestedJob uses SQL counts; only Job rows with potentially meaningful raw dates are scanned.
    expect(ingestedFindManySpy).not.toHaveBeenCalled();
    expect(jobFindManySpy).toHaveBeenCalled();
    for (const [callArgs] of jobFindManySpy.mock.calls) {
      expect(callArgs?.where).toMatchObject({ notes: { not: null } });
      expect(callArgs?.where).not.toHaveProperty("postedAt");
    }

    // All records remain intact (non-destructive)
    expect(await prisma.job.count()).toBe(7);
    expect(await prisma.ingestedJob.count()).toBe(4);
    expect(await prisma.discoveredJob.count()).toBe(5);
  });
  it("counts expired legacy relationships page by page without counting or deleting active rows", async () => {
    resetMockStore();
    const user = await prisma.user.create({
      data: { email: "cleanup-pages@test.invalid", username: "cleanup-pages", passwordHash: "hash" },
    });
    const rows = Array.from({ length: 502 }, (_, i) => ({
      id: `legacy-${String(i).padStart(3, "0")}`,
      company: "Legacy Co",
      rawDescription: "A legacy job listing",
      postedAt: i % 2 === 0 ? ago(5) : null,
      notes: i === 499 ? `Posted: ${ago(60).toISOString()}` : "Posted: 10 days ago",
      createdAt: ago(55),
    }));
    await prisma.job.createMany({ data: rows });
    for (const i of [0, 499, 500]) {
      await prisma.jobApplication.create({
        data: { userId: user.id, jobId: rows[i].id, status: "SAVED" },
      });
    }

    const reads = vi.spyOn(prisma.job, "findMany");
    const counts = vi.spyOn(prisma.job, "count");
    const result = await cleanupStalePositions({ now });

    expect(result.expired.jobs).toBe(501);
    expect(result.preserved.applications).toBe(2);
    expect(result.totalDeleted).toBe(0);
    expect(await prisma.job.count()).toBe(502);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(reads.mock.calls[1][0]?.where?.id).toEqual({ gt: rows[499].id });

    const firstPageCount = counts.mock.calls.findIndex(([args]) =>
      args?.where?.applications && typeof args.where.id === "object" &&
      Array.isArray(args.where.id.in) && args.where.id.in.includes(rows[0].id)
    );
    expect(firstPageCount).toBeGreaterThanOrEqual(0);
    expect(counts.mock.invocationCallOrder[firstPageCount]).toBeLessThan(reads.mock.invocationCallOrder[1]);
  });

});
