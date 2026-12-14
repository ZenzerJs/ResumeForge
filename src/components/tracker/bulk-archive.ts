import type { JobItem } from "./job-types";
import { workspaceStorage, workspaceInvalidated } from "@/lib/workspace-storage";

export type BulkAction = "archive" | "undo";
export type ArchiveItem = Pick<JobItem, "id" | "status"> & {
  label: string;
  applicationUpdatedAt: string | null;
  eventId?: string;
  localSnapshot?: string;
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

// Keep the undo snapshot in memory only. Never send guest records or titles to the API.
export function changeLocalArchive(rows: JobItem[], items: ArchiveItem[], action: BulkAction) {
  const next = [...rows];
  const result: Outcome = { changed: [], failed: [], unavailable: [] };
  for (const item of items) {
    const index = next.findIndex(row => row?.id === item.id);
    const row = next[index];
    const status = row?.status ?? "SAVED";
    const undo = action === "undo";
    if (!row || status !== item.status || (row.applicationUpdatedAt ?? null) !== item.applicationUpdatedAt || (undo
      ? status !== "ARCHIVED" || !item.previousStatus || JSON.stringify(row) !== item.localSnapshot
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
      if (result.changed.length) workspaceStorage.setItem(key, JSON.stringify(next));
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
      if (row?.ok === true && typeof row.eventId === "string" && typeof row.applicationUpdatedAt === "string"
          && row.status === (action === "archive" ? "ARCHIVED" : item.previousStatus)) {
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
