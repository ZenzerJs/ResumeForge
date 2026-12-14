import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/security/auth-request";
import { extractResumeFacts } from "@/lib/facts/extract";
import { sanitizeError } from "@/lib/ai/redact";
import {
  GuestMigrationEvidenceItemSchema,
  GuestMigrationJobSchema,
  GuestMigrationResumeSchema,
  type GuestMigrationCoverLetterInput,
  type GuestMigrationEvidenceItemInput,
  type GuestMigrationJobInput,
  type GuestMigrationResumeInput,
} from "@/lib/guest-migration";
import {
  legacyMigrationKey,
  migrationScopedId,
  parseMigrationDate,
} from "@/lib/guest-migration-server";
import { serializeRequirementsWithMeta } from "@/lib/db/jobs";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import { isPlaceholderDescription } from "@/lib/ingestion/helpers";
import { statusForEventType } from "@/lib/applications/event-history";

const MigrateGuestDraftsSchema = z
  .object({
    typstSource: z.string().min(1, "typstSource is required").max(500_000).optional(),
    evidenceOnly: z.boolean().optional(),
    title: z.string().max(100).optional(),
    conflictStrategy: z
      .enum(["IMPORT_AS_DRAFT", "REPLACE_MASTER", "DISCARD"])
      .default("IMPORT_AS_DRAFT"),
    confirmReplaceMaster: z.boolean().optional(),
    evidenceItems: z.array(GuestMigrationEvidenceItemSchema).max(50).optional(),
    resumeItems: z.array(GuestMigrationResumeSchema).max(20).optional(),
    jobItems: z.array(GuestMigrationJobSchema).max(25).optional(),
    migrationId: z.string().uuid().optional(),
    idempotencyKey: z.string().max(160).optional(),
    migrationPhase: z.enum(["resume", "evidence", "jobs", "discard"]).optional(),
    accountUserId: z.string().min(1).max(200).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.conflictStrategy === "DISCARD") return;
    const hasTypstSource = Boolean(data.typstSource && data.typstSource.trim().length > 0);
    const hasEvidenceItems = Boolean(data.evidenceItems && data.evidenceItems.length > 0);
    const hasResumeItems = Boolean(data.resumeItems && data.resumeItems.length > 0);
    const hasJobItems = Boolean(data.jobItems && data.jobItems.length > 0);
    if (data.evidenceOnly) {
      if (!hasEvidenceItems) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["evidenceItems"],
          message: "evidenceItems is required when evidenceOnly is true",
        });
      }
      return;
    }
    if (!hasTypstSource && !hasEvidenceItems && !hasResumeItems && !hasJobItems) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["typstSource"],
        message: "typstSource, resumeItems, jobItems, or non-empty evidenceItems is required",
      });
    }
  });

type Tx = Prisma.TransactionClient;

type IdMap = {
  resumes: Record<string, string>;
  evidence: Record<string, string>;
  bullets: Record<string, string>;
  jobs: Record<string, string>;
  applications: Record<string, string>;
  coverLetters: Record<string, string>;
  events: Record<string, string>;
};

function emptyIdMap(): IdMap {
  return {
    resumes: {},
    evidence: {},
    bullets: {},
    jobs: {},
    applications: {},
    coverLetters: {},
    events: {},
  };
}

function evidenceLegacyKey(item: GuestMigrationEvidenceItemInput): string {
  return item.clientId ?? legacyMigrationKey("evidence", {
    title: item.title,
    organization: item.organization ?? null,
    category: item.category,
    verifiedSummary: item.verifiedSummary ?? null,
    bullets: item.bullets ?? [],
  });
}

function normalizeResumeInputs(data: z.infer<typeof MigrateGuestDraftsSchema>): GuestMigrationResumeInput[] {
  const output = new Map<string, GuestMigrationResumeInput>();
  for (const item of data.resumeItems ?? []) output.set(item.clientId, item);
  const trimmed = data.typstSource?.trim() ?? "";
  if (trimmed && !output.has("workspace-master")) {
    output.set("workspace-master", {
      clientId: "workspace-master",
      title: data.title || "Imported Guest Resume",
      typstSource: trimmed,
      isMaster: true,
    });
  }
  return Array.from(output.values());
}

