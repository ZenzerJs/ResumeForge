import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyBackupImport,
  BACKUP_STATE_STORAGE_KEY,
  EVIDENCE_STORAGE_KEY,
  exportWorkspaceBackup,
  HAS_GUEST_DRAFT_STORAGE_KEY,
  JOBS_STORAGE_KEY,
  MAX_ATTACHMENT_BYTES,
  previewBackupImport,
  readWorkspaceBackupData,
  RESUME_STORAGE_KEY,
  WRITING_PREFERENCES_STORAGE_KEY,
  type BackupStorageLike,
  type WorkspaceBackupData,
  type WorkspaceBackupFile,
} from "@/lib/backup/workspace-backup";

afterEach(() => vi.unstubAllGlobals());

interface MemoryBackupStorage extends BackupStorageLike {
  entries: Map<string, string>;
}

function memoryStorage(initial: Record<string, string> = {}): MemoryBackupStorage {
  const entries = new Map<string, string>(Object.entries(initial));
  return {
    entries,
    getItem(key: string) {
      return entries.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      entries.set(key, value);
    },
    removeItem(key: string) {
      entries.delete(key);
    },
  };
}

function snapshot(storage: MemoryBackupStorage): string {
  return JSON.stringify(Array.from(storage.entries.entries()).sort(([a], [b]) => a.localeCompare(b)));
}

const masterSource = "= RF16 Guest Master\n\n* Built a portable backup workflow.\n";
const replacementMasterSource = "= RF16 Replacement Master\n\n* Different master content.\n";
const createdAt = "2024-02-03T10:11:12.000Z";
const updatedAt = "2024-02-04T13:14:15.000Z";

const evidenceItem = {
  id: "evidence-rf16",
  type: "work",
  title: "Platform Engineer",
  organization: "Example Co",
  dates: "2021 – 2024",
  verifiedSummary: "Built backup restore tooling with validated rollback.",
  tags: ["TypeScript", "Backup"],
  status: "verified",
  createdAt,
  updatedAt,
  bullets: [
    {
      id: "bullet-rf16",
      text: "Built staged restores with rollback coverage.",
      technologies: ["TypeScript"],
      roleAffinity: ["Frontend"],
      verified: true,
      orderIndex: 0,
      createdAt,
      updatedAt,
    },
  ],
};

const jobRecord = {
  id: "job-rf16",
  company: "Example Co",
  roleTitle: "Frontend Engineer",
  rawDescription: "Build trustworthy resume tooling.",
  source: "pasted",
  extractedRequirements: {
    requiredSkills: ["TypeScript"],
    preferredSkills: ["Vitest"],
    domainTerms: ["backup"],
    roleTitle: "Frontend Engineer",
    company: "Example Co",
  },
  requirementsStatus: "COMPLETE",
  status: "SAVED",
  createdAt,
  updatedAt,
  notes: "Call backup owner before applying.",
  variants: [
    {
      id: "variant-rf16",
      jobId: "job-rf16",
      masterResumeId: "workspace-master",
      variantTitle: "Frontend variant",
      typstContent: "= Variant RF16",
      status: "READY",
      createdAt,
      updatedAt,
    },
  ],
  coverLetterDraft: {
    title: "Example Co cover letter",
    salutation: "Dear hiring team,",
    openingParagraph: "I build careful restore workflows.",
    bodyParagraphs: ["I validated citation relationships and rollback behavior."],
    closingParagraph: "Thank you for your time.",
    fullMarkdown: "Dear hiring team,\n\nI build careful restore workflows.",
    evidenceCitations: ["evidence-rf16", "bullet-rf16"],
    gapsAddressed: [],
  },
};

function seedGuestWorkspace(storage: MemoryBackupStorage, source = masterSource): void {
  storage.setItem(RESUME_STORAGE_KEY, source);
  storage.setItem(HAS_GUEST_DRAFT_STORAGE_KEY, "true");
  storage.setItem(EVIDENCE_STORAGE_KEY, JSON.stringify([evidenceItem]));
  storage.setItem(JOBS_STORAGE_KEY, JSON.stringify([jobRecord]));
  storage.setItem(
    WRITING_PREFERENCES_STORAGE_KEY,
    JSON.stringify({
      defaults: { spelling: "uk", bulletLength: "concise", tone: "formal" },
      overrides: {
        "job-rf16": { spelling: "us", bulletLength: "balanced", tone: "direct" },
      },
    })
  );
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return "null";
}
function hash(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}
function rehashedBackup(backup: WorkspaceBackupFile, data: WorkspaceBackupData): WorkspaceBackupFile {
  return {
    ...backup,
    contentHash: hash(data),
    checksums: {
      resumes: hash(data.resumes),
      evidence: hash(data.evidence),
      jobs: hash(data.jobs),
      notes: hash(data.notes),
      drafts: hash(data.drafts),
      citations: hash(data.citations),
      events: hash(data.events),
      writingPreferences: hash(data.writingPreferences),
    },
    data,
  };
}
function mutateBackup(
  backup: WorkspaceBackupFile,
  mutate: (data: WorkspaceBackupData) => void
): WorkspaceBackupFile {
  const data = structuredClone(backup.data);
  mutate(data);
  return rehashedBackup(backup, data);
}

