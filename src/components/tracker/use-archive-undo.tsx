"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import {
  applyArchive,
  archiveItems,
  localUndoItemForJob,
  type ArchiveItem,
} from "./bulk-archive";
import type { JobItem } from "./job-types";

type ArchiveNotice = {
  kind: "success" | "error";
  message: string;
  jobId: string;
  undoItem?: ArchiveItem;
};

function focusRowAction(jobId: string) {
  window.setTimeout(() => {
    const escaped = typeof CSS !== "undefined" ? CSS.escape(jobId) : jobId;
    const target =
      document.querySelector<HTMLElement>(`[data-testid="more-actions-btn-${escaped}"]`) ??
      document.querySelector<HTMLElement>(`[data-testid="job-select-btn-${escaped}"]`);
    target?.focus();
  }, 0);
}

export function useArchiveUndo({
  jobs,
  local,
  setJobs,
  refresh,
}: {
  jobs: JobItem[];
  local: boolean;
  setJobs: Dispatch<SetStateAction<JobItem[]>>;
  refresh: () => void;
}) {
  const [pendingArchive, setPendingArchive] = useState<ArchiveItem | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<ArchiveNotice | null>(null);
  const runningRef = useRef<Set<string>>(new Set());
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const replaceJob = (jobId: string, updater: (job: JobItem) => JobItem) => {
    setJobs((current) => current.map((job) => (job.id === jobId ? updater(job) : job)));
  };

  const setPending = (jobId: string, value: boolean) => {
    setPendingIds((current) => ({ ...current, [jobId]: value }));
  };

  const failOperation = (jobId: string, message: string) => {
    setNotice({ kind: "error", message, jobId });
    focusRowAction(jobId);
  };

  async function performArchive(item: ArchiveItem) {
    setPendingArchive(null);
    if (runningRef.current.has(item.id)) return;
    if (item.status === "ARCHIVED") {
      setNotice({
        kind: "success",
        message: `${item.label} is already archived. No changes were made.`,
        jobId: item.id,
      });
      return;
    }

    const original = jobsRef.current.find((job) => job.id === item.id);
    if (!original) {
      failOperation(item.id, `Could not find ${item.label}. No changes were made.`);
      return;
    }

    runningRef.current.add(item.id);
    setPending(item.id, true);
    replaceJob(item.id, (job) => ({ ...job, status: "ARCHIVED" }));
    try {
      const result = await applyArchive("archive", [item], local);
      const changed = result.changed.find((row) => row.id === item.id);
      if (changed) {
        replaceJob(item.id, (job) => ({
          ...job,
          status: changed.status,
          applicationUpdatedAt: changed.applicationUpdatedAt,
        }));
        setNotice({
          kind: "success",
          message: `Archived ${item.label}.`,
          jobId: item.id,
          undoItem: changed,
        });
        refreshRef.current();
      } else {
        replaceJob(item.id, () => original);
        const reason = result.unavailable.some((row) => row.id === item.id)
          ? "it changed in another tab or window"
          : "the archive write could not be confirmed";
        failOperation(item.id, `Unable to archive ${item.label}: ${reason}. The row was restored.`);
      }
    } finally {
      runningRef.current.delete(item.id);
      setPending(item.id, false);
    }
  }

  async function performRestore(item: ArchiveItem) {
    if (runningRef.current.has(item.id)) return;
    const original = jobsRef.current.find((job) => job.id === item.id);
    runningRef.current.add(item.id);
    setPending(item.id, true);
    if (original) {
      replaceJob(item.id, (job) => ({ ...job, status: item.previousStatus ?? "SAVED" }));
    }
    try {
      const result = await applyArchive("undo", [item], local);
      const changed = result.changed.find((row) => row.id === item.id);
      if (changed) {
        replaceJob(item.id, (job) => ({
          ...job,
          status: changed.status,
          applicationUpdatedAt: changed.applicationUpdatedAt,
        }));
        setNotice({
          kind: "success",
          message: `Restored ${item.label}.`,
          jobId: item.id,
        });
        refreshRef.current();
      } else {
        if (original) replaceJob(item.id, () => original);
        const reason = result.unavailable.some((row) => row.id === item.id)
          ? "it changed in another tab or window"
          : "the restore write could not be confirmed";
        failOperation(item.id, `Unable to restore ${item.label}: ${reason}. The row was restored.`);
      }
    } finally {
      runningRef.current.delete(item.id);
      setPending(item.id, false);
    }
  }

  const requestArchive = (jobId: string) => {
    const job = jobsRef.current.find((row) => row.id === jobId);
    if (!job) return;
    setNotice(null);
    setPendingArchive(archiveItems([job])[0]);
  };

  const requestRestore = (jobId: string) => {
    const job = jobsRef.current.find((row) => row.id === jobId);
    if (!job || job.status !== "ARCHIVED") return;
    const item = local ? localUndoItemForJob(job) : archiveItems([job])[0];
    if (!item) return;
    setNotice(null);
    void performRestore(item);
  };

  const feedback = (
    <>
      <ConfirmDialog
        open={Boolean(pendingArchive)}
        onOpenChange={(open) => {
          if (!open) setPendingArchive(null);
        }}
        title="Archive job?"
        description={
          pendingArchive
            ? `Archive "${pendingArchive.label}"? You can undo this immediately or restore it later from Archived.`
            : ""
        }
        confirmLabel="Archive job"
        dialogTestId="archive-job-confirm-modal"
        confirmTestId="confirm-archive-job-btn"
        cancelTestId="cancel-archive-job-btn"
        onConfirm={() => {
          const item = pendingArchive;
          if (item) return performArchive(item);
        }}
      />
      {notice ? (
        <div
          data-testid="archive-undo-notice"
          role={notice.kind === "error" ? "alert" : "status"}
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm",
            notice.kind === "error"
              ? "border-status-danger/40 bg-status-danger/10 text-status-danger"
              : "border-signal/35 bg-signal/10 text-status-success-soft",
          )}
        >
          <p className="min-w-0 flex-1">{notice.message}</p>
          {notice.undoItem ? (
            <button
              type="button"
              data-testid="archive-undo-btn"
              disabled={Boolean(pendingIds[notice.jobId])}
              onClick={() => void performRestore(notice.undoItem!)}
              className="min-h-10 rounded-md px-2 text-xs font-semibold text-primary hover:bg-elevated disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
            >
              Undo archive
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss archive message"
            data-testid="dismiss-archive-notice-btn"
            onClick={() => setNotice(null)}
            className="min-h-10 rounded-md px-2 text-xs font-semibold text-text-secondary hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-panel"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </>
  );

  return {
    feedback,
    requestArchive,
    requestRestore,
    isPending: (jobId: string) => Boolean(pendingIds[jobId]),
  };
}