async function migrateEvidenceBatch(
  tx: Tx,
  userId: string,
  evidenceItems: GuestMigrationEvidenceItemInput[],
  idMap: IdMap,
): Promise<{ evidenceCount: number; skippedDuplicateCount: number }> {
  let evidenceCount = 0;
  let skippedDuplicateCount = 0;
  if (evidenceItems.length === 0) return { evidenceCount, skippedDuplicateCount };

  const existingEvidenceRows = await tx.evidenceItem.findMany({
    where: { userId },
    select: { id: true, title: true },
  });
  const existingTitles = new Map(
    existingEvidenceRows.map((row) => [row.title.toLowerCase().trim(), row.id] as const),
  );

  for (const item of evidenceItems) {
    const clientKey = evidenceLegacyKey(item);
    const deterministicId = migrationScopedId(userId, "evidence", clientKey);
    const normTitle = item.title.toLowerCase().trim();
    const deterministicExisting = await tx.evidenceItem.findUnique({
      where: { id: deterministicId },
      select: { id: true },
    });
    const titleConflictId = !item.clientId ? existingTitles.get(normTitle) : undefined;

    let evidenceId = deterministicId;
    if (!deterministicExisting && titleConflictId) {
      evidenceId = titleConflictId;
      skippedDuplicateCount++;
      idMap.evidence[item.clientId ?? clientKey] = evidenceId;
      continue;
    }

    const bullets = (item.bullets ?? []).map((bullet) =>
      typeof bullet === "string" ? { text: bullet } : bullet
    );
    const summaryBullet = item.status === "verified"
      ? bullets.find((bullet) => bullet.verified)
      : bullets[0];

    await tx.evidenceItem.upsert({
      where: { id: deterministicId },
      update: {},
      create: {
        id: deterministicId,
        userId,
        type: (item.category || "project").toLowerCase(),
        title: item.title,
        organization: item.organization || null,
        dates: item.dates ?? null,
        verifiedSummary: item.verifiedSummary ?? (summaryBullet?.text || item.title),
        tags: JSON.stringify(item.tags || []),
        status: item.status ?? "draft",
      },
    });

    if (deterministicExisting) skippedDuplicateCount++;
    else evidenceCount++;
    existingTitles.set(normTitle, deterministicId);
    idMap.evidence[item.clientId ?? clientKey] = evidenceId;

    for (const [index, bullet] of bullets.entries()) {
      const bulletClientKey = bullet.clientId ?? `${clientKey}:bullet:${index}`;
      const bulletId = migrationScopedId(userId, "bullet", bulletClientKey);
      await tx.bullet.upsert({
        where: { id: bulletId },
        update: {},
        create: {
          id: bulletId,
          evidenceId,
          text: bullet.text,
          technologies: JSON.stringify(bullet.technologies ?? []),
          roleAffinity: JSON.stringify(bullet.roleAffinity ?? []),
          verified: bullet.verified ?? false,
          orderIndex: bullet.orderIndex ?? index,
        },
      });
      if (bullet.clientId) idMap.bullets[bullet.clientId] = bulletId;
    }
  }

  return { evidenceCount, skippedDuplicateCount };
}

async function masterFactSnapshot(tx: Tx, userId: string, typstSource: string) {
  const allVerifiedEvidence = await tx.evidenceItem.findMany({
    where: { userId, status: "verified" },
    include: {
      bullets: {
        where: { verified: true },
        orderBy: { orderIndex: "asc" },
      },
    },
  });
  return extractResumeFacts(typstSource, allVerifiedEvidence) as unknown as Prisma.InputJsonValue;
}

