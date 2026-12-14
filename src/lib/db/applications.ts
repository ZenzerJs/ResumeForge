import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { JobStatus } from "@/lib/db/jobs";
import {
  eventTypeForStatus,
  normalizeApplicationEvent,
  sortApplicationEvents,
  statusForEventType,
  type ApplicationEventCorrection,
  type ApplicationEventSnapshotRef,
  type ApplicationEventTimelineItem,
  type ApplicationEventType,
  type ApplicationEventWriteInput,
} from "@/lib/applications/event-history";

type DbClient = Prisma.TransactionClient | typeof prisma;

export class ApplicationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApplicationInputError";
  }
}

export interface UpsertApplicationInput {
  deadline?: string | null;
  followUp?: string | null;
  status?: JobStatus;
  appliedAt?: Date | string | null;
  variantId?: string | null;
  occurredAt?: Date | string | null;
  snapshotRef?: ApplicationEventSnapshotRef;
  idempotencyKey?: string;
  forceEvent?: boolean;
}

interface AppendEventInput {
  applicationId: string;
  jobId: string;
  actor: string;
  eventType: ApplicationEventType | null;
  fromStatus?: string | null;
  toStatus: string;
  occurredAt: Date;
  snapshotRef?: ApplicationEventSnapshotRef;
  idempotencyKey?: string;
  correctedFromEventId?: string;
  correction?: ApplicationEventCorrection;
  recordedAt?: Date;
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

function parseDateValue(value: Date | string | null | undefined, label: string): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApplicationInputError(`Invalid ${label} date`);
  }
  return parsed;
}

async function appendApplicationEventRecord(db: DbClient, input: AppendEventInput) {
  if (input.idempotencyKey) {
    const existing = await db.applicationEvent.findFirst({
      where: {
        applicationId: input.applicationId,
        idempotencyKey: input.idempotencyKey,
      },
    });
    if (existing) return { event: existing, replayed: true };
  }

  const recordedAt = input.recordedAt ?? new Date();
  const data = {
    applicationId: input.applicationId,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus,
    at: input.occurredAt,
    actor: input.actor,
    eventType: input.eventType,
    jobId: input.jobId,
    occurredAt: input.occurredAt,
    recordedAt,
    ...(input.snapshotRef ? { snapshotRef: input.snapshotRef as Prisma.InputJsonValue } : {}),
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.correctedFromEventId ? { correctedFromEventId: input.correctedFromEventId } : {}),
    ...(input.correction ? { correction: input.correction as unknown as Prisma.InputJsonValue } : {}),
  };

  try {
    const event = await db.applicationEvent.create({ data });
    return { event, replayed: false };
  } catch (err) {
    if (!input.idempotencyKey || !isUniqueConstraintError(err)) throw err;
    const existing = await db.applicationEvent.findFirst({
      where: {
        applicationId: input.applicationId,
        idempotencyKey: input.idempotencyKey,
      },
    });
    if (!existing) throw err;
    return { event: existing, replayed: true };
  }
}

async function findAccessibleJob(db: DbClient, userId: string, jobId: string) {
  return db.job.findFirst({
    where: {
      id: jobId,
      OR: [{ userId: null }, { userId }],
    },
    select: { id: true },
  });
}

async function ensureApplicationRecord(userId: string, jobId: string, db: DbClient) {
  const job = await findAccessibleJob(db, userId, jobId);
  if (!job) return null;
  const existing = await db.jobApplication.findFirst({
    where: { userId, jobId },
  });
  if (existing) return existing;
  return db.jobApplication.create({
    data: {
      userId,
      jobId,
      status: "SAVED",
      appliedAt: null,
    },
  });
}

export async function upsertApplication(
  userId: string,
  jobId: string,
  input: UpsertApplicationInput,
  tx?: Prisma.TransactionClient
) {
  const db: DbClient = tx ?? prisma;
  const job = await findAccessibleJob(db, userId, jobId);
  if (!job) return null;

  const dates = {
    ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
    ...(input.followUp !== undefined ? { followUp: input.followUp } : {}),
  };
  // Calendar-only edits must not rewrite outcomes or create timeline events.
  if (Object.keys(dates).length && input.status === undefined && input.appliedAt === undefined &&
      input.variantId === undefined && input.occurredAt === undefined && !input.idempotencyKey && !input.forceEvent) {
    const saved = await db.jobApplication.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, status: "SAVED", ...dates },
      update: dates,
    });
    return { ...saved, applicationEvent: null, eventReplayed: false };
  }

  const existing = await db.jobApplication.findFirst({
    where: { userId, jobId },
  });

  if (existing && input.idempotencyKey) {
    const replayedEvent = await db.applicationEvent.findFirst({
      where: {
        applicationId: existing.id,
        idempotencyKey: input.idempotencyKey,
      },
    });
    if (replayedEvent) {
      return {
        ...existing,
        applicationEvent: replayedEvent,
        eventReplayed: true,
      };
    }
  }

  if (input.variantId) {
    const variant = await db.resumeVariant.findFirst({
      where: {
        id: input.variantId,
        jobId,
        masterResume: { userId },
      },
      select: { id: true },
    });
    if (!variant) {
      throw new ApplicationInputError("Variant does not belong to this job");
    }
  }

  const nextStatus = input.status ?? existing?.status ?? "SAVED";
  let appliedAt = existing?.appliedAt ?? null;
  const explicitAppliedAt = parseDateValue(input.appliedAt, "appliedAt");
  const explicitOccurredAt = parseDateValue(input.occurredAt, "occurredAt");
  if (explicitAppliedAt !== undefined) {
    appliedAt = explicitAppliedAt;
  } else if (nextStatus === "APPLIED" && !appliedAt) {
    appliedAt = explicitOccurredAt ?? new Date();
  }

  const data = {
    status: nextStatus,
    appliedAt,
    ...dates,
    ...(input.variantId !== undefined ? { variantId: input.variantId } : {}),
  };

  const saved = existing
    ? await db.jobApplication.update({
        where: { id: existing.id },
        data,
      })
    : await db.jobApplication.create({
        data: {
          userId,
          jobId,
          ...data,
        },
      });

  const shouldWriteEvent =
    !existing || existing.status !== nextStatus || Boolean(input.idempotencyKey) || input.forceEvent === true;
  let eventWrite: Awaited<ReturnType<typeof appendApplicationEventRecord>> | null = null;
  if (shouldWriteEvent) {
    const occurredAt = explicitOccurredAt ?? (nextStatus === "APPLIED" ? appliedAt : null) ?? new Date();
    eventWrite = await appendApplicationEventRecord(db, {
      applicationId: saved.id,
      jobId,
      actor: userId,
      eventType: eventTypeForStatus(nextStatus),
      fromStatus: existing?.status ?? null,
      toStatus: nextStatus,
      occurredAt,
      snapshotRef: input.snapshotRef
        ?? (input.variantId !== undefined
          ? (input.variantId ? { variantId: input.variantId } : undefined)
          : (existing?.variantId ? { variantId: existing.variantId } : undefined)),
      idempotencyKey: input.idempotencyKey,
    });
  }

  return {
    ...saved,
    applicationEvent: eventWrite?.event ?? null,
    eventReplayed: eventWrite?.replayed ?? false,
  };
}

