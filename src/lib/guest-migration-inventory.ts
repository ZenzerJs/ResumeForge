import {
  BackupCoverLetterDraftSchema,
  readWorkspaceBackupData,
  type BackupCoverLetter,
  type BackupJob,
  type BackupStorageLike,
} from "@/lib/backup/workspace-backup";
import {
  eventTypeForStatus,
  normalizeApplicationEvent,
  statusForEventType,
  type ApplicationEventTimelineItem,
} from "@/lib/applications/event-history";
import { extractRequisitionUrl } from "@/lib/jobs/posting-identity";
import {
  GuestMigrationApplicationEventSchema,
  GuestMigrationCoverLetterSchema,
  GuestMigrationEvidenceItemSchema,
  GuestMigrationJobSchema,
  GuestMigrationJobStatusSchema,
  GuestMigrationResumeSchema,
  isCustomGuestDraftSource,
  type GuestMigrationApplicationEventInput,
  type GuestMigrationCoverLetterInput,
  type GuestMigrationEvidenceItemInput,
  type GuestMigrationJobInput,
  type GuestMigrationResumeInput,
} from "@/lib/guest-migration";

export const GUEST_APPLICATION_EVENTS_STORAGE_KEY = "resumeforge_application_events";

export interface InventoryEvidenceItem extends GuestMigrationEvidenceItemInput {
  originalId: string;
  keepLocal?: boolean;
}

export interface InventoryJob extends GuestMigrationJobInput {
  originalId: string;
  keepLocal?: boolean;
  unmigratable?: boolean;
  reviewReasons: string[];
}

export interface InventoryResume extends GuestMigrationResumeInput {
  originalId: string;
}

export interface GuestMigrationInventoryCounts {
  resumes: number;
  evidence: number;
  jobs: number;
  notes: number;
  statuses: number;
  coverLetters: number;
  events: number;
}

export interface GuestMigrationReferenceIssue {
  jobId: string;
  coverLetterClientId: string;
  citationId: string;
  kind: "missing-evidence" | "missing-bullet";
}

export interface GuestMigrationConflictPreview {
  hasLocalMasterResume: boolean;
  duplicateEvidenceTitleCount: number;
  duplicateRequisitionCount: number;
  unresolvedReferenceCount: number;
  reviewItemCount: number;
}