async function migrateResumeItems(
  tx: Tx,
  userId: string,
  resumeItems: GuestMigrationResumeInput[],
  strategy: "IMPORT_AS_DRAFT" | "REPLACE_MASTER",
  idMap: IdMap,
  legacyExistingMatchId?: string,
): Promise<{
  resumeId: string | null;
  isMaster: boolean;
  historySnapshotCreated: boolean;
  migratedCount: number;
}> {
  let firstResumeId: string | null = legacyExistingMatchId ?? null;
  let firstIsMaster = false;
  let historySnapshotCreated = false;
  let migratedCount = 0;

  for (const input of resumeItems) {
    const deterministicId = migrationScopedId(userId, "resume", input.clientId);
    let existing = legacyExistingMatchId
      ? await tx.resume.findUnique({ where: { id: legacyExistingMatchId } })
      : await tx.resume.findUnique({ where: { id: deterministicId } });

    if (existing && input.isMaster && strategy === "REPLACE_MASTER" && !existing.isMaster) {
      const currentMaster = await tx.resume.findFirst({ where: { userId, isMaster: true } });
      if (currentMaster && currentMaster.id !== existing.id) {
        await tx.masterHistory.create({
          data: {
            resumeId: currentMaster.id,
            title: currentMaster.title,
            typstSource: currentMaster.typstSource,
            reason: "GUEST_MIGRATION_OVERWRITE",
          },
        });
        historySnapshotCreated = true;
        await tx.resume.updateMany({ where: { userId, isMaster: true }, data: { isMaster: false } });
      }
      const factSnapshot = await masterFactSnapshot(tx, userId, existing.typstSource);
      existing = await tx.resume.update({
        where: { id: existing.id },
        data: { isMaster: true, isProtected: true, factSnapshot },
      });
    }

    if (!existing) {
      let targetIsMaster = false;
      if (input.isMaster) {
        const currentMaster = await tx.resume.findFirst({ where: { userId, isMaster: true } });
        if (!currentMaster) {
          targetIsMaster = true;
        } else if (strategy === "REPLACE_MASTER") {
          await tx.masterHistory.create({
            data: {
              resumeId: currentMaster.id,
              title: currentMaster.title,
              typstSource: currentMaster.typstSource,
              reason: "GUEST_MIGRATION_OVERWRITE",
            },
          });
          historySnapshotCreated = true;
          await tx.resume.updateMany({ where: { userId, isMaster: true }, data: { isMaster: false } });
          targetIsMaster = true;
        }
      }

      const factSnapshot = targetIsMaster
        ? await masterFactSnapshot(tx, userId, input.typstSource)
        : undefined;
      existing = await tx.resume.upsert({
        where: { id: deterministicId },
        update: {},
        create: {
          id: deterministicId,
          userId,
          title: input.title || (targetIsMaster ? "Master Resume" : "Imported Guest Draft"),
          typstSource: input.typstSource,
          isMaster: targetIsMaster,
          isProtected: targetIsMaster,
          factSnapshot,
        },
      });
      migratedCount++;
    }

    idMap.resumes[input.clientId] = existing.id;
    if (!firstResumeId) {
      firstResumeId = existing.id;
      firstIsMaster = existing.isMaster;
    } else if (input.clientId === "workspace-master") {
      firstResumeId = existing.id;
      firstIsMaster = existing.isMaster;
    }
  }

  return {
    resumeId: firstResumeId,
    isMaster: firstIsMaster,
    historySnapshotCreated,
    migratedCount,
  };
}

async function resolveCitation(tx: Tx, userId: string, citationId: string): Promise<string | null> {
  const evidenceId = migrationScopedId(userId, "evidence", citationId);
  const evidence = await tx.evidenceItem.findUnique({
    where: { id: evidenceId },
    select: { id: true },
  });
  if (evidence) return evidence.id;

  const bulletId = migrationScopedId(userId, "bullet", citationId);
  const bullet = await tx.bullet.findUnique({
    where: { id: bulletId },
    select: { evidenceId: true },
  });
  return bullet?.evidenceId ?? null;
}

