import type { GuestEvidenceItemPayload } from "@/lib/guest-evidence";
import {
  GUEST_EVIDENCE_MIGRATION_BATCH_SIZE,
  GUEST_JOB_MIGRATION_BATCH_SIZE,
  guestMigrationIdempotencyKey,
  type GuestMigrationEvidenceItemInput,
  type GuestMigrationJobInput,
  type GuestMigrationResumeInput,
} from "@/lib/guest-migration";
import type { GuestMigrationInventory, InventoryEvidenceItem, InventoryJob, InventoryResume } from "@/lib/guest-migration-inventory";
import { stripInventoryForPayload } from "@/lib/guest-migration-inventory";

export type GuestMigrationConflictStrategy = "IMPORT_AS_DRAFT" | "REPLACE_MASTER" | "DISCARD";

export interface GuestMigrationStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface MigrationExecutionInventory {
  resumes: InventoryResume[];
  evidenceItems: InventoryEvidenceItem[];
  jobs: InventoryJob[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

function localContentKey(prefix: string, value: unknown): string {
  const input = stableStringify(value);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(16)}`;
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

function writeArrayOrRemove(storage: GuestMigrationStorageLike, key: string, rows: unknown[]) {
  if (rows.length > 0) storage.setItem(key, JSON.stringify(rows));
  else storage.removeItem(key);
}

function removeIdsFromStoredArray(
  storage: GuestMigrationStorageLike | null | undefined,
  key: string,
  ids: ReadonlySet<string>,
) {
  if (!storage || ids.size === 0) return;
  const rows = parseArray(storage.getItem(key));
  if (rows.length === 0) return;
  const remaining = rows.filter((row) => {
    if (!isRecord(row) || typeof row.id !== "string") return true;
    return !ids.has(row.id);
  });
  writeArrayOrRemove(storage, key, remaining);
}

function pruneBackupState(
  storage: GuestMigrationStorageLike | null | undefined,
  acknowledged: {
    resumeIds: ReadonlySet<string>;
    evidenceIds: ReadonlySet<string>;
    bulletIds: ReadonlySet<string>;
    jobIds: ReadonlySet<string>;
    eventIds: ReadonlySet<string>;
  },
) {
  if (!storage) return;
  const raw = storage.getItem("resumeforge_workspace_backup_state");
  if (!raw) return;
  try {
    const state: unknown = JSON.parse(raw);
    if (!isRecord(state)) return;
    const next = { ...state } as Record<string, unknown>;
    const filterRows = (key: string, predicate: (row: Record<string, unknown>) => boolean) => {
      if (!Array.isArray(next[key])) return;
      next[key] = (next[key] as unknown[]).filter((row) => !isRecord(row) || predicate(row));
    };
    filterRows("resumes", (row) => typeof row.id !== "string" || !acknowledged.resumeIds.has(row.id));
    filterRows("evidence", (row) => typeof row.id !== "string" || !acknowledged.evidenceIds.has(row.id));
    filterRows("jobs", (row) => typeof row.id !== "string" || !acknowledged.jobIds.has(row.id));
    filterRows("events", (row) => {
      if (typeof row.id === "string" && acknowledged.eventIds.has(row.id)) return false;
      if (typeof row.jobId === "string" && acknowledged.jobIds.has(row.jobId)) return false;
      return true;
    });
    filterRows("notes", (row) => typeof row.jobId !== "string" || !acknowledged.jobIds.has(row.jobId));
    filterRows("drafts", (row) => typeof row.jobId !== "string" || !acknowledged.jobIds.has(row.jobId));
    filterRows("citations", (row) => {
      if (typeof row.evidenceId === "string" && acknowledged.evidenceIds.has(row.evidenceId)) return false;
      if (typeof row.bulletId === "string" && acknowledged.bulletIds.has(row.bulletId)) return false;
      if (typeof row.targetId === "string" && acknowledged.jobIds.has(row.targetId)) return false;
      return true;
    });
    storage.setItem("resumeforge_workspace_backup_state", JSON.stringify(next));
  } catch {
    // A malformed backup-state cache must never block migration cleanup.
  }
}

function evidenceInventoryFromLegacy(
  evidenceItems: GuestEvidenceItemPayload[],
  rawEvidenceEntries?: unknown[],
): InventoryEvidenceItem[] {
  return evidenceItems.map((item, index) => {
    const raw = rawEvidenceEntries?.[index];
    const rawRecord = isRecord(raw) ? raw : undefined;
    const clientId = typeof rawRecord?.id === "string" && rawRecord.id
      ? rawRecord.id
      : localContentKey("legacy-evidence", raw ?? item);
    const rawBullets = Array.isArray(rawRecord?.bullets) ? rawRecord.bullets : [];
    const bullets = (item.bullets ?? []).map((bullet, bulletIndex) => {
      const rawBullet = rawBullets[bulletIndex];
      const rawBulletId = isRecord(rawBullet) && typeof rawBullet.id === "string" ? rawBullet.id : undefined;
      if (typeof bullet === "string") {
        return {
          clientId: rawBulletId ?? localContentKey("legacy-bullet", { clientId, bulletIndex, text: bullet }),
          text: bullet,
        };
      }
      return {
        ...bullet,
        clientId: rawBulletId ?? localContentKey("legacy-bullet", { clientId, bulletIndex, text: bullet.text }),
      };
    });
    return {
      ...item,
      clientId,
      bullets,
      originalId: clientId,
    } as InventoryEvidenceItem;
  });
}

function inventoryFromLegacyParams(params: {
  draftSource: string | null | undefined;
  hasCustomResumeDraft: boolean;
  evidenceItems: GuestEvidenceItemPayload[];
  rawEvidenceEntries?: unknown[];
}): MigrationExecutionInventory {
  const resumes: InventoryResume[] = params.hasCustomResumeDraft && params.draftSource?.trim()
    ? [{
        clientId: "workspace-master",
        title: "Imported Guest Resume",
        typstSource: params.draftSource,
        isMaster: true,
        originalId: "workspace-master",
      }]
    : [];
  return {
    resumes,
    evidenceItems: evidenceInventoryFromLegacy(params.evidenceItems, params.rawEvidenceEntries),
    jobs: [],
  };
}

function sortedResumes(resumes: InventoryResume[]): InventoryResume[] {
  return [...resumes].sort((a, b) => Number(b.isMaster === true) - Number(a.isMaster === true));
}

function stripEvidence(item: InventoryEvidenceItem): GuestMigrationEvidenceItemInput {
  return stripInventoryForPayload(item) as GuestMigrationEvidenceItemInput;
}

function stripJob(job: InventoryJob): GuestMigrationJobInput {
  return stripInventoryForPayload(job) as GuestMigrationJobInput;
}

function stripResume(resume: InventoryResume): GuestMigrationResumeInput {
  return stripInventoryForPayload(resume) as GuestMigrationResumeInput;
}

function responseError(json: unknown, fallback: string): string {
  if (isRecord(json)) {
    if (typeof json.message === "string" && json.message) return json.message;
    if (typeof json.error === "string" && json.error) return json.error;
  }
  return fallback;
}

type MigrationAckKind = "resumes" | "evidence" | "bullets" | "jobs" | "applications" | "coverLetters" | "events";

function responseIdMap(json: unknown, kind: MigrationAckKind): Record<string, unknown> | null {
  if (!isRecord(json) || !isRecord(json.data) || !isRecord(json.data.idMap)) return null;
  const mapping = json.data.idMap[kind];
  return isRecord(mapping) ? mapping : null;
}

function missingAcknowledgedIds(json: unknown, kind: MigrationAckKind, clientIds: string[]): string[] {
  const mapping = responseIdMap(json, kind);
  if (!mapping) return clientIds;
  return clientIds.filter((clientId) => typeof mapping[clientId] !== "string" || !mapping[clientId]);
}

function evidenceAcknowledgementError(json: unknown, batch: InventoryEvidenceItem[]): string | null {
  const evidenceIds = batch.map((item) => item.clientId).filter((id): id is string => Boolean(id));
  const bulletIds = batch.flatMap((item) => (item.bullets ?? []).flatMap((bullet) =>
    typeof bullet !== "string" && bullet.clientId ? [bullet.clientId] : []
  ));
  if (missingAcknowledgedIds(json, "evidence", evidenceIds).length > 0) return "Evidence persistence acknowledgement was incomplete.";
  if (missingAcknowledgedIds(json, "bullets", bulletIds).length > 0) return "Evidence bullet persistence acknowledgement was incomplete.";
  return null;
}

function resumeAcknowledgementError(json: unknown, resumes: InventoryResume[]): string | null {
  return missingAcknowledgedIds(json, "resumes", resumes.map((resume) => resume.clientId)).length > 0
    ? "Resume persistence acknowledgement was incomplete."
    : null;
}

function jobAcknowledgementError(json: unknown, batch: InventoryJob[]): string | null {
  const jobIds = batch.map((job) => job.clientId);
  const applicationIds = batch.map((job) => job.clientId);
  const coverLetterIds = batch.flatMap((job) => (job.coverLetters ?? []).map((letter) => letter.clientId));
  const eventIds = batch
    .filter((job) => !job.keepLocal && job.reviewReasons.length === 0)
    .flatMap((job) => (job.events ?? []).map((event) => event.clientId));
  if (missingAcknowledgedIds(json, "jobs", jobIds).length > 0) return "Job persistence acknowledgement was incomplete.";
  if (missingAcknowledgedIds(json, "applications", applicationIds).length > 0) return "Application persistence acknowledgement was incomplete.";
  if (missingAcknowledgedIds(json, "coverLetters", coverLetterIds).length > 0) return "Cover letter persistence acknowledgement was incomplete.";
  if (missingAcknowledgedIds(json, "events", eventIds).length > 0) return "Application event persistence acknowledgement was incomplete.";
  return null;
}

export async function executeGuestMigrationBatches(params: {
  storage: GuestMigrationStorageLike | null | undefined;
  fetchFn: typeof fetch;
  draftSource: string | null | undefined;
  hasCustomResumeDraft: boolean;
  evidenceItems: GuestEvidenceItemPayload[];
  rawEvidenceEntries?: unknown[];
  inventory?: GuestMigrationInventory;
  strategy: GuestMigrationConflictStrategy;
  confirmReplaceMaster: boolean;
  migrationId: string;
  accountUserId?: string;
  shouldAbort?: () => boolean;
  onResumeMigrated?: () => void;
  onRemainingEvidenceChange?: (remaining: GuestEvidenceItemPayload[], remainingRaw: unknown[]) => void;
}): Promise<
  | { ok: true; remainingEvidence: GuestEvidenceItemPayload[] }
  | { ok: false; error: string; remainingEvidence: GuestEvidenceItemPayload[] }
> {
  const {
    storage,
    fetchFn,
    strategy,
    confirmReplaceMaster,
    migrationId,
    accountUserId,
    shouldAbort,
    onResumeMigrated,
    onRemainingEvidenceChange,
  } = params;

  const inventory: MigrationExecutionInventory = params.inventory
    ? {
        resumes: sortedResumes(params.inventory.resumes),
        evidenceItems: params.inventory.evidenceItems.filter((item) => !item.keepLocal),
        jobs: params.inventory.jobs.filter((job) => job.clientId),
      }
    : inventoryFromLegacyParams(params);
  const evidenceItems = params.inventory ? inventory.evidenceItems : evidenceInventoryFromLegacy(params.evidenceItems, params.rawEvidenceEntries);
  const abortError = "Migration aborted because the active account workspace changed. No additional batches were sent.";
  const isAborted = () => shouldAbort?.() === true;

  const post = async (payload: Record<string, unknown>) => {
    if (isAborted()) {
      return { ok: false as const, json: { message: abortError }, aborted: true };
    }
    const res = await fetchFn("/api/auth/migrate-guest-drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json: unknown = await res.json().catch(() => null);
    if (isAborted()) {
      return { ok: false as const, json: { message: abortError }, aborted: true };
    }
    return { ok: res.ok && isRecord(json) && json.success === true, json, aborted: false };
  };

  const basePayload = {
    conflictStrategy: strategy,
    migrationId,
    ...(accountUserId ? { accountUserId } : {}),
  };

  if (strategy === "DISCARD") {
    const result = await post({
      ...basePayload,
      migrationPhase: "discard",
      idempotencyKey: guestMigrationIdempotencyKey(migrationId, "discard", 0),
    });
    if (result.ok) return { ok: true, remainingEvidence: [] };
    return {
      ok: false,
      error: responseError(result.json, "Failed to discard guest draft."),
      remainingEvidence: params.evidenceItems,
    };
  }

  const acknowledgedEvidenceIds = new Set<string>();
  const acknowledgedBulletIds = new Set<string>();
  const acknowledgedResumeIds = new Set<string>();
  const acknowledgedJobIds = new Set<string>();
  const acknowledgedEventIds = new Set<string>();
  let remainingEvidence = [...evidenceItems];
  let sentResume = false;

  const fail = (error: string) => {
    pruneBackupState(storage, {
      resumeIds: acknowledgedResumeIds,
      evidenceIds: acknowledgedEvidenceIds,
      bulletIds: acknowledgedBulletIds,
      jobIds: acknowledgedJobIds,
      eventIds: acknowledgedEventIds,
    });
    const outwardRemaining = params.inventory
      ? remainingEvidence as GuestEvidenceItemPayload[]
      : params.evidenceItems.slice(params.evidenceItems.length - remainingEvidence.length);
    return {
      ok: false as const,
      error,
      remainingEvidence: outwardRemaining,
    };
  };

  const acknowledgeEvidenceBatch = (batch: InventoryEvidenceItem[]) => {
    const batchIds = new Set(batch.map((item) => item.originalId));
    for (const item of batch) {
      acknowledgedEvidenceIds.add(item.originalId);
      for (const bullet of item.bullets ?? []) {
        if (typeof bullet !== "string" && bullet.clientId) acknowledgedBulletIds.add(bullet.clientId);
      }
    }
    removeIdsFromStoredArray(storage, "resumeforge_guest_evidence", batchIds);
    remainingEvidence = remainingEvidence.slice(batch.length);
    const remainingIds = new Set(remainingEvidence.map((item) => item.originalId));
    const remainingRaw = parseArray(storage?.getItem("resumeforge_guest_evidence"))
      .filter((row) => isRecord(row) && typeof row.id === "string" && remainingIds.has(row.id));
    onRemainingEvidenceChange?.(remainingEvidence as GuestEvidenceItemPayload[], remainingRaw);
  };

  const sendResume = async (batchIndex: number, evidenceBatch?: InventoryEvidenceItem[]) => {
    const resumes = inventory.resumes.map(stripResume);
    const primary = inventory.resumes[0];
    const payload: Record<string, unknown> = {
      ...basePayload,
      confirmReplaceMaster: strategy === "REPLACE_MASTER" ? confirmReplaceMaster : undefined,
      migrationPhase: evidenceBatch ? "evidence" : "resume",
      idempotencyKey: guestMigrationIdempotencyKey(migrationId, evidenceBatch ? "evidence" : "resume", batchIndex),
      title: primary?.title || "Imported Guest Resume",
      typstSource: primary?.typstSource,
      resumeItems: resumes,
      ...(evidenceBatch ? { evidenceItems: evidenceBatch.map(stripEvidence) } : {}),
    };
    return post(payload);
  };

  if (evidenceItems.length === 0 && inventory.resumes.length > 0) {
    const result = await sendResume(0);
    if (!result.ok) return fail(responseError(result.json, "Failed to import guest draft to account."));
    const acknowledgementError = resumeAcknowledgementError(result.json, inventory.resumes);
    if (acknowledgementError) {
      return fail(`${acknowledgementError} Unconfirmed guest records remain in browser storage.`);
    }
    sentResume = true;
    for (const resume of inventory.resumes) acknowledgedResumeIds.add(resume.originalId);
    storage?.removeItem("resumeforge_typst_source");
    storage?.removeItem("resumeforge_has_guest_draft");
    onResumeMigrated?.();
  }

  let evidenceBatchIndex = 0;
  while (remainingEvidence.length > 0) {
    const batch = remainingEvidence.slice(0, GUEST_EVIDENCE_MIGRATION_BATCH_SIZE);
    let result: Awaited<ReturnType<typeof post>>;
    if (!sentResume && inventory.resumes.length > 0) {
      result = await sendResume(evidenceBatchIndex, batch);
    } else {
      result = await post({
        ...basePayload,
        evidenceOnly: true,
        migrationPhase: "evidence",
        idempotencyKey: guestMigrationIdempotencyKey(migrationId, "evidence", evidenceBatchIndex),
        evidenceItems: batch.map(stripEvidence),
      });
    }

    if (!result.ok) {
      return fail(responseError(result.json, "Failed to import guest draft to account."));
    }
    const acknowledgementError = (!sentResume && inventory.resumes.length > 0)
      ? resumeAcknowledgementError(result.json, inventory.resumes) ?? evidenceAcknowledgementError(result.json, batch)
      : evidenceAcknowledgementError(result.json, batch);
    if (acknowledgementError) {
      return fail(`${acknowledgementError} Unconfirmed guest records remain in browser storage.`);
    }

    if (!sentResume && inventory.resumes.length > 0) {
      sentResume = true;
      for (const resume of inventory.resumes) acknowledgedResumeIds.add(resume.originalId);
      storage?.removeItem("resumeforge_typst_source");
      storage?.removeItem("resumeforge_has_guest_draft");
      onResumeMigrated?.();
    }

    acknowledgeEvidenceBatch(batch);
    evidenceBatchIndex++;
  }

  let jobBatchIndex = 0;
  const jobsToMigrate = inventory.jobs.filter((job) => !job.unmigratable);

  while (jobBatchIndex * GUEST_JOB_MIGRATION_BATCH_SIZE < jobsToMigrate.length) {
    const batch = jobsToMigrate.slice(
      jobBatchIndex * GUEST_JOB_MIGRATION_BATCH_SIZE,
      (jobBatchIndex + 1) * GUEST_JOB_MIGRATION_BATCH_SIZE,
    );
    const result = await post({
      ...basePayload,
      migrationPhase: "jobs",
      idempotencyKey: guestMigrationIdempotencyKey(migrationId, "job", jobBatchIndex),
      jobItems: batch.map(stripJob),
    });
    if (!result.ok) {
      return fail(responseError(result.json, "Failed to import guest workspace to account."));
    }
    const acknowledgementError = jobAcknowledgementError(result.json, batch);
    if (acknowledgementError) {
      return fail(`${acknowledgementError} Unconfirmed guest records remain in browser storage.`);
    }

    const responseEventIds = isRecord(result.json) && isRecord(result.json.data) && isRecord(result.json.data.idMap) && isRecord(result.json.data.idMap.events)
      ? new Set(Object.keys(result.json.data.idMap.events))
      : new Set<string>();
    for (const job of batch) {
      if (!job.keepLocal) acknowledgedJobIds.add(job.originalId);
      for (const event of job.events ?? []) {
        if (responseEventIds.has(event.clientId)) acknowledgedEventIds.add(event.clientId);
      }
    }
    const completedJobIds = new Set(batch.filter((job) => !job.keepLocal).map((job) => job.originalId));
    removeIdsFromStoredArray(storage, "resumeforge_guest_jobs", completedJobIds);
    if (acknowledgedEventIds.size > 0) {
      removeIdsFromStoredArray(storage, "resumeforge_application_events", acknowledgedEventIds);
    }
    jobBatchIndex++;
  }

  pruneBackupState(storage, {
    resumeIds: acknowledgedResumeIds,
    evidenceIds: acknowledgedEvidenceIds,
    bulletIds: acknowledgedBulletIds,
    jobIds: acknowledgedJobIds,
    eventIds: acknowledgedEventIds,
  });

  return { ok: true, remainingEvidence: [] };
}
