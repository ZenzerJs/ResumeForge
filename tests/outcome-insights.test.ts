import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as GET_OUTCOME_STATS } from "@/app/api/stats/outcomes/route";
import { POST as POST_APPLICATION_EVENT } from "@/app/api/jobs/[id]/events/route";
import type { ApplicationEventType } from "@/lib/applications/event-history";
import { resetMockStore } from "@/lib/db-mock";
import { getOutcomeStats } from "@/lib/db/stats";
import { prisma } from "@/lib/prisma";
import { authedRequest, createTestUser } from "./helpers/auth";

type ResponseKind = "interview" | "response" | "rejection" | null;

function isoDay(day: number, time = "10:00:00.000"): string {
  return `2025-01-${String(day).padStart(2, "0")}T${time}Z`;
}

function statusForEvent(eventType: ApplicationEventType): string {
  switch (eventType) {
    case "draft_saved":
      return "SAVED";
    case "applied":
      return "APPLIED";
    case "interview":
      return "INTERVIEWING";
    case "offer":
      return "OFFER";
    case "rejection":
      return "REJECTED";
    case "exported":
    case "response":
      return "SAVED";
  }
}

async function addTimelineEvent(
  applicationId: string,
  jobId: string,
  actor: string,
  eventType: ApplicationEventType,
  occurredAt: string,
  extra: Record<string, unknown> = {},
) {
  return prisma.applicationEvent.create({
    data: {
      applicationId,
      jobId,
      actor,
      eventType,
      fromStatus: null,
      toStatus: statusForEvent(eventType),
      at: new Date(occurredAt),
      occurredAt: new Date(occurredAt),
      recordedAt: new Date(new Date(occurredAt).getTime() + 60_000),
      ...extra,
    } as any,
  });
}

async function createJobRecord(overrides: Record<string, unknown> = {}) {
  return prisma.job.create({
    data: {
      company: "Cohort Co",
      roleTitle: "Platform Engineer",
      rawDescription: "TypeScript and PostgreSQL required.",
      source: "manual",
      userId: null,
      ...overrides,
    } as any,
  });
}

async function seedSubmittedApplication(
  userId: string,
  index: number,
  responseKind: ResponseKind = null,
) {
  const submittedAt = isoDay(index);
  const job = await createJobRecord({
    company: `Cohort Co ${index}`,
    roleTitle: `Engineer ${index}`,
  });
  const status = responseKind === "interview"
    ? "INTERVIEWING"
    : responseKind === "rejection"
      ? "REJECTED"
      : "APPLIED";
  const application = await prisma.jobApplication.create({
    data: {
      userId,
      jobId: job.id,
      status,
      appliedAt: new Date(submittedAt),
      variantId: null,
    } as any,
  });
  await addTimelineEvent(application.id, job.id, userId, "applied", submittedAt);
  if (responseKind) {
    await addTimelineEvent(
      application.id,
      job.id,
      userId,
      responseKind,
      isoDay(index + 1, "15:00:00.000"),
    );
  }
  return { job, application, submittedAt };
}

async function seedTenApplicationCohort(userId: string) {
  const seeded = [];
  for (let index = 1; index <= 10; index += 1) {
    const responseKind: ResponseKind = index <= 3
      ? "interview"
      : index === 4
        ? "response"
        : index === 5
          ? "rejection"
          : null;
    seeded.push(await seedSubmittedApplication(userId, index, responseKind));
  }
  return seeded;
}

function outcomeStatsRequest(url: string, cookie: string) {
  return GET_OUTCOME_STATS(authedRequest(url, { method: "GET" }, cookie));
}