async function migrateCoverLetter(
  tx: Tx,
  userId: string,
  targetJobId: string,
  letter: GuestMigrationCoverLetterInput,
  idMap: IdMap,
): Promise<{ created: boolean; requiresReview: boolean }> {
  const targetLetterId = migrationScopedId(userId, "cover-letter", `${targetJobId}:${letter.clientId}`);
  const mappedCitations: string[] = [];
  let requiresReview = false;
  for (const citation of letter.evidenceCitations ?? []) {
    const resolved = await resolveCitation(tx, userId, citation);
    if (resolved) {
      if (!mappedCitations.includes(resolved)) mappedCitations.push(resolved);
    } else {
      requiresReview = true;
      const marker = `unresolved-evidence:${citation}`.slice(0, 512);
      if (!mappedCitations.includes(marker)) mappedCitations.push(marker);
    }
  }

  const existing = await tx.coverLetter.findUnique({
    where: { id: targetLetterId },
    select: { id: true },
  });
  await tx.coverLetter.upsert({
    where: { id: targetLetterId },
    update: {},
    create: {
      id: targetLetterId,
      userId,
      jobId: targetJobId,
      variantId: null,
      title: letter.title,
      salutation: letter.salutation || "Dear Hiring Team,",
      openingParagraph: letter.openingParagraph,
      bodyParagraphs: JSON.stringify(letter.bodyParagraphs),
      closingParagraph: letter.closingParagraph,
      fullMarkdown: letter.fullMarkdown,
      typstSource: letter.typstSource ?? null,
      evidenceCitations: JSON.stringify(mappedCitations),
      status: letter.status ?? "DRAFT",
    },
  });
  idMap.coverLetters[letter.clientId] = targetLetterId;
  return { created: !existing, requiresReview };
}

function orderEventsForMigration<T extends { clientId: string; correctedFromEventId?: string }>(events: T[]): T[] {
  const eventIds = new Set(events.map((event) => event.clientId));
  const pending = [...events];
  const ordered: T[] = [];
  const orderedIds = new Set<string>();
  while (pending.length > 0) {
    const before = pending.length;
    for (let index = 0; index < pending.length;) {
      const event = pending[index]!;
      const correctionTarget = event.correctedFromEventId;
      if (correctionTarget && eventIds.has(correctionTarget) && !orderedIds.has(correctionTarget)) {
        index++;
        continue;
      }
      ordered.push(event);
      orderedIds.add(event.clientId);
      pending.splice(index, 1);
    }
    if (pending.length === before) {
      ordered.push(...pending);
      break;
    }
  }
  return ordered;
}

