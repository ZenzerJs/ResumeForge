import { beforeEach, describe, expect, it } from "vitest";
import { PATCH } from "@/app/api/jobs/[id]/route";
import {
  GET as GET_APPLICATION_EVENTS,
  POST as POST_APPLICATION_EVENT,
} from "@/app/api/jobs/[id]/events/route";
import {
  effectiveApplicationEvents,
  sortApplicationEvents,
  type ApplicationEventTimelineItem,
} from "@/lib/applications/event-history";
import { createJob } from "@/lib/db/jobs";
import { getOutcomeStats } from "@/lib/db/stats";
import { resetMockStore } from "@/lib/db-mock";
import { prisma } from "@/lib/prisma";
import { authedRequest, createTestUser } from "./helpers/auth";

function patchJobRequest(jobId: string, cookie: string, body: Record<string, unknown>) {
  return PATCH(
    authedRequest(
      `http://localhost/api/jobs/${jobId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      cookie,
    ),
    { params: Promise.resolve({ id: jobId }) },
  );
}

function postEventRequest(jobId: string, cookie: string, body: Record<string, unknown>) {
  return POST_APPLICATION_EVENT(
    authedRequest(
      `http://localhost/api/jobs/${jobId}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      cookie,
    ),
    { params: Promise.resolve({ id: jobId }) },
  );
}

function getEventsRequest(jobId: string, cookie: string) {
  return GET_APPLICATION_EVENTS(
    authedRequest(`http://localhost/api/jobs/${jobId}/events`, { method: "GET" }, cookie),
    { params: Promise.resolve({ id: jobId }) },
  );
}

