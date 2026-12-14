"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import {
  applyBackupImport,
  BACKUP_PERSONAL_DATA_WARNING,
  exportWorkspaceBackup,
  previewBackupImport,
  type BackupImportPreview,
} from "@/lib/backup/workspace-backup";

type BackupStatus = {
  tone: "neutral" | "success" | "error";
  message: string;
} | null;

function backupFileName(date = new Date()): string {
  return `resumeforge-workspace-backup-${date.toISOString().slice(0, 10)}.json`;
}

function formatErrorCounts(preview: BackupImportPreview): string[] {
  return Object.entries(preview.errorCounts)
    .filter(([, count]) => typeof count === "number" && count > 0)
    .map(([code, count]) => `${code}: ${count}`);
}

export function WorkspaceBackupSettings() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [pendingBackupText, setPendingBackupText] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>("");
  const [replaceMaster, setReplaceMaster] = useState(false);
  const [status, setStatus] = useState<BackupStatus>(null);

  const resetImport = () => {
    setPreview(null);
    setPendingBackupText(null);
    setPendingFileName("");
    setReplaceMaster(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleExport = async () => {
    setIsExporting(true);
    setStatus(null);
    try {
      const backup = await exportWorkspaceBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = backupFileName();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setStatus({
        tone: "success",
        message: "Backup exported. Store it somewhere private; it contains personal information.",
      });
    } catch {
      setStatus({ tone: "error", message: "Couldn't export this workspace backup. Check browser storage and try again." });
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    setStatus(null);
    setPreview(null);
    setPendingBackupText(null);
    setReplaceMaster(false);
    try {
      const text = await file.text();
      const report = await previewBackupImport(text);
      setPendingBackupText(text);
      setPendingFileName(file.name);
      setPreview(report);
      setStatus(
        report.ok
          ? { tone: "neutral", message: "Review the import preview before restoring anything." }
          : {
              tone: "error",
              message: `Backup validation found ${report.errorCount} error${report.errorCount === 1 ? "" : "s"}. Nothing was written.`,
            }
      );
    } catch {
      resetImport();
      setStatus({ tone: "error", message: "Couldn't read that backup file. Nothing was written." });
    } finally {
      setIsImporting(false);
    }
  };

  const handleCancel = () => {
    resetImport();
    setStatus({ tone: "neutral", message: "Import canceled. Existing workspace data and hashes are unchanged." });
  };

  const handleConfirm = async () => {
    if (!pendingBackupText || !preview?.ok) return;
    setIsApplying(true);
    setStatus(null);
    try {
      const result = await applyBackupImport(pendingBackupText, {
        conflictPolicy: replaceMaster ? "replace-master" : "separate-draft",
        confirmReplaceMaster: replaceMaster,
      });
      if (!result.ok) {
        setStatus({
          tone: "error",
          message: result.rolledBack
            ? `${result.error ?? "Restore failed."} Original workspace data was restored.`
            : result.error ?? "Restore failed before completion.",
        });
        return;
      }
      const draftNote = result.masterAction === "separate-draft"
        ? " The incoming master was saved as a separate draft; your existing master is unchanged."
        : result.masterAction === "replaced"
          ? " The protected master was replaced after explicit confirmation."
          : "";
      setStatus({
        tone: "success",
        message: `Backup restored.${draftNote}`,
      });
      resetImport();
    } catch {
      setStatus({ tone: "error", message: "Restore failed unexpectedly. Check browser storage and verify your data before retrying." });
    } finally {
      setIsApplying(false);
    }
  };

  const errorCountLabels = preview ? formatErrorCounts(preview) : [];
  const hasMasterConflict = preview?.conflicts.masterResume != null;

  return (
    <section
      id="workspace-backup"
      data-testid="workspace-backup-settings"
      className="scroll-mt-24 space-y-4 border-t border-hairline pt-6 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
          Portable workspace backup
        </h2>
        <span className="font-mono text-xs text-text-secondary">schema v1 · local JSON</span>
      </div>

      <div
        data-testid="backup-personal-data-warning"
        className="flex items-start gap-3 rounded-lg border border-status-warning/35 bg-status-warning/10 p-4 text-sm text-foreground"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-warning" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Backups contain personal information.</p>
          <p className="text-text-secondary">
            {BACKUP_PERSONAL_DATA_WARNING} API keys and credentials are excluded, along with provider logs and device-specific session caches.
          </p>
        </div>
      </div>

      <p className="text-muted-foreground">
        Export resumes, evidence, jobs, notes, drafts, citations, events, and writing preferences from this browser workspace.
        Importing always shows a validation and conflict preview before any write.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          data-testid="export-backup-btn"
          onClick={() => void handleExport()}
          disabled={isExporting}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
        >
          {isExporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          {isExporting ? "Preparing backup…" : "Export backup (.json)"}
        </button>

        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-control bg-canvas px-4 py-2 font-medium text-foreground hover:bg-elevated focus-within:ring-2 focus-within:ring-primary/60">
          {isImporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          {isImporting ? "Validating…" : "Import backup"}
          <input id="backup-file" name="backup-file"
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            data-testid="backup-import-file"
            onChange={(event) => void handleFileChange(event)}
            className="sr-only"
          />
        </label>
      </div>

      {preview && (
        <div
          data-testid="backup-import-preview"
          className="space-y-4 rounded-lg border border-hairline bg-inset p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <FileJson className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h3 className="font-semibold text-foreground">Import preview &amp; conflict report</h3>
                <p className="text-xs text-muted-foreground">{pendingFileName || "Selected backup"} · no data has been written yet</p>
              </div>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-xs ${
                preview.ok
                  ? "border-primary/35 bg-primary/10 text-primary"
                  : "border-status-danger/35 bg-status-danger/10 text-status-danger"
              }`}
              data-testid="backup-preview-validity"
            >
              {preview.ok ? "valid" : `${preview.errorCount} error${preview.errorCount === 1 ? "" : "s"}`}
            </span>
          </div>

          {preview.backup ? (
            <dl data-testid="backup-import-counts" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([
                ["Resumes", preview.counts.resumes],
                ["Evidence", preview.counts.evidence],
                ["Jobs", preview.counts.jobs],
                ["Notes", preview.counts.notes],
                ["Drafts", preview.counts.drafts],
                ["Citations", preview.counts.citations],
                ["Events", preview.counts.events],
                ["Preferences", preview.counts.writingPreferences],
              ] as const).map(([label, count]) => (
                <div key={label} className="rounded-md border border-hairline bg-canvas px-3 py-2">
                  <dt className="font-mono text-xs uppercase tracking-wider text-text-secondary">{label}</dt>
                  <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">{count}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="rounded-md border border-status-danger/35 bg-status-danger/10 p-3 text-sm text-status-danger">
              The file is malformed, so collection counts are unavailable.
            </p>
          )}

          <div data-testid="backup-conflict-report" className="rounded-md border border-hairline bg-canvas p-3">
            <p className="font-medium text-foreground">Conflicts</p>
            {hasMasterConflict ? (
              <div className="mt-2 space-y-1 text-sm text-text-secondary">
                <p>
                  The incoming master conflicts with the existing protected master R1.
                  Default action: <strong className="text-foreground">Create separate draft (default)</strong>.
                </p>
                <p className="font-mono text-xs">
                  R1 {preview.conflicts.masterResume?.existingHash.slice(0, 12)}… · incoming {preview.conflicts.masterResume?.incomingHash.slice(0, 12)}…
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">No protected master conflict detected.</p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Exact duplicates already present: {preview.conflicts.duplicateRecords}. Changed records with matching IDs: {preview.conflicts.conflictingRecords}.
            </p>
          </div>

          {!preview.ok && (
            <div data-testid="backup-validation-errors" className="rounded-md border border-status-danger/35 bg-status-danger/10 p-3">
              <div className="flex items-center gap-2 font-medium text-status-danger">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Validation stopped before any write
              </div>
              {errorCountLabels.length > 0 && (
                <p data-testid="backup-actionable-error-counts" className="mt-1 font-mono text-xs text-status-danger">
                  {errorCountLabels.join(" · ")}
                </p>
              )}
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-status-danger">
                {preview.errors.slice(0, 8).map((error) => (
                  <li key={`${error.code}:${error.path}:${error.message}`}>
                    <span className="font-mono">{error.path}</span> — {error.message}
                  </li>
                ))}
                {preview.errors.length > 8 && <li>…and {preview.errors.length - 8} more validation errors.</li>}
              </ul>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-hairline bg-canvas p-3">
            <input id="backup-replace" name="backup-replace"
              type="checkbox"
              data-testid="backup-replace-master-checkbox"
              checked={replaceMaster}
              onChange={(event) => setReplaceMaster(event.target.checked)}
              className="mt-1 h-4 w-4 rounded border-control accent-primary"
            />
            <span>
              <span className="block font-medium text-foreground">Replace protected master R1 (explicit confirmation)</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Leave unchecked to use the safer default: create a separate draft and keep R1 unchanged.
              </span>
            </span>
          </label>

          <div className="flex flex-col gap-2 border-t border-hairline pt-3 sm:flex-row sm:items-center">
            <button
              type="button"
              data-testid="confirm-backup-import-btn"
              onClick={() => void handleConfirm()}
              disabled={!preview.ok || isApplying}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
            >
              {isApplying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              {isApplying ? "Restoring…" : "Confirm restore"}
            </button>
            <button
              type="button"
              data-testid="cancel-backup-import-btn"
              onClick={handleCancel}
              disabled={isApplying}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-control bg-canvas px-4 py-2 font-medium text-foreground hover:bg-elevated focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cancel
            </button>
          </div>
        </div>
      )}

      <p
        role="status"
        aria-live="polite"
        data-testid="backup-import-status"
        className={`text-xs ${
          status?.tone === "error"
            ? "text-status-danger"
            : status?.tone === "success"
              ? "text-status-success-soft"
              : "text-text-secondary"
        }`}
      >
        {status?.message ?? ""}
      </p>
    </section>
  );
}