describe("RF-39 application outcome insights", () => {
  beforeEach(() => {
    resetMockStore();
  });

  afterAll(() => {
    resetMockStore();
  });

  it("RF-39-1 shows exact n/N interview, response, and pending counts for a ten-application cohort", async () => {
    const user = await createTestUser();
    const seeded = await seedTenApplicationCohort(user.user.id);

    await addTimelineEvent(
      seeded[5].application.id,
      seeded[5].job.id,
      user.user.id,
      "exported",
      isoDay(7),
      { snapshotRef: { packageHash: "a".repeat(64), revision: "R1" } },
    );

    const stats = await getOutcomeStats(user.user.id);

    expect(stats.cohort.counts).toMatchObject({
      submitted: 10,
      interviews: 3,
      responses: 5,
      pending: 5,
      unknown: 0,
    });
    expect(stats.cohort.rates.interview).toMatchObject({ numerator: 3, denominator: 10, value: 0.3 });
    expect(stats.cohort.rates.response).toMatchObject({ numerator: 5, denominator: 10, value: 0.5 });
    expect(stats.interviewRate).toBe(0.3);
    expect(stats.cohort.applications).toHaveLength(10);
    expect(stats.cohort.applications.filter((row) => row.outcome === "pending")).toHaveLength(5);
    expect(stats.cohort.sample).toMatchObject({
      size: 10,
      minimum: 10,
      sufficient: true,
      trendsSuppressed: false,
    });
  });

  it("records an explicit employer response without changing application status or counting it as submission", async () => {
    const user = await createTestUser();
    const job = await createJobRecord({ company: "Employer Reply Co" });

    const applied = await prisma.jobApplication.create({
      data: {
        userId: user.user.id,
        jobId: job.id,
        status: "APPLIED",
        appliedAt: new Date(isoDay(1)),
      } as any,
    });
    await addTimelineEvent(applied.id, job.id, user.user.id, "applied", isoDay(1));

    const response = await POST_APPLICATION_EVENT(
      authedRequest(
        `http://localhost/api/jobs/${job.id}/events`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventType: "response", occurredAt: isoDay(3) }),
        },
        user.cookie,
      ),
      { params: Promise.resolve({ id: job.id }) },
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data.event.eventType).toBe("response");
    expect(json.data.application.status).toBe("APPLIED");

    const stats = await getOutcomeStats(user.user.id);
    expect(stats.cohort.counts.submitted).toBe(1);
    expect(stats.cohort.counts.responses).toBe(1);
    expect(stats.cohort.counts.interviews).toBe(0);
    expect(stats.cohort.applications[0]).toMatchObject({
      outcome: "response",
      latestResponseEventType: "response",
    });
  });

  it("normalizes a rejected event alias into the canonical rejection response event", async () => {
    const user = await createTestUser();
    const job = await createJobRecord({ company: "Rejected Alias Co" });
    const application = await prisma.jobApplication.create({
      data: {
        userId: user.user.id,
        jobId: job.id,
        status: "APPLIED",
        appliedAt: new Date(isoDay(1)),
      } as any,
    });
    await addTimelineEvent(application.id, job.id, user.user.id, "applied", isoDay(1));

    const response = await POST_APPLICATION_EVENT(
      authedRequest(
        `http://localhost/api/jobs/${job.id}/events`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventType: "rejected", occurredAt: isoDay(4) }),
        },
        user.cookie,
      ),
      { params: Promise.resolve({ id: job.id }) },
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data.event.eventType).toBe("rejection");
    const stats = await getOutcomeStats(user.user.id);
    expect(stats.cohort.counts.rejections).toBe(1);
    expect(stats.cohort.applications[0].outcome).toBe("rejected");
  });

  it("RF-39-2 reconciles corrections and replayed duplicates while excluding drafts, synthetic rows, and other users", async () => {
    const user = await createTestUser();
    const otherUser = await createTestUser();
    const job = await createJobRecord({ company: "Corrected Outcome Co", roleTitle: "Backend Engineer" });
    const application = await prisma.jobApplication.create({
      data: {
        userId: user.user.id,
        jobId: job.id,
        status: "INTERVIEWING",
        appliedAt: new Date(isoDay(1)),
      } as any,
    });
    await addTimelineEvent(application.id, job.id, user.user.id, "applied", isoDay(1));

    const originalInterview = await addTimelineEvent(
      application.id,
      job.id,
      user.user.id,
      "interview",
      isoDay(8),
    );
    const correctedAt = isoDay(4);
    const correctionMetadata = {
      originalEventId: originalInterview.id,
      originalEventType: "interview",
      originalOccurredAt: isoDay(8),
      originalRecordedAt: new Date(new Date(isoDay(8)).getTime() + 60_000).toISOString(),
      correctedAt: new Date(new Date(correctedAt).getTime() + 60_000).toISOString(),
      reason: "Rechecked the recruiter invitation",
    };
    await addTimelineEvent(application.id, job.id, user.user.id, "interview", correctedAt, {
      correctedFromEventId: originalInterview.id,
      correction: correctionMetadata,
      idempotencyKey: "rf39-corrected-interview",
    });
    await addTimelineEvent(application.id, job.id, user.user.id, "interview", correctedAt, {
      idempotencyKey: "rf39-corrected-interview",
    });

    const draftJob = await createJobRecord({ company: "Draft Export Co" });
    const draftApplication = await prisma.jobApplication.create({
      data: { userId: user.user.id, jobId: draftJob.id, status: "SAVED", appliedAt: null } as any,
    });
    await addTimelineEvent(draftApplication.id, draftJob.id, user.user.id, "exported", isoDay(2));

    const archivedJob = await createJobRecord({ company: "Archived Submitted Co" });
    const archivedApplication = await prisma.jobApplication.create({
      data: { userId: user.user.id, jobId: archivedJob.id, status: "ARCHIVED", appliedAt: new Date(isoDay(1)) } as any,
    });
    await addTimelineEvent(archivedApplication.id, archivedJob.id, user.user.id, "applied", isoDay(1));

    const syntheticJob = await createJobRecord({ company: "Synthetic Sample Co", source: "synthetic" });
    const syntheticApplication = await prisma.jobApplication.create({
      data: {
        userId: user.user.id,
        jobId: syntheticJob.id,
        status: "APPLIED",
        appliedAt: new Date(isoDay(1)),
      } as any,
    });
    await addTimelineEvent(syntheticApplication.id, syntheticJob.id, user.user.id, "applied", isoDay(1));

    const foreignJob = await createJobRecord({ company: "Foreign User Co" });
    const foreignApplication = await prisma.jobApplication.create({
      data: {
        userId: otherUser.user.id,
        jobId: foreignJob.id,
        status: "INTERVIEWING",
        appliedAt: new Date(isoDay(1)),
      } as any,
    });
    await addTimelineEvent(foreignApplication.id, foreignJob.id, otherUser.user.id, "applied", isoDay(1));
    await addTimelineEvent(foreignApplication.id, foreignJob.id, otherUser.user.id, "interview", isoDay(2));

    const stats = await getOutcomeStats(user.user.id);

    expect(stats.cohort.counts).toMatchObject({
      submitted: 1,
      interviews: 1,
      responses: 1,
      pending: 0,
      unknown: 0,
    });
    expect(stats.cohort.applications).toHaveLength(1);
    expect(stats.cohort.applications[0]).toMatchObject({
      applicationId: application.id,
      firstResponseAt: new Date(correctedAt).toISOString(),
      outcome: "interview",
      correctionCount: 1,
      duplicateEventsIgnored: 1,
    });
    expect(stats.cohort.excluded).toMatchObject({
      notSubmitted: 1,
      synthetic: 1,
      archived: 1,
    });
    expect(stats.cohort.applications[0].jobId).not.toBe(foreignJob.id);

    const foreignStats = await getOutcomeStats(otherUser.user.id);
    expect(foreignStats.cohort.counts.submitted).toBe(1);
    expect(foreignStats.cohort.applications[0].jobId).toBe(foreignJob.id);
  });

  it("separates pending applications from unknown outcomes when status claims lack response events", async () => {
    const user = await createTestUser();
    await seedSubmittedApplication(user.user.id, 1, null);

    const inconsistentJob = await createJobRecord({ company: "Status Only Co" });
    const inconsistentApplication = await prisma.jobApplication.create({
      data: {
        userId: user.user.id,
        jobId: inconsistentJob.id,
        status: "REJECTED",
        appliedAt: new Date(isoDay(2)),
      } as any,
    });
    await addTimelineEvent(inconsistentApplication.id, inconsistentJob.id, user.user.id, "applied", isoDay(2));

    const stats = await getOutcomeStats(user.user.id);

    expect(stats.cohort.counts).toMatchObject({
      submitted: 2,
      responses: 0,
      pending: 1,
      unknown: 1,
    });
    expect(stats.cohort.applications.find((row) => row.jobId === inconsistentJob.id)?.outcome).toBe("unknown");
  });

  it("RF-39-3 filters by submission date, suppresses small-cohort comparisons, and exposes contributing rows", async () => {
    const user = await createTestUser();
    await seedTenApplicationCohort(user.user.id);

    const response = await outcomeStatsRequest(
      "http://localhost/api/stats/outcomes?from=2025-01-01&to=2025-01-03",
      user.cookie,
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    const cohort = json.data.cohort;

    expect(cohort.window).toEqual({
      from: "2025-01-01T00:00:00.000Z",
      to: "2025-01-03T23:59:59.999Z",
    });
    expect(cohort.counts).toMatchObject({
      submitted: 3,
      interviews: 3,
      responses: 3,
      pending: 0,
      unknown: 0,
    });
    expect(cohort.sample).toMatchObject({
      size: 3,
      minimum: 10,
      sufficient: false,
      trendsSuppressed: true,
    });
    expect(cohort.insightNotes).toEqual([]);
    expect(cohort.excluded.outsideWindow).toBe(7);
    expect(cohort.applications).toHaveLength(3);
    expect(cohort.applications.map((row: { submittedAt: string }) => row.submittedAt)).toEqual([
      "2025-01-03T10:00:00.000Z",
      "2025-01-02T10:00:00.000Z",
      "2025-01-01T10:00:00.000Z",
    ]);
    expect(cohort.applications[0]).toMatchObject({
      company: "Cohort Co 3",
      roleTitle: "Engineer 3",
      outcome: "interview",
    });

    const invalid = await outcomeStatsRequest(
      "http://localhost/api/stats/outcomes?from=not-a-date",
      user.cookie,
    );
    expect(invalid.status).toBe(400);
    const impossibleDate = await outcomeStatsRequest(
      "http://localhost/api/stats/outcomes?from=2025-02-31",
      user.cookie,
    );
    expect(impossibleDate.status).toBe(400);
    const reversed = await outcomeStatsRequest(
      "http://localhost/api/stats/outcomes?from=2025-01-10&to=2025-01-01",
      user.cookie,
    );
    expect(reversed.status).toBe(400);
  });
});