describe("RF-08 application event history", () => {
  beforeEach(() => {
    resetMockStore();
  });

  it("RF-08-1 replays saved-to-applied idempotently and keeps a second account independent", async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();
    const job = await createJob({
      company: "Replay Co",
      roleTitle: "Platform Engineer",
      rawDescription: "TypeScript and Postgres required for idempotency testing.",
    });

    const saved = await patchJobRequest(job.id, userA.cookie, { status: "SAVED" });
    expect(saved.status).toBe(200);

    const applyPayload = {
      status: "APPLIED",
      occurredAt: "2025-02-10T15:30:00.000Z",
      idempotencyKey: "rf08-replay-shared-key",
    };
    const firstApply = await patchJobRequest(job.id, userA.cookie, applyPayload);
    const replayedApply = await patchJobRequest(job.id, userA.cookie, applyPayload);
    expect(firstApply.status).toBe(200);
    expect(replayedApply.status).toBe(200);

    const applicationA = await prisma.jobApplication.findFirst({
      where: { userId: userA.user.id, jobId: job.id },
    });
    expect(applicationA).toBeTruthy();
    expect(applicationA?.status).toBe("APPLIED");
    const eventsA = await prisma.applicationEvent.findMany({
      where: { applicationId: applicationA?.id },
    });
    expect(eventsA.filter((event) => event.eventType === "draft_saved")).toHaveLength(1);
    const appliedEventsA = eventsA.filter((event) => event.eventType === "applied");
    expect(appliedEventsA).toHaveLength(1);
    expect(appliedEventsA[0].idempotencyKey).toBe("rf08-replay-shared-key");
    expect(appliedEventsA[0].actor).toBe(userA.user.id);
    expect(new Date(appliedEventsA[0].occurredAt!).toISOString()).toBe("2025-02-10T15:30:00.000Z");

    const applyB = await patchJobRequest(job.id, userB.cookie, applyPayload);
    expect(applyB.status).toBe(200);
    const applicationB = await prisma.jobApplication.findFirst({
      where: { userId: userB.user.id, jobId: job.id },
    });
    expect(applicationB).toBeTruthy();
    expect(applicationB?.id).not.toBe(applicationA?.id);
    const eventsB = await prisma.applicationEvent.findMany({
      where: { applicationId: applicationB?.id },
    });
    expect(eventsB.filter((event) => event.eventType === "applied")).toHaveLength(1);
    expect(eventsB[0].actor).toBe(userB.user.id);
    expect(eventsB[0].idempotencyKey).toBe("rf08-replay-shared-key");

    const eventsAAfterB = await prisma.applicationEvent.findMany({
      where: { applicationId: applicationA?.id },
    });
    expect(eventsAAfterB.filter((event) => event.eventType === "applied")).toHaveLength(1);
  });

  it("RF-08-2 records export separately from explicit submission confirmation", async () => {
    const user = await createTestUser();
    const job = await createJob({
      company: "Export Co",
      roleTitle: "Frontend Engineer",
      rawDescription: "React and TypeScript required for export testing.",
    });
    const snapshotRef = {
      packageHash: "a".repeat(64),
      revision: "R2 · source:test-revision",
    };

    const exported = await postEventRequest(job.id, user.cookie, {
      eventType: "exported",
      occurredAt: "2025-03-01T12:00:00.000Z",
      snapshotRef,
    });
    expect(exported.status).toBe(200);
    const exportedJson = await exported.json();
    expect(exportedJson.data.application.status).toBe("SAVED");
    expect(exportedJson.data.application.appliedAt).toBeNull();
    expect(exportedJson.data.event.eventType).toBe("exported");

    const application = await prisma.jobApplication.findFirst({
      where: { userId: user.user.id, jobId: job.id },
    });
    expect(application?.status).toBe("SAVED");
    expect(application?.appliedAt).toBeNull();
    const exportOnlyEvents = await prisma.applicationEvent.findMany({
      where: { applicationId: application?.id },
    });
    expect(exportOnlyEvents).toHaveLength(1);
    expect(exportOnlyEvents[0].eventType).toBe("exported");
    expect(exportOnlyEvents[0].toStatus).toBe("SAVED");

    const confirmed = await postEventRequest(job.id, user.cookie, {
      eventType: "applied",
      occurredAt: "2025-03-02T09:15:00.000Z",
      snapshotRef,
      idempotencyKey: "rf08-confirm-export-co",
    });
    expect(confirmed.status).toBe(200);
    const confirmedJson = await confirmed.json();
    expect(confirmedJson.data.application.status).toBe("APPLIED");
    expect(confirmedJson.data.event.eventType).toBe("applied");

    const replayedConfirmation = await postEventRequest(job.id, user.cookie, {
      eventType: "applied",
      occurredAt: "2025-03-02T09:15:00.000Z",
      snapshotRef,
      idempotencyKey: "rf08-confirm-export-co",
    });
    expect(replayedConfirmation.status).toBe(200);
    const replayedJson = await replayedConfirmation.json();
    expect(replayedJson.data.replayed).toBe(true);

    const timelineResponse = await getEventsRequest(job.id, user.cookie);
    expect(timelineResponse.status).toBe(200);
    const timelineJson = await timelineResponse.json();
    expect(timelineJson.data.events.map((event: { eventType: string }) => event.eventType)).toEqual([
      "exported",
      "applied",
    ]);
    expect(timelineJson.data.events[1].snapshotRef).toMatchObject(snapshotRef);
  });

  it("RF-08-3 preserves correction provenance and orders effective history by occurrence time", async () => {
    const user = await createTestUser();
    const job = await createJob({
      company: "Correction Co",
      roleTitle: "Backend Engineer",
      rawDescription: "Node.js required for correction testing.",
    });

    const applied = await patchJobRequest(job.id, user.cookie, {
      status: "APPLIED",
      occurredAt: "2025-04-09T10:00:00.000Z",
    });
    expect(applied.status).toBe(200);

    const interview = await postEventRequest(job.id, user.cookie, {
      eventType: "interview",
      occurredAt: "2025-04-10T14:00:00.000Z",
    });
    expect(interview.status).toBe(200);
    const interviewJson = await interview.json();
    const originalInterviewId = interviewJson.data.event.id as string;

    const corrected = await postEventRequest(job.id, user.cookie, {
      eventType: "interview",
      occurredAt: "2025-04-08T14:00:00.000Z",
      correctedFromEventId: originalInterviewId,
      correctionReason: "Rechecked the recruiter calendar invitation",
    });
    expect(corrected.status).toBe(200);
    const correctedJson = await corrected.json();
    expect(correctedJson.data.event.correctedFromEventId).toBe(originalInterviewId);
    expect(correctedJson.data.event.correction).toMatchObject({
      originalEventId: originalInterviewId,
      originalEventType: "interview",
      originalOccurredAt: "2025-04-10T14:00:00.000Z",
      reason: "Rechecked the recruiter calendar invitation",
    });
    expect(correctedJson.data.event.correction.correctedAt).toBe(correctedJson.data.event.recordedAt);

    const timelineResponse = await getEventsRequest(job.id, user.cookie);
    const timelineJson = await timelineResponse.json();
    const allEvents = timelineJson.data.events as ApplicationEventTimelineItem[];
    expect(allEvents.filter((event) => event.eventType === "interview")).toHaveLength(2);

    const effective = effectiveApplicationEvents(allEvents);
    expect(effective.filter((event) => event.eventType === "interview")).toHaveLength(1);
    expect(effective.map((event) => event.eventType)).toEqual(["interview", "applied"]);
    expect(effective[0].id).not.toBe(originalInterviewId);
    expect(effective[0].correction?.originalEventId).toBe(originalInterviewId);
  });

  it("does not count an exported activity as an outcome response", async () => {
    const user = await createTestUser();
    const job = await createJob({
      company: "Outcome Export Co",
      roleTitle: "Software Engineer",
      rawDescription: "TypeScript required for outcome export testing.",
    });

    const applied = await patchJobRequest(job.id, user.cookie, {
      status: "APPLIED",
      occurredAt: "2025-03-01T10:00:00.000Z",
    });
    expect(applied.status).toBe(200);
    const interview = await postEventRequest(job.id, user.cookie, {
      eventType: "interview",
      occurredAt: "2025-03-10T10:00:00.000Z",
    });
    expect(interview.status).toBe(200);
    const exportedWhileInterviewing = await postEventRequest(job.id, user.cookie, {
      eventType: "exported",
      occurredAt: "2025-03-05T10:00:00.000Z",
    });
    expect(exportedWhileInterviewing.status).toBe(200);

    const stats = await getOutcomeStats(user.user.id);
    expect(stats.medianResponseDays).toBeCloseTo(9, 5);
  });

  it("records repeated explicit events even when the application status does not change", async () => {
    const user = await createTestUser();
    const job = await createJob({
      company: "Interview Loop Co",
      roleTitle: "Software Engineer",
      rawDescription: "TypeScript required for repeated interview testing.",
    });

    const applied = await patchJobRequest(job.id, user.cookie, { status: "APPLIED" });
    expect(applied.status).toBe(200);
    for (const occurredAt of ["2025-06-01T10:00:00.000Z", "2025-06-05T10:00:00.000Z"]) {
      const response = await postEventRequest(job.id, user.cookie, {
        eventType: "interview",
        occurredAt,
      });
      expect(response.status).toBe(200);
    }

    const application = await prisma.jobApplication.findFirst({
      where: { userId: user.user.id, jobId: job.id },
    });
    const events = await prisma.applicationEvent.findMany({
      where: { applicationId: application?.id, eventType: "interview" },
    });
    expect(events).toHaveLength(2);
  });

  it("RF-08-3 sorts exact occurrence ties by recordedAt and then id", () => {
    const base = {
      actor: "user-test",
      eventType: "interview" as const,
      applicationId: "application-test",
      jobId: "job-test",
    };
    const events: ApplicationEventTimelineItem[] = [
      {
        ...base,
        id: "z-last-recorded",
        occurredAt: "2025-05-01T12:00:00.000Z",
        recordedAt: "2025-05-02T12:00:00.000Z",
      },
      {
        ...base,
        id: "b-same-recorded",
        occurredAt: "2025-05-01T12:00:00.000Z",
        recordedAt: "2025-05-01T12:00:00.000Z",
      },
      {
        ...base,
        id: "a-same-recorded",
        occurredAt: "2025-05-01T12:00:00.000Z",
        recordedAt: "2025-05-01T12:00:00.000Z",
      },
    ];

    expect(sortApplicationEvents(events).map((event) => event.id)).toEqual([
      "a-same-recorded",
      "b-same-recorded",
      "z-last-recorded",
    ]);
  });
});