async function migrateJobItems(
  tx: Tx,
  userId: string,
  jobItems: GuestMigrationJobInput[],
  idMap: IdMap,
): Promise<{
  jobCount: number;
  applicationCount: number;
  coverLetterCount: number;
  eventCount: number;
  skippedDuplicateJobCount: number;
  requiresReviewCount: number;
}> {
  let jobCount = 0;
  let applicationCount = 0;
  let coverLetterCount = 0;
  let eventCount = 0;
  let skippedDuplicateJobCount = 0;
  let requiresReviewCount = 0;

  for (const job of jobItems) {
    const requisitionKey = job.requisitionKey || `guest:${job.clientId}`;
    const targetJobId = migrationScopedId(userId, "job", requisitionKey);
    const existingJob = await tx.job.findUnique({
      where: { id: targetJobId },
      select: { id: true },
    });
    const requirements = job.extractedRequirements
      ? serializeRequirementsWithMeta(job.extractedRequirements, job.requirementsSource ?? "manual")
      : !isPlaceholderDescription(job.rawDescription ?? "")
        ? serializeRequirementsWithMeta(parseJobDescription(job.rawDescription ?? ""), "auto")
        : JSON.stringify({ requiredSkills: [], preferredSkills: [], domainTerms: [] });
    const appliedAt = parseMigrationDate(job.appliedAt);
    const createdAt = parseMigrationDate(job.createdAt);
    const baseNotes = job.notes ?? "";
    const salaryNote = job.salaryLabel?.trim() && !baseNotes.toLowerCase().includes(job.salaryLabel.trim().toLowerCase())
      ? `Salary: ${job.salaryLabel.trim()}`
      : "";
    const migratedNotes = [baseNotes, salaryNote].filter((part) => part.trim()).join("\n\n") || null;

    await tx.job.upsert({
      where: { id: targetJobId },
      update: {},
      create: {
        id: targetJobId,
        userId,
        company: job.company || null,
        roleTitle: job.roleTitle || null,
        rawDescription: job.rawDescription ?? "",
        source: job.source || "pasted",
        extractedRequirements: requirements,
        status: job.status ?? "SAVED",
        appliedAt,
        notes: migratedNotes,
        extractFailure: job.extractFailure ?? null,
        ...(createdAt ? { createdAt } : {}),
      },
    });
    if (existingJob) skippedDuplicateJobCount++;
    else jobCount++;
    idMap.jobs[job.clientId] = targetJobId;

    const applicationId = migrationScopedId(userId, "application", targetJobId);
    const existingApplication = await tx.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true },
    });
    await tx.jobApplication.upsert({
      where: { id: applicationId },
      update: {},
      create: {
        id: applicationId,
        userId,
        jobId: targetJobId,
        variantId: null,
        status: job.status ?? "SAVED",
        appliedAt,
      },
    });
    if (!existingApplication) applicationCount++;
    idMap.applications[job.clientId] = applicationId;

    for (const letter of job.coverLetters ?? []) {
      const result = await migrateCoverLetter(tx, userId, targetJobId, letter, idMap);
      if (result.created) coverLetterCount++;
      if (result.requiresReview) requiresReviewCount++;
    }

    for (const event of orderEventsForMigration(job.events ?? [])) {
      const occurredAt = parseMigrationDate(event.occurredAt);
      const recordedAt = parseMigrationDate(event.recordedAt) ?? occurredAt;
      if (!occurredAt || !recordedAt) {
        requiresReviewCount++;
        continue;
      }
      let correctedFromEventId: string | undefined;
      if (event.correctedFromEventId) {
        const mappedCorrectionTarget = migrationScopedId(userId, "application-event", `${applicationId}:${event.correctedFromEventId}`);
        const correctionTarget = await tx.applicationEvent.findUnique({
          where: { id: mappedCorrectionTarget },
          select: { id: true },
        });
        if (!correctionTarget) {
          requiresReviewCount++;
          continue;
        }
        correctedFromEventId = correctionTarget.id;
      }

      const targetEventId = migrationScopedId(userId, "application-event", `${applicationId}:${event.clientId}`);
      const existingEvent = await tx.applicationEvent.findUnique({
        where: { id: targetEventId },
        select: { id: true },
      });
      await tx.applicationEvent.upsert({
        where: { id: targetEventId },
        update: {},
        create: {
          id: targetEventId,
          applicationId,
          fromStatus: event.fromStatus ?? null,
          toStatus: statusForEventType(event.eventType) ?? job.status ?? "SAVED",
          at: occurredAt,
          actor: userId,
          eventType: event.eventType,
          jobId: targetJobId,
          occurredAt,
          recordedAt,
          snapshotRef: event.snapshotRef as Prisma.InputJsonValue | undefined,
          idempotencyKey: event.idempotencyKey ?? `guest-event:${event.clientId}`.slice(0, 128),
          correctedFromEventId,
          correction: event.correctionReason
            ? ({ reason: event.correctionReason, migratedFromGuest: true } as unknown as Prisma.InputJsonValue)
            : undefined,
        },
      });
      if (!existingEvent) eventCount++;
      idMap.events[event.clientId] = targetEventId;
    }
  }

  return {
    jobCount,
    applicationCount,
    coverLetterCount,
    eventCount,
    skippedDuplicateJobCount,
    requiresReviewCount,
  };
}

