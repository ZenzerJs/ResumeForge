import type { JobItem } from "./job-types";
import { workspaceStorage, workspaceInvalidated } from "@/lib/workspace-storage";

export type BulkAction = "archive" | "undo";
export type ArchiveItem = Pick<JobItem, "id" | "status"> & {
  label: string;
  applicationUpdatedAt: string | null;
  eventId?: string;
  localSnapshot?: string;
  localSnapshotFingerprint?: string;
  previousStatus?: JobItem["status"];
};
export type Outcome = {
  changed: ArchiveItem[];
  failed: ArchiveItem[];
  unavailable: ArchiveItem[];
};

export function archiveItems(jobs: JobItem[]): ArchiveItem[] {
  return jobs.map(job => ({
    id: job.id,
    label: [job.roleTitle, job.company].filter(Boolean).join(" · ") || "Untitled job",
    status: job.status,
    applicationUpdatedAt: job.applicationUpdatedAt ?? null,
  }));
}

const key = "resumeforge_guest_jobs";
const undoKey = "resumeforge_guest_archive_undo";

type ActiveJobStatus = Exclude<JobItem["status"], "ARCHIVED">;
type LocalArchiveUndoEntry = {
  previousStatus: ActiveJobStatus;
  applicationUpdatedAt: string | null;
  localSnapshotFingerprint?: string;
};

function isActiveJobStatus(value: unknown): value is ActiveJobStatus {
  return value === "SAVED" || value === "APPLIED" || value === "INTERVIEWING" ||
    value === "OFFER" || value === "REJECTED";
}