export interface GuestMigrationInventory {
  resumes: InventoryResume[];
  evidenceItems: InventoryEvidenceItem[];
  jobs: InventoryJob[];
  counts: GuestMigrationInventoryCounts;
  referenceIssues: GuestMigrationReferenceIssue[];
  conflicts: GuestMigrationConflictPreview;
  hasInventory: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseArray(raw: string | null | undefined): unknown[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cleanString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function nullableString(value: unknown): string | null | undefined {
  return typeof value === "string" ? value : value == null ? value : undefined;
}

function validIsoish(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function applyUrlFromNotes(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const match = notes.match(/(?:Apply(?: Link)?|Application URL):\s*(https?:\/\/[^\s|]+)/i);
  return match?.[1]?.trim() ?? null;
}

export function guestJobRequisitionKey(job: {
  clientId?: string;
  originalId?: string;
  ingestedJobId?: string | null;
  notes?: string | null;
}): string {
  const id = job.clientId ?? job.originalId ?? "unknown";
  if (job.ingestedJobId?.trim()) return `ingested:${job.ingestedJobId.trim().toLowerCase()}`;
  const canonicalUrl = extractRequisitionUrl(applyUrlFromNotes(job.notes));
  if (canonicalUrl) return `requisition:${canonicalUrl}`;
  return `guest:${id}`;
}

function normalizeEvidenceItems(data: ReturnType<typeof readWorkspaceBackupData>): InventoryEvidenceItem[] {
  const output: InventoryEvidenceItem[] = [];
  for (const item of data.evidence) {
    const candidate = {
      clientId: item.id,
      title: item.title,
      organization: item.organization ?? undefined,
      dates: item.dates ?? undefined,
      category: item.type.toUpperCase(),
      verifiedSummary: item.verifiedSummary,
      status: item.status,
      tags: item.tags,
      bullets: item.bullets.map((bullet, index) => ({
        clientId: bullet.id,
        text: bullet.text,
        technologies: bullet.technologies ?? [],
        roleAffinity: bullet.roleAffinity ?? [],
        verified: bullet.verified ?? false,
        orderIndex: bullet.orderIndex ?? index,
      })),
    };
    const parsed = GuestMigrationEvidenceItemSchema.safeParse(candidate);
    if (!parsed.success) {
      output.push({
        originalId: item.id,
        clientId: item.id,
        title: item.title.slice(0, 500) || "Untitled evidence",
        category: item.type.toUpperCase().slice(0, 50) || "PROJECT",
        keepLocal: true,
      });
    } else {
      output.push({ ...parsed.data, originalId: item.id });
    }
  }

  const bulletIdCounts = new Map<string, number>();
  for (const item of output) {
    for (const bullet of item.bullets ?? []) {
      if (typeof bullet !== "string" && bullet.clientId) {
        bulletIdCounts.set(bullet.clientId, (bulletIdCounts.get(bullet.clientId) ?? 0) + 1);
      }
    }
  }
  for (const item of output) {
    const hasDuplicateBulletId = (item.bullets ?? []).some((bullet) =>
      typeof bullet !== "string" && bullet.clientId && (bulletIdCounts.get(bullet.clientId) ?? 0) > 1
    );
    if (hasDuplicateBulletId) item.keepLocal = true;
  }
  return output;
}

function normalizeResumes(data: ReturnType<typeof readWorkspaceBackupData>): InventoryResume[] {
  return data.resumes.flatMap((resume) => {
    if (!isCustomGuestDraftSource(resume.typstSource)) return [];
    const candidate = {
      clientId: resume.id,
      title: resume.title || (resume.isMaster ? "Master resume" : "Guest resume draft"),
      typstSource: resume.typstSource,
      isMaster: resume.isMaster,
    };
    const parsed = GuestMigrationResumeSchema.safeParse(candidate);
    return parsed.success ? [{ ...parsed.data, originalId: resume.id }] : [];
  });
}

function coverLetterCandidate(
  letter: BackupCoverLetter | NonNullable<BackupJob["coverLetterDraft"]>,
  fallbackClientId: string,
  status: "DRAFT" | "FINAL",
): unknown {
  const stored = letter as BackupCoverLetter;
  return {
    clientId: "id" in stored && stored.id ? stored.id : fallbackClientId,
    title: letter.title,
    salutation: letter.salutation,
    openingParagraph: letter.openingParagraph,
    bodyParagraphs: letter.bodyParagraphs,
    closingParagraph: letter.closingParagraph,
    fullMarkdown: letter.fullMarkdown,
    typstSource: "typstSource" in stored ? stored.typstSource ?? undefined : undefined,
    evidenceCitations: letter.evidenceCitations ?? [],
    status,
  };
}

function normalizeLettersForJob(job: BackupJob): {
  letters: GuestMigrationCoverLetterInput[];
  invalidCount: number;
} {
  const letters: GuestMigrationCoverLetterInput[] = [];
  const seenIds = new Set<string>();
  const signatures = new Map<string, string>();
  let invalidCount = 0;
  const signatureFor = (letter: GuestMigrationCoverLetterInput) => JSON.stringify({
    title: letter.title,
    salutation: letter.salutation ?? null,
    openingParagraph: letter.openingParagraph,
    bodyParagraphs: letter.bodyParagraphs,
    closingParagraph: letter.closingParagraph,
    fullMarkdown: letter.fullMarkdown,
    typstSource: letter.typstSource ?? null,
    evidenceCitations: letter.evidenceCitations ?? [],
    status: letter.status ?? "DRAFT",
  });
  const addLetter = (parsed: ReturnType<typeof GuestMigrationCoverLetterSchema.safeParse>) => {
    if (!parsed.success) {
      invalidCount++;
      return;
    }
    const signature = signatureFor(parsed.data);
    if (seenIds.has(parsed.data.clientId)) {
      if (signatures.get(parsed.data.clientId) !== signature) invalidCount++;
      return;
    }
    if (Array.from(signatures.values()).includes(signature)) return;
    seenIds.add(parsed.data.clientId);
    signatures.set(parsed.data.clientId, signature);
    letters.push(parsed.data);
  };

  for (const letter of job.coverLetters ?? []) {
    addLetter(GuestMigrationCoverLetterSchema.safeParse(
      coverLetterCandidate(letter, `${job.id}-cover-letter`, letter.status === "FINAL" ? "FINAL" : "DRAFT"),
    ));
  }

  if (job.coverLetterDraft) {
    addLetter(GuestMigrationCoverLetterSchema.safeParse(
      coverLetterCandidate(job.coverLetterDraft, `cover-letter:${job.id}`, "DRAFT"),
    ));
  }

  return { letters, invalidCount };
}

function normalizeStoredApplicationEvents(storage: BackupStorageLike): {
  events: ApplicationEventTimelineItem[];
  invalidJobIds: Set<string>;
} {
  const events: ApplicationEventTimelineItem[] = [];
  const invalidJobIds = new Set<string>();
  for (const raw of parseArray(storage.getItem(GUEST_APPLICATION_EVENTS_STORAGE_KEY))) {
    if (!isRecord(raw) || (raw.actor !== "guest" && raw.actor !== undefined)) continue;
    if (typeof raw.jobId !== "string") continue;
    const normalized = normalizeApplicationEvent(
      {
        ...raw,
        applicationId: typeof raw.applicationId === "string" ? raw.applicationId : `guest-application:${raw.jobId}`,
      },
      raw.jobId,
    );
    if (normalized) events.push(normalized);
    else invalidJobIds.add(raw.jobId);
  }
  return { events, invalidJobIds };
}

function migrationEventFromTimeline(event: ApplicationEventTimelineItem): GuestMigrationApplicationEventInput | null {
  const parsed = GuestMigrationApplicationEventSchema.safeParse({
    clientId: event.id,
    eventType: event.eventType,
    occurredAt: event.occurredAt,
    recordedAt: event.recordedAt,
    snapshotRef: event.snapshotRef,
    idempotencyKey: event.idempotencyKey ?? `guest-event:${event.id}`.slice(0, 128),
    correctedFromEventId: event.correctedFromEventId,
    correctionReason: event.correction?.reason,
  });
  return parsed.success ? parsed.data : null;
}

function backupEvents(
  storageDataEvents: Array<{ id: string; jobId: string; fromStatus?: string | null; toStatus: string; at: string }>,
): Array<{ jobId: string; event: GuestMigrationApplicationEventInput }> {
  return storageDataEvents.flatMap((event) => {
    const eventType = eventTypeForStatus(event.toStatus);
    const occurredAt = validIsoish(event.at);
    if (!eventType || !occurredAt) return [];
    const parsed = GuestMigrationApplicationEventSchema.safeParse({
      clientId: event.id,
      eventType,
      fromStatus: GuestMigrationJobStatusSchema.safeParse(event.fromStatus).data,
      occurredAt,
      recordedAt: occurredAt,
      idempotencyKey: `guest-event:${event.id}`.slice(0, 128),
    });
    return parsed.success ? [{ jobId: event.jobId, event: parsed.data }] : [];
  });
}

function rawJobsWithInvalidDrafts(storage: BackupStorageLike): Set<string> {
  const invalid = new Set<string>();
  for (const raw of parseArray(storage.getItem("resumeforge_guest_jobs"))) {
    if (!isRecord(raw) || typeof raw.id !== "string" || raw.coverLetterDraft == null) continue;
    if (!BackupCoverLetterDraftSchema.safeParse(raw.coverLetterDraft).success) invalid.add(raw.id);
  }
  return invalid;
}

function normalizeJobs(
  data: ReturnType<typeof readWorkspaceBackupData>,
  storage: BackupStorageLike,
): { jobs: InventoryJob[]; invalidEventCount: number; orphanNoteCount: number } {
  const { events: timelineEvents, invalidJobIds: invalidTimelineEventJobIds } = normalizeStoredApplicationEvents(storage);
  const eventsByJob = new Map<string, Map<string, GuestMigrationApplicationEventInput>>();
  let invalidEventCount = 0;
  const addEvent = (jobId: string, event: GuestMigrationApplicationEventInput | null) => {
    if (!event) {
      invalidEventCount++;
      return;
    }
    const bucket = eventsByJob.get(jobId) ?? new Map<string, GuestMigrationApplicationEventInput>();
    const occurrenceKey = `${event.eventType}:${event.occurredAt}`;
    const existing = bucket.get(occurrenceKey);
    if (!existing) bucket.set(occurrenceKey, event);
    else if (!existing.fromStatus && event.fromStatus) existing.fromStatus = event.fromStatus;
    eventsByJob.set(jobId, bucket);
  };

  for (const event of timelineEvents) addEvent(event.jobId, migrationEventFromTimeline(event));
  for (const backupEvent of backupEvents(data.events)) addEvent(backupEvent.jobId, backupEvent.event);

  const invalidDraftJobIds = rawJobsWithInvalidDrafts(storage);
  const jobs: InventoryJob[] = [];
  for (const job of data.jobs) {
    const { letters, invalidCount } = normalizeLettersForJob(job);
    const reviewReasons: string[] = [];
    if (invalidCount > 0 || invalidDraftJobIds.has(job.id)) {
      reviewReasons.push("A malformed local cover letter could not be migrated and remains in browser storage for review.");
    }
    if (invalidTimelineEventJobIds.has(job.id)) {
      reviewReasons.push("A malformed local application event could not be migrated and remains in browser storage for review.");
    }
    const baseCandidate = {
      clientId: job.id,
      company: job.company ?? undefined,
      roleTitle: job.roleTitle ?? undefined,
      rawDescription: job.rawDescription ?? "",
      source: job.source,
      extractedRequirements: job.extractedRequirements,
      requirementsSource: ["unparsed", "auto", "ingested", "manual"].includes(job.requirementsSource ?? "")
        ? job.requirementsSource
        : undefined,
      status: GuestMigrationJobStatusSchema.safeParse(job.status).data,
      appliedAt: job.appliedAt ?? undefined,
      notes: job.notes ?? undefined,
      salaryLabel: job.salaryLabel ?? undefined,
      extractFailure: job.extractFailure ?? undefined,
      createdAt: validIsoish(job.createdAt),
      requisitionKey: guestJobRequisitionKey({
        clientId: job.id,
        ingestedJobId: job.ingestedJobId,
        notes: job.notes,
      }),
      coverLetters: letters,
      events: Array.from(eventsByJob.get(job.id)?.values() ?? []),
    };
    const eventIds = new Set((baseCandidate.events ?? []).map((event) => event.clientId));
    const missingCorrectionCount = (baseCandidate.events ?? []).filter((event) =>
      event.correctedFromEventId && !eventIds.has(event.correctedFromEventId)
    ).length;
    if (missingCorrectionCount > 0) {
      reviewReasons.push(`${missingCorrectionCount} application event correction${missingCorrectionCount === 1 ? "" : "s"} reference missing original events and require review.`);
    }
    const parsed = GuestMigrationJobSchema.safeParse(baseCandidate);
    if (!parsed.success) {
      jobs.push({
        originalId: job.id,
        clientId: job.id,
        rawDescription: job.rawDescription ?? "",
        keepLocal: true,
        unmigratable: true,
        reviewReasons: ["This job has fields outside the migration contract and remains in browser storage for review."],
      });
    } else {
      jobs.push({
        ...parsed.data,
        originalId: job.id,
        keepLocal: reviewReasons.length > 0,
        reviewReasons,
      });
    }
  }

  let orphanNoteCount = 0;
  const notesByJob = new Map<string, string[]>();
  for (const note of data.notes) {
    if (!note.jobId) {
      orphanNoteCount++;
      continue;
    }
    const bucket = notesByJob.get(note.jobId) ?? [];
    if (!bucket.includes(note.text)) bucket.push(note.text);
    notesByJob.set(note.jobId, bucket);
  }
  for (const job of jobs) {
    const notes = notesByJob.get(job.originalId) ?? [];
    const baseNotes = typeof job.notes === "string" ? job.notes : "";
    const additions = notes.filter((text) => text.trim() && !baseNotes.includes(text));
    const existingNoteText = [baseNotes, ...notes].join("\n").toLowerCase();
    if (job.salaryLabel?.trim() && !existingNoteText.includes(job.salaryLabel.trim().toLowerCase())) {
      additions.push(`Salary: ${job.salaryLabel.trim()}`);
    }
    if (additions.length === 0) continue;
    const mergedNotes = [baseNotes, ...additions].filter((text) => text.trim()).join("\n\n");
    if (mergedNotes.length <= 50_000) {
      job.notes = mergedNotes;
    } else {
      job.keepLocal = true;
      job.unmigratable = true;
      job.reviewReasons.push("The combined guest job notes exceed the migration contract and remain in browser storage for review.");
    }
  }

  return { jobs, invalidEventCount, orphanNoteCount };
}

function referenceIssuesFor(
  jobs: InventoryJob[],
  evidenceItems: InventoryEvidenceItem[],
): GuestMigrationReferenceIssue[] {
  const migratableEvidence = evidenceItems.filter((item) => !item.keepLocal);
  const evidenceIds = new Set(migratableEvidence.map((item) => item.originalId));
  const bulletIds = new Set<string>();
  for (const item of migratableEvidence) {
    for (const bullet of item.bullets ?? []) {
      if (typeof bullet !== "string" && bullet.clientId) bulletIds.add(bullet.clientId);
    }
  }
  const issues: GuestMigrationReferenceIssue[] = [];
  for (const job of jobs) {
    for (const letter of job.coverLetters ?? []) {
      for (const citationId of letter.evidenceCitations ?? []) {
        if (evidenceIds.has(citationId) || bulletIds.has(citationId)) continue;
        issues.push({
          jobId: job.originalId,
          coverLetterClientId: letter.clientId,
          citationId,
          kind: bulletIds.has(citationId) ? "missing-bullet" : "missing-evidence",
        });
      }
    }
  }
  return issues;
}

function conflictPreview(
  resumes: InventoryResume[],
  evidenceItems: InventoryEvidenceItem[],
  jobs: InventoryJob[],
  referenceIssues: GuestMigrationReferenceIssue[],
  invalidEventCount: number,
): GuestMigrationConflictPreview {
  const evidenceTitles = new Map<string, number>();
  for (const item of evidenceItems) {
    const key = item.title.trim().toLowerCase();
    evidenceTitles.set(key, (evidenceTitles.get(key) ?? 0) + 1);
  }
  const duplicateEvidenceTitleCount = Array.from(evidenceTitles.values()).reduce((sum, count) => sum + Math.max(0, count - 1), 0);

  const requisitions = new Map<string, number>();
  for (const job of jobs) {
    const key = job.requisitionKey ?? `guest:${job.originalId}`;
    requisitions.set(key, (requisitions.get(key) ?? 0) + 1);
  }
  const duplicateRequisitionCount = Array.from(requisitions.values()).reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  const reviewItemCount = jobs.filter((job) => job.keepLocal || job.reviewReasons.length > 0).length
    + evidenceItems.filter((item) => item.keepLocal).length
    + invalidEventCount;

  return {
    hasLocalMasterResume: resumes.some((resume) => resume.isMaster),
    duplicateEvidenceTitleCount,
    duplicateRequisitionCount,
    unresolvedReferenceCount: referenceIssues.length,
    reviewItemCount,
  };
}

export function readGuestMigrationInventory(storage: BackupStorageLike): GuestMigrationInventory {
  const data = readWorkspaceBackupData({ storage });
  const resumes = normalizeResumes(data);
  const evidenceItems = normalizeEvidenceItems(data);
  const { jobs, invalidEventCount, orphanNoteCount } = normalizeJobs(data, storage);
  const referenceIssues = referenceIssuesFor(jobs, evidenceItems);
  const conflicts = conflictPreview(resumes, evidenceItems, jobs, referenceIssues, invalidEventCount + orphanNoteCount);
  const coverLetters = jobs.reduce((sum, job) => sum + (job.coverLetters?.length ?? 0), 0);
  const events = jobs.reduce((sum, job) => sum + (job.events?.length ?? 0), 0);
  const counts = {
    resumes: resumes.length,
    evidence: evidenceItems.filter((item) => !item.keepLocal).length,
    jobs: jobs.filter((job) => !job.keepLocal || Boolean(job.rawDescription || job.company || job.roleTitle)).length,
    notes: data.notes.length,
    statuses: jobs.filter((job) => Boolean(job.status)).length,
    coverLetters,
    events,
  };
  return {
    resumes,
    evidenceItems,
    jobs,
    counts,
    referenceIssues,
    conflicts,
    hasInventory: counts.resumes + counts.evidence + counts.jobs > 0,
  };
}

export function stripInventoryForPayload<T extends { keepLocal?: boolean; unmigratable?: boolean; reviewReasons?: string[]; originalId?: string }>(
  item: T,
): Omit<T, "keepLocal" | "unmigratable" | "reviewReasons" | "originalId"> {
  const clone = { ...item } as Record<string, unknown>;
  delete clone.keepLocal;
  delete clone.unmigratable;
  delete clone.reviewReasons;
  delete clone.originalId;
  return clone as Omit<T, "keepLocal" | "unmigratable" | "reviewReasons" | "originalId">;
}