export async function recordJobApplicationEvent(
  userId: string,
  jobId: string,
  input: ApplicationEventWriteInput,
  tx?: Prisma.TransactionClient,
) {
  const db: DbClient = tx ?? prisma;
  const occurredAt = parseDateValue(input.occurredAt, "occurredAt") ?? new Date();

  if (input.correctedFromEventId) {
    const application = await db.jobApplication.findFirst({
      where: { userId, jobId },
    });
    if (!application) return null;
    const original = await db.applicationEvent.findFirst({
      where: {
        id: input.correctedFromEventId,
        applicationId: application.id,
      },
    });
    const normalizedOriginal = original ? normalizeApplicationEvent(original, jobId) : null;
    if (!normalizedOriginal) {
      throw new ApplicationInputError("Cannot correct an event outside this application timeline");
    }
    if (normalizedOriginal.eventType !== input.eventType) {
      throw new ApplicationInputError("A correction must keep the original event type");
    }
    const correctionRecordedAt = new Date();
    const correction: ApplicationEventCorrection = {
      originalEventId: normalizedOriginal.id,
      originalEventType: normalizedOriginal.eventType,
      originalOccurredAt: normalizedOriginal.occurredAt,
      originalRecordedAt: normalizedOriginal.recordedAt,
      correctedAt: correctionRecordedAt.toISOString(),
      ...(input.correctionReason ? { reason: input.correctionReason } : {}),
    };
    const write = await appendApplicationEventRecord(db, {
      applicationId: application.id,
      jobId,
      actor: userId,
      eventType: input.eventType,
      fromStatus: application.status,
      toStatus: application.status,
      occurredAt,
      snapshotRef: input.snapshotRef,
      idempotencyKey: input.idempotencyKey,
      correctedFromEventId: input.correctedFromEventId,
      correction,
      recordedAt: correctionRecordedAt,
    });
    return {
      ...application,
      applicationEvent: write.event,
      eventReplayed: write.replayed,
    };
  }

  if (input.eventType === "exported" || input.eventType === "response") {
    const application = await ensureApplicationRecord(userId, jobId, db);
    if (!application) return null;
    const write = await appendApplicationEventRecord(db, {
      applicationId: application.id,
      jobId,
      actor: userId,
      eventType: input.eventType,
      fromStatus: application.status,
      toStatus: application.status,
      occurredAt,
      snapshotRef: input.snapshotRef,
      idempotencyKey: input.idempotencyKey,
    });
    return {
      ...application,
      applicationEvent: write.event,
      eventReplayed: write.replayed,
    };
  }

  const nextStatus = statusForEventType(input.eventType);
  if (!nextStatus) throw new ApplicationInputError("Unsupported application event type");
  return upsertApplication(
    userId,
    jobId,
    {
      status: nextStatus,
      appliedAt: input.eventType === "applied" ? occurredAt : undefined,
      variantId: input.snapshotRef?.variantId,
      occurredAt,
      snapshotRef: input.snapshotRef,
      idempotencyKey: input.idempotencyKey,
      forceEvent: true,
    },
    tx,
  );
}

export async function listApplicationEvents(
  userId: string,
  jobId: string,
  tx?: Prisma.TransactionClient,
): Promise<ApplicationEventTimelineItem[] | null> {
  const db: DbClient = tx ?? prisma;
  const job = await findAccessibleJob(db, userId, jobId);
  if (!job) return null;
  const application = await db.jobApplication.findFirst({
    where: { userId, jobId },
    select: { id: true },
  });
  if (!application) return [];
  const rows = await db.applicationEvent.findMany({
    where: { applicationId: application.id },
    orderBy: { at: "asc" },
  });
  return sortApplicationEvents(
    rows
      .map((row) => normalizeApplicationEvent(row, jobId))
      .filter((event): event is ApplicationEventTimelineItem => Boolean(event)),
  );
}