function fingerprintLocalSnapshot(snapshot: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < snapshot.length; index += 1) {
    hash ^= snapshot.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${snapshot.length}`;
}

function normalizeUndoEntry(value: unknown): LocalArchiveUndoEntry | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const previousStatus = raw.previousStatus;
  const applicationUpdatedAt = raw.applicationUpdatedAt;
  if (!isActiveJobStatus(previousStatus)) return null;
  if (applicationUpdatedAt !== null && typeof applicationUpdatedAt !== "string") return null;
  return {
    previousStatus,
    applicationUpdatedAt,
    ...(typeof raw.localSnapshotFingerprint === "string"
      ? { localSnapshotFingerprint: raw.localSnapshotFingerprint }
      : {}),
  };
}

function readLocalArchiveUndoEntries(): Record<string, LocalArchiveUndoEntry> {
  try {
    const parsed = JSON.parse(workspaceStorage.getItem(undoKey) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const entries: Record<string, LocalArchiveUndoEntry> = {};
    for (const [jobId, value] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = normalizeUndoEntry(value);
      if (entry) entries[jobId] = entry;
    }
    return entries;
  } catch {
    return {};
  }
}

function writeLocalArchiveUndoEntries(entries: Record<string, LocalArchiveUndoEntry>) {
  workspaceStorage.setItem(undoKey, JSON.stringify(entries));
}

function undoEntryForChangedItem(item: ArchiveItem): LocalArchiveUndoEntry | null {
  if (!item.previousStatus || !isActiveJobStatus(item.previousStatus)) return null;
  return {
    previousStatus: item.previousStatus,
    applicationUpdatedAt: item.applicationUpdatedAt,
    ...(item.localSnapshot
      ? { localSnapshotFingerprint: fingerprintLocalSnapshot(item.localSnapshot) }
      : {}),
  };
}

export function localUndoItemForJob(job: JobItem): ArchiveItem | null {
  if (job.status !== "ARCHIVED") return null;
  const label = [job.roleTitle, job.company].filter(Boolean).join(" · ") || "Untitled job";
  const entry = readLocalArchiveUndoEntries()[job.id];
  if (!entry) {
    return {
      id: job.id,
      label,
      status: "ARCHIVED",
      applicationUpdatedAt: job.applicationUpdatedAt ?? null,
      previousStatus: "SAVED",
    };
  }
  return {
    id: job.id,
    label,
    status: "ARCHIVED",
    applicationUpdatedAt: entry.applicationUpdatedAt,
    previousStatus: entry.previousStatus,
    ...(entry.localSnapshotFingerprint
      ? { localSnapshotFingerprint: entry.localSnapshotFingerprint }
      : {}),
  };
}

// Keep the undo snapshot in memory only. Never send guest records or titles to the API.
export function changeLocalArchive(rows: JobItem[], items: ArchiveItem[], action: BulkAction) {
  const next = [...rows];
  const result: Outcome = { changed: [], failed: [], unavailable: [] };
  for (const item of items) {
    const index = next.findIndex(row => row?.id === item.id);
    const row = next[index];
    const status = row?.status ?? "SAVED";
    const undo = action === "undo";
    const rowSnapshot = undo && row ? JSON.stringify(row) : null;
    const snapshotMatches = !undo || (!item.localSnapshot && !item.localSnapshotFingerprint) ||
      (item.localSnapshot
        ? rowSnapshot === item.localSnapshot
        : rowSnapshot !== null && fingerprintLocalSnapshot(rowSnapshot) === item.localSnapshotFingerprint);
    if (!row || status !== item.status || (row.applicationUpdatedAt ?? null) !== item.applicationUpdatedAt || (undo
      ? status !== "ARCHIVED" || !item.previousStatus || !snapshotMatches
      : status === "ARCHIVED")) {
      result.unavailable.push(item);
      continue;
    }
    const updated: JobItem = { ...row, status: undo ? item.previousStatus! : "ARCHIVED" };
    next[index] = updated;
    result.changed.push({
      ...item, status: updated.status, previousStatus: status,
      localSnapshot: undo ? undefined : JSON.stringify(updated),
    });
  }
  return { next, result };
}

export async function applyArchive(action: BulkAction, items: ArchiveItem[], local: boolean): Promise<Outcome> {
  const unique = [...new Map(items.map(item => [item.id, item])).values()];
  const failed = { changed: [], failed: unique, unavailable: [] };
  if (workspaceInvalidated() || !unique.length) return failed;
  try {
    if (local) {
      const rows = JSON.parse(workspaceStorage.getItem(key) ?? "null");
      if (!Array.isArray(rows)) return failed;
      const { next, result } = changeLocalArchive(rows, unique, action);
      if (result.changed.length) {
        if (action === "archive") {
          const previousEntries = readLocalArchiveUndoEntries();
          const nextEntries = { ...previousEntries };
          for (const item of result.changed) {
            const entry = undoEntryForChangedItem(item);
            if (entry) nextEntries[item.id] = entry;
          }
          writeLocalArchiveUndoEntries(nextEntries);
          try {
            workspaceStorage.setItem(key, JSON.stringify(next));
          } catch (error) {
            try {
              writeLocalArchiveUndoEntries(previousEntries);
            } catch {}
            throw error;
          }
        } else {
          workspaceStorage.setItem(key, JSON.stringify(next));
          try {
            const entries = readLocalArchiveUndoEntries();
            for (const item of result.changed) delete entries[item.id];
            writeLocalArchiveUndoEntries(entries);
          } catch {}
        }
      }
      return result;
    }

    const response = await fetch("/api/jobs/bulk-archive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action, items: unique.map(({ id, status, applicationUpdatedAt, eventId }) =>
          ({ id, status, applicationUpdatedAt, eventId })),
      }),
    });
    if (!response.ok) return failed;
    const { results } = await response.json();
    if (!Array.isArray(results)) return failed;
    const outcome: Outcome = { changed: [], failed: [], unavailable: [] };
    for (const item of unique) {
      const row = results.find(value => value?.id === item.id);
      const serverStatusMatches = action === "archive"
        ? row?.status === "ARCHIVED"
        : isActiveJobStatus(row?.status) && (!item.previousStatus || row.status === item.previousStatus);
      if (row?.ok === true && typeof row.eventId === "string" && typeof row.applicationUpdatedAt === "string"
          && serverStatusMatches) {
        outcome.changed.push({
          ...item, previousStatus: item.status, status: row.status,
          eventId: row.eventId, applicationUpdatedAt: row.applicationUpdatedAt,
        });
      } else if (row?.reason === "unavailable") outcome.unavailable.push(item);
      else outcome.failed.push(item);
    }
    return outcome;
  } catch {
    return failed;
  }
}