async function validBackup() {
  const sourceStorage = memoryStorage();
  seedGuestWorkspace(sourceStorage);
  return exportWorkspaceBackup({
    storage: sourceStorage,
    now: () => new Date("2024-02-05T00:00:00.000Z"),
  });
}

async function expectRejectedBeforeWrite(candidate: unknown, code: string) {
  const target = memoryStorage();
  seedGuestWorkspace(target, "= Existing R1\n");
  const before = snapshot(target);
  const preview = await previewBackupImport(candidate, { storage: target });
  expect(preview.ok).toBe(false);
  expect(preview.errorCounts[code as keyof typeof preview.errorCounts]).toBeGreaterThan(0);
  expect(preview.errorCount).toBeGreaterThan(0);
  expect(preview.errors.map((error) => `${error.path}: ${error.message}`).join("\n")).not.toHaveLength(0);
  const applied = await applyBackupImport(candidate, { storage: target });
  expect(applied.ok).toBe(false);
  expect(snapshot(target)).toBe(before);
}

describe("RF-16 portable workspace backup", () => {
  it("RF-16-1 round-trips a guest workspace into an empty isolated profile and reimports idempotently", async () => {
    const backup = await validBackup();
    const target = memoryStorage();

    const applied = await applyBackupImport(JSON.stringify(backup), { storage: target });
    expect(applied.ok).toBe(true);
    expect(applied.masterAction).toBe("created");

    const roundTrip = await exportWorkspaceBackup({
      storage: target,
      now: () => new Date("2024-02-06T00:00:00.000Z"),
    });
    expect(roundTrip.data).toEqual(backup.data);
    expect(roundTrip.data.resumes[0]?.typstSource).toBe(masterSource);
    expect(roundTrip.data.evidence[0]).toMatchObject({
      status: "verified",
      createdAt,
      updatedAt,
      verifiedSummary: evidenceItem.verifiedSummary,
    });
    expect(roundTrip.data.evidence[0]?.bullets[0]).toMatchObject({
      id: "bullet-rf16",
      verified: true,
      createdAt,
      updatedAt,
    });
    expect(roundTrip.data.jobs[0]).toMatchObject({
      id: "job-rf16",
      createdAt,
      updatedAt,
      notes: jobRecord.notes,
    });
    expect(roundTrip.data.notes[0]).toMatchObject({ jobId: "job-rf16", text: jobRecord.notes });
    expect(roundTrip.data.drafts.some((draft) => draft.jobId === "job-rf16")).toBe(true);
    expect(roundTrip.data.citations.some((citation) => citation.evidenceId === "evidence-rf16")).toBe(true);
    expect(roundTrip.data.citations.some((citation) =>
      citation.evidenceId === "evidence-rf16" && citation.bulletId === "bullet-rf16"
    )).toBe(true);
    const targetPreview = await previewBackupImport(JSON.stringify(roundTrip), { storage: target });
    expect(targetPreview.ok).toBe(true);

    const countsBefore = JSON.parse(JSON.stringify(roundTrip.data)) as WorkspaceBackupData;
    const reapplied = await applyBackupImport(JSON.stringify(roundTrip), { storage: target });
    expect(reapplied.ok).toBe(true);
    expect(reapplied.duplicateRecords).toBeGreaterThan(0);
    const afterReimport = readWorkspaceBackupData({ storage: target });
    expect(afterReimport).toEqual(countsBefore);
    for (const collection of ["resumes", "evidence", "jobs", "notes", "drafts", "citations", "events"] as const) {
      const ids = afterReimport[collection].map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("produces deterministic content hashes independent of export time", async () => {
    const sourceStorage = memoryStorage();
    seedGuestWorkspace(sourceStorage);
    const first = await exportWorkspaceBackup({ storage: sourceStorage, now: () => new Date("2024-02-05T00:00:00.000Z") });
    const second = await exportWorkspaceBackup({ storage: sourceStorage, now: () => new Date("2024-02-06T00:00:00.000Z") });
    expect(first.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(first.contentHash).toBe(second.contentHash);
    expect(first.checksums).toEqual(second.checksums);
    expect(first.exportedAt).not.toBe(second.exportedAt);
  });

  it("respects RF-09 workspace isolation when exporting scoped data", async () => {
    const localStorage = memoryStorage();
    const sessionStorage = memoryStorage();
    vi.stubGlobal("window", { localStorage, sessionStorage });

    vi.resetModules();
    const guestWorkspace = await import("@/lib/workspace-storage");
    const guestBackupModule = await import("@/lib/backup/workspace-backup");
    expect(guestWorkspace.bindWorkspace("guest")).toBe(true);
    guestWorkspace.workspaceStorage.setItem(guestBackupModule.RESUME_STORAGE_KEY, "= Guest RF16 isolation marker\n");
    guestWorkspace.workspaceStorage.setItem(guestBackupModule.EVIDENCE_STORAGE_KEY, JSON.stringify([evidenceItem]));
    const guestBackup = await guestBackupModule.exportWorkspaceBackup();
    expect(JSON.stringify(guestBackup)).toContain("Guest RF16 isolation marker");

    vi.resetModules();
    const accountWorkspace = await import("@/lib/workspace-storage");
    const accountBackupModule = await import("@/lib/backup/workspace-backup");
    expect(accountWorkspace.bindWorkspace("account:rf16-test")).toBe(true);
    const accountBackup = await accountBackupModule.exportWorkspaceBackup();
    expect(JSON.stringify(accountBackup)).not.toContain("Guest RF16 isolation marker");
    expect(accountBackup.data.evidence).toHaveLength(0);
  });

  it("RF-16-2 rejects a future schema version before writes", async () => {
    const backup = await validBackup();
    await expectRejectedBeforeWrite({ ...backup, schemaVersion: 2 }, "unsupported-schema-version");
  });

  it("RF-16-2 rejects malformed objects before writes", async () => {
    await expectRejectedBeforeWrite({ schemaVersion: 1, app: "resumeforge-workspace-backup" }, "malformed-object");
  });

  it("RF-16-2 rejects missing citation targets before writes", async () => {
    const backup = await validBackup();
    const malformed = mutateBackup(backup, (data) => {
      data.citations.push({ id: "bad-citation", evidenceId: "missing-evidence" });
    });
    await expectRejectedBeforeWrite(malformed, "missing-citation-target");
  });

  it("RF-16-2 rejects oversized attachments before writes", async () => {
    const backup = await validBackup();
    const malformed = mutateBackup(backup, (data) => {
      data.evidence[0].attachments = [{
        id: "large-attachment",
        filename: "attachment-1",
        bytes: MAX_ATTACHMENT_BYTES + 1,
      }];
    });
    await expectRejectedBeforeWrite(malformed, "oversized-attachment");
  });

  it("RF-16-2 rejects unsafe archive paths before writes", async () => {
    const backup = await validBackup();
    for (const filename of ["../secret.txt", "/absolute.txt", "\\windows\\system", "C:\\secret.txt", "bad\0name"]) {
      const malformed = mutateBackup(backup, (data) => {
        data.evidence[0].attachments = [{ id: "unsafe-attachment", filename, bytes: 1 }];
      });
      await expectRejectedBeforeWrite(malformed, "unsafe-path");
    }
  });

  it("RF-16-3 keeps R1 untouched by default and stores a conflicting incoming master as a separate draft", async () => {
    const backup = await validBackup();
    const target = memoryStorage();
    seedGuestWorkspace(target, replacementMasterSource);

    const preview = await previewBackupImport(JSON.stringify(backup), { storage: target });
    expect(preview.ok).toBe(true);
    expect(preview.conflicts.masterResume).toMatchObject({ defaultAction: "separate-draft" });

    const applied = await applyBackupImport(JSON.stringify(backup), { storage: target });
    expect(applied.ok).toBe(true);
    expect(applied.masterAction).toBe("separate-draft");
    expect(target.getItem(RESUME_STORAGE_KEY)).toBe(replacementMasterSource);
    const restored = readWorkspaceBackupData({ storage: target });
    const draft = restored.resumes.find((entry) => entry.id === applied.createdDraftIds?.[0]);
    expect(draft).toMatchObject({ isMaster: false, typstSource: masterSource });
  });

  it("RF-16-3 blocks unconfirmed master replacement and honors explicit replacement confirmation", async () => {
    const backup = await validBackup();
    const target = memoryStorage();
    seedGuestWorkspace(target, replacementMasterSource);

    const blocked = await applyBackupImport(JSON.stringify(backup), {
      storage: target,
      conflictPolicy: "replace-master",
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.masterAction).toBe("blocked");
    expect(target.getItem(RESUME_STORAGE_KEY)).toBe(replacementMasterSource);

    const replaced = await applyBackupImport(JSON.stringify(backup), {
      storage: target,
      conflictPolicy: "replace-master",
      confirmReplaceMaster: true,
    });
    expect(replaced.ok).toBe(true);
    expect(replaced.masterAction).toBe("replaced");
    expect(target.getItem(RESUME_STORAGE_KEY)).toBe(masterSource);
  });

  it("RF-16-3 rolls staged writes back atomically after a simulated quota failure", async () => {
    const backup = await validBackup();
    const target = memoryStorage();
    seedGuestWorkspace(target, replacementMasterSource);
    target.setItem(BACKUP_STATE_STORAGE_KEY, JSON.stringify(readWorkspaceBackupData({ storage: target })));
    const before = snapshot(target);

    const applied = await applyBackupImport(JSON.stringify(backup), {
      storage: target,
      simulateQuotaFailureOnKey: JOBS_STORAGE_KEY,
    });
    expect(applied.ok).toBe(false);
    expect(applied.rolledBack).toBe(true);
    expect(snapshot(target)).toBe(before);
    expect(target.getItem(RESUME_STORAGE_KEY)).toBe(replacementMasterSource);
  });

  it("RF-16-3 preserves original data when storage itself throws a persistent quota error", async () => {
    const backup = await validBackup();
    const base = memoryStorage();
    seedGuestWorkspace(base, replacementMasterSource);
    const before = snapshot(base);
    const throwingStorage: MemoryBackupStorage = {
      entries: base.entries,
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (key === JOBS_STORAGE_KEY) {
          const error = new Error("Persistent synthetic quota failure");
          error.name = "QuotaExceededError";
          throw error;
        }
        base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem(key),
    };

    const applied = await applyBackupImport(JSON.stringify(backup), { storage: throwingStorage });
    expect(applied.ok).toBe(false);
    expect(applied.rolledBack).toBe(true);
    expect(snapshot(base)).toBe(before);
  });

  it("RF-16-3 rolls back a key when storage applies a write before throwing once", async () => {
    const backup = await validBackup();
    const base = memoryStorage();
    seedGuestWorkspace(base, replacementMasterSource);
    const before = snapshot(base);
    let shouldThrow = true;
    const throwingStorage: MemoryBackupStorage = {
      entries: base.entries,
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        base.setItem(key, value);
        if (key === JOBS_STORAGE_KEY && shouldThrow) {
          shouldThrow = false;
          const error = new Error("Write-then-throw quota failure");
          error.name = "QuotaExceededError";
          throw error;
        }
      },
      removeItem: (key) => base.removeItem(key),
    };

    const applied = await applyBackupImport(JSON.stringify(backup), { storage: throwingStorage });
    expect(applied.ok).toBe(false);
    expect(applied.rolledBack).toBe(true);
    expect(snapshot(base)).toBe(before);
  });

  it("RF-16-4 excludes provider, credential, token, and session cache markers from data, metadata, and filenames", async () => {
    const apiMarker = "FAKE-RF16-API-KEY-91f8d2";
    const tokenMarker = "FAKE-RF16-SESSION-TOKEN-72bc91";
    const providerMarker = "FAKE-RF16-PROVIDER-LOG-510aa";
    const sourceStorage = memoryStorage({
      resumeforge_ai_settings: JSON.stringify({ provider: "openai", apiKey: apiMarker }),
      resumeforge_active_job_id: tokenMarker,
      resumeforge_provider_logs: providerMarker,
      "rf:v2:guest:chat": tokenMarker,
    });
    seedGuestWorkspace(sourceStorage);
    const evidenceWithSensitiveNoise = [{
      ...evidenceItem,
      apiKey: apiMarker,
      sessionToken: tokenMarker,
      metadata: { providerLog: providerMarker, nested: { credential: tokenMarker } },
      attachments: [{
        id: "attachment-secret-name",
        filename: `${tokenMarker}.pdf`,
        bytes: 4,
        dataBase64: "AAAA",
      }],
    }];
    sourceStorage.setItem(EVIDENCE_STORAGE_KEY, JSON.stringify(evidenceWithSensitiveNoise));

    const backup = await exportWorkspaceBackup({ storage: sourceStorage });
    const serialized = JSON.stringify(backup);
    expect(serialized).not.toContain(apiMarker);
    expect(serialized).not.toContain(tokenMarker);
    expect(serialized).not.toContain(providerMarker);
    expect(serialized).not.toContain("apiKey");
    expect(serialized).not.toContain("sessionToken");
    expect(serialized).not.toContain("providerLog");
    expect(serialized).not.toContain(`${tokenMarker}.pdf`);
    expect(backup.warning).toContain("personal information");
  });
});