function successDiscardResponse(migrationId?: string) {
  return NextResponse.json({
    success: true,
    data: {
      resumeId: null,
      isMaster: false,
      evidenceCount: 0,
      skippedDuplicateCount: 0,
      jobCount: 0,
      applicationCount: 0,
      coverLetterCount: 0,
      eventCount: 0,
      requiresReviewCount: 0,
      strategyApplied: "DISCARD",
      historySnapshotCreated: false,
      migrationId: migrationId || null,
      idMap: emptyIdMap(),
      discarded: true,
    },
  });
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const validation = MigrateGuestDraftsSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request payload",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const {
      typstSource,
      evidenceOnly,
      conflictStrategy,
      confirmReplaceMaster,
      evidenceItems = [],
      jobItems = [],
      migrationId,
      idempotencyKey,
      accountUserId,
    } = validation.data;

    if (accountUserId && accountUserId !== userId) {
      return NextResponse.json(
        {
          success: false,
          error: "ACCOUNT_CHANGED",
          message: "The signed-in account changed before this migration batch was written. No guest data was imported in this batch.",
        },
        { status: 409 }
      );
    }

    if (conflictStrategy === "DISCARD") {
      return successDiscardResponse(migrationId);
    }

    const resumeItems = evidenceOnly ? [] : normalizeResumeInputs(validation.data);
    const trimmedTypstSource = typstSource?.trim() ?? "";
    const shouldCreateResume = !evidenceOnly && resumeItems.length > 0;
    const hasMasterResumeInput = resumeItems.some((item) => item.isMaster);
    const usingLegacyResume = Boolean(trimmedTypstSource) && (validation.data.resumeItems?.length ?? 0) === 0;

    const existingMaster = hasMasterResumeInput
      ? await prisma.resume.findFirst({
          where: { userId, isMaster: true },
        })
      : null;

    if (shouldCreateResume && hasMasterResumeInput && conflictStrategy === "REPLACE_MASTER" && existingMaster && confirmReplaceMaster !== true) {
      return NextResponse.json(
        {
          success: false,
          error: "CONFIRMATION_REQUIRED",
          message: "Explicit confirmReplaceMaster confirmation is required to overwrite the existing Master Resume.",
        },
        { status: 400 }
      );
    }

    const existingMatch =
      migrationId && usingLegacyResume && shouldCreateResume
        ? await prisma.resume.findFirst({
            where: { userId, typstSource: trimmedTypstSource },
          })
        : null;

    if (existingMatch && evidenceItems.length === 0 && jobItems.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          resumeId: existingMatch.id,
          isMaster: existingMatch.isMaster,
          evidenceCount: 0,
          skippedDuplicateCount: 0,
          jobCount: 0,
          applicationCount: 0,
          coverLetterCount: 0,
          eventCount: 0,
          requiresReviewCount: 0,
          strategyApplied: conflictStrategy,
          historySnapshotCreated: false,
          migrationId,
          idempotencyKey: idempotencyKey ?? null,
          idMap: {
            ...emptyIdMap(),
            resumes: { "workspace-master": existingMatch.id },
          },
        },
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const idMap = emptyIdMap();
      const evidenceResult = await migrateEvidenceBatch(tx, userId, evidenceItems, idMap);
      const resumeResult = shouldCreateResume
        ? await migrateResumeItems(
            tx,
            userId,
            resumeItems,
            conflictStrategy === "REPLACE_MASTER" ? "REPLACE_MASTER" : "IMPORT_AS_DRAFT",
            idMap,
            existingMatch?.id,
          )
        : {
            resumeId: null,
            isMaster: false,
            historySnapshotCreated: false,
            migratedCount: 0,
          };
      const jobResult = await migrateJobItems(tx, userId, jobItems, idMap);

      return {
        resumeId: resumeResult.resumeId,
        isMaster: resumeResult.isMaster,
        evidenceCount: evidenceResult.evidenceCount,
        skippedDuplicateCount: evidenceResult.skippedDuplicateCount,
        jobCount: jobResult.jobCount,
        applicationCount: jobResult.applicationCount,
        coverLetterCount: jobResult.coverLetterCount,
        eventCount: jobResult.eventCount,
        skippedDuplicateJobCount: jobResult.skippedDuplicateJobCount,
        requiresReviewCount: jobResult.requiresReviewCount,
        resumeCount: resumeResult.migratedCount,
        strategyApplied: conflictStrategy,
        historySnapshotCreated: resumeResult.historySnapshotCreated,
        migrationId: migrationId || null,
        idempotencyKey: idempotencyKey ?? null,
        idMap,
      };
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to migrate guest drafts", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
