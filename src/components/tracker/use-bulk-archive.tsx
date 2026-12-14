"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { workspaceInvalidated } from "@/lib/workspace-storage";
import { applyArchive, archiveItems, type ArchiveItem, type BulkAction } from "./bulk-archive";
import type { JobItem } from "./job-types";

type Report = {
  action: BulkAction;
  changed: ArchiveItem[];
  failed: ArchiveItem[];
  unavailable: ArchiveItem[];
};

const actionClass = "min-h-10 rounded-md px-2 text-xs font-semibold text-primary hover:bg-elevated disabled:opacity-50";

export function useBulkArchive({ jobs, scope, local, enabled, refresh }: {
  jobs: JobItem[];
  scope: string;
  local: boolean;
  enabled: boolean;
  refresh: () => void;
}) {
  const [selection, setSelection] = useState<string[] | null>(null);
  const [confirmation, setConfirmation] = useState<ArchiveItem[]>([]);
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const refreshCurrent = useRef(refresh);
  useEffect(() => { refreshCurrent.current = refresh; }, [refresh]);

  const eligible = jobs.filter(job => job.status !== "ARCHIVED" &&
    (local || job.userId !== null || job.applicationUpdatedAt));
  const revision = JSON.stringify(eligible.map(job => [job.id, job.status, job.applicationUpdatedAt]));
  useEffect(() => {
    setSelection(current => current === null ? null : []);
    setConfirmation([]);
  }, [scope, revision]);

  const selected = eligible.filter(job => selection?.includes(job.id));
  const all = selected.length === eligible.length;
  const selectPage = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectPage.current) selectPage.current.indeterminate = selected.length > 0 && !all;
  }, [all, selected.length]);

  async function run(action: BulkAction, items: ArchiveItem[], retry = false) {
    if (running.current || !items.length || workspaceInvalidated()) return;
    running.current = true;
    setBusy(true);
    setSelection(null);
    setConfirmation([]);
    try {
      const result = await applyArchive(action, items, local);
      if (workspaceInvalidated()) return;
      setReport({
        action,
        changed: [...(retry ? report?.changed ?? [] : []), ...result.changed],
        unavailable: [...(retry ? report?.unavailable ?? [] : []), ...result.unavailable],
        failed: result.failed,
      });
      refreshCurrent.current();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const count = confirmation.length;
  const label = "Archive " + count + (count === 1 ? " job" : " jobs");
  const controls = enabled && !busy && eligible.length > 0 && !report && (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-1 border-b border-hairline px-3 text-xs">
      {selection === null ? (
        <button type="button" className={actionClass} onClick={() => setSelection([])}>Select jobs</button>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input id="select-page" name="select-page" ref={selectPage} type="checkbox" className="size-4 accent-primary" checked={all}
              onChange={() => setSelection(all ? [] : eligible.map(job => job.id))} />
            Select this page
          </label>
          <button type="button" disabled={!selected.length} className={actionClass}
            onClick={() => setConfirmation(archiveItems(selected))}>Archive selected ({selected.length})</button>
          <button type="button" className={actionClass + " text-text-secondary"} onClick={() => setSelection(null)}>Cancel</button>
        </>
      )}
    </div>
  );

  const feedback = (
    <>
      <ConfirmDialog open={count > 0} title={label + "?"} confirmLabel={label}
        description={"Only the " + count + " selected " + (count === 1 ? "job" : "jobs") +
          " on this page will move to Archived. You can undo this from the results."}
        onOpenChange={open => { if (!open) setConfirmation([]); }}
        onConfirm={() => run("archive", confirmation)} />
      {busy ? <p role="status" className="px-4 py-3 text-sm">Updating jobs…</p> : report && (
        <div className="max-h-[30dvh] shrink-0 overflow-y-auto border-b border-hairline bg-panel px-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-3">
            <p role="status" className="py-2 font-semibold">
              {report.changed.length} {report.action === "archive" ? "archived" : "restored"}
              {report.failed.length > 0 && " · " + report.failed.length + " failed"}
              {report.unavailable.length > 0 && " · " + report.unavailable.length + " skipped"}
            </p>
            {report.failed.length > 0 && <button className={actionClass} type="button"
              onClick={() => run(report.action, report.failed, true)}>Retry failed</button>}
            {report.action === "archive" && report.changed.length > 0 &&
              <button className={actionClass} type="button" onClick={() => run("undo", report.changed)}>Undo archive</button>}
            <button type="button" className={actionClass + " text-text-secondary"} onClick={() => setReport(undefined)}>Done</button>
          </div>
          <details className="pb-2 text-xs text-text-secondary">
            <summary className="cursor-pointer py-1">Job results</summary>
            <ul className="space-y-1 py-1">
              {report.failed.map(item => <li key={item.id}>{item.label} · Couldn’t confirm update</li>)}
              {report.unavailable.map(item => <li key={item.id}>{item.label} · Changed or unavailable</li>)}
              {report.changed.map(item => <li key={item.id}>{item.label} · {report.action === "archive" ? "Archived" : "Restored"}</li>)}
            </ul>
          </details>
        </div>
      )}
    </>
  );

  function checkbox(job: JobItem) {
    if (!enabled || selection === null || !eligible.includes(job)) return null;
    return (
      <label className="relative z-10 flex min-h-11 w-8 shrink-0 cursor-pointer justify-center pt-2">
        <input id={"select-job-" + job.id} name={"select-job-" + job.id} type="checkbox" className="size-4 accent-primary" checked={selection.includes(job.id)}
          aria-label={"Select " + (job.roleTitle || "Untitled job") + (job.company ? " at " + job.company : "")}
          onChange={event => setSelection(event.target.checked
            ? [...selection, job.id] : selection.filter(id => id !== job.id))} />
      </label>
    );
  }

  return { controls, feedback, checkbox };
}
