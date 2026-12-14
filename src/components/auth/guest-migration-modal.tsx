"use client";

import { guestMigrationStorage, workspaceInvalidated } from "@/lib/workspace-storage";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CloudUpload, CheckCircle2, Loader2, FileText, AlertTriangle, RefreshCw, ShieldAlert, Briefcase, Database, NotebookPen, Mail, History } from "lucide-react";
import {
  GuestEvidenceOrderIndexSchema,
  GuestEvidenceStatusSchema,
  type GuestEvidenceItemPayload,
} from "@/lib/guest-evidence";
import {
  GUEST_EVIDENCE_MIGRATION_BATCH_SIZE,
} from "@/lib/guest-migration";
import {
  readGuestMigrationInventory,
  type GuestMigrationInventory,
} from "@/lib/guest-migration-inventory";
import { executeGuestMigrationBatches } from "@/lib/guest-migration-client";

export { executeGuestMigrationBatches } from "@/lib/guest-migration-client";
import { hasPendingGuestDraftInStorage } from "@/lib/auth/guest-migration-check";
export * from "@/lib/auth/guest-migration-check";

export type ConflictStrategy = "IMPORT_AS_DRAFT" | "REPLACE_MASTER" | "DISCARD";

export const GUEST_EVIDENCE_BATCH_SIZE = GUEST_EVIDENCE_MIGRATION_BATCH_SIZE;

export interface ParsedGuestEvidenceEntries {
  items: GuestEvidenceItemPayload[];
  rawEntries: unknown[];
}

export function parseGuestEvidenceEntries(
  rawEvidence: string | null | undefined
): ParsedGuestEvidenceEntries {
  if (!rawEvidence) return { items: [], rawEntries: [] };
  try {
    const parsed: unknown = JSON.parse(rawEvidence);
    if (!Array.isArray(parsed)) return { items: [], rawEntries: [] };
    const isRecord = (v: unknown): v is Record<string, unknown> =>
      typeof v === "object" && v !== null;
    const strings = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    const rawEntries = parsed.filter(
      (item): item is Record<string, unknown> & { title: string } =>
        isRecord(item) && typeof item.title === "string" && item.title.trim().length > 0
    );
    const items: GuestEvidenceItemPayload[] = rawEntries.map((item) => ({
      title: item.title.trim(),
      organization: typeof item.organization === "string" ? item.organization : undefined,
      dates: typeof item.dates === "string"
        ? item.dates
        : [item.startDate, item.endDate]
            .filter((date): date is string => typeof date === "string" && date.trim().length > 0)
            .join(" – ") || undefined,
      category:
        typeof item.type === "string"
          ? item.type.toUpperCase()
          : typeof item.category === "string"
            ? item.category.toUpperCase()
            : "PROJECT",
      verifiedSummary: typeof item.verifiedSummary === "string" ? item.verifiedSummary : undefined,
      status: GuestEvidenceStatusSchema.safeParse(item.status).data ?? "draft",
      tags: strings(item.tags),
      bullets: Array.isArray(item.bullets)
        ? item.bullets.flatMap((bullet): NonNullable<GuestEvidenceItemPayload["bullets"]> => {
            if (typeof bullet === "string") return bullet.trim() ? [bullet] : [];
            if (!isRecord(bullet) || typeof bullet.text !== "string" || !bullet.text.trim()) return [];
            return [{
              text: bullet.text,
              technologies: strings(bullet.technologies),
              roleAffinity: strings(bullet.roleAffinity),
              verified: bullet.verified === true,
              orderIndex: GuestEvidenceOrderIndexSchema.safeParse(bullet.orderIndex).data,
            }];
          })
        : [],
    }));
    return { items, rawEntries };
  } catch {
    return { items: [], rawEntries: [] };
  }
}

export function parseGuestEvidenceItems(
  rawEvidence: string | null | undefined
): GuestEvidenceItemPayload[] {
  return parseGuestEvidenceEntries(rawEvidence).items;
}

export function getGuestMigrationCopy(
  hasResumeDraft: boolean,
  hasGuestEvidence: boolean,
  counts?: { jobs: number; coverLetters: number; notes: number },
) {
  if (!counts) {
    if (!hasResumeDraft) {
      return {
        title: "Unsaved Guest Evidence Detected",
        description:
          "We found guest Evidence Bank items in this browser. Choose whether to import or discard them.",
        importLabel: "Import Guest Evidence (Recommended)",
        importDescription:
          "Adds your browser Evidence Bank items to your account without touching your Master Resume.",
        discardLabel: "Discard Local Evidence",
        discardDescription:
          "Clear local browser evidence items without importing to your account.",
        discardButtonLabel: "Discard Evidence",
      };
    }
    return {
      title: "Unsaved Guest Draft Detected",
      description:
        "We found a resume draft in this browser from your unauthenticated session. Choose how to synchronize it with your account.",
      importLabel: "Import as Draft Resume (Recommended)",
      importDescription:
        "Saves draft safely without overwriting your existing Master Resume.",
      discardLabel: hasGuestEvidence ? "Discard Local Draft & Evidence" : "Discard Local Draft",
      discardDescription: hasGuestEvidence
        ? "Clear this local draft and evidence items without importing to your account."
        : "Clear this local draft without importing to your account.",
      discardButtonLabel: hasGuestEvidence ? "Discard Draft & Evidence" : "Discard Draft",
    };
  }

  const workspaceLabel = counts.jobs > 0 && !hasResumeDraft && !hasGuestEvidence
    ? "Guest Jobs"
    : "Guest Workspace";
  return {
    title: `Unsaved ${workspaceLabel} Detected`,
    description:
      "We found guest workspace data in this browser. Review the inventory and conflicts before synchronizing it with your account.",
    importLabel: "Import Guest Workspace (Recommended)",
    importDescription:
      "Adds eligible jobs, notes, statuses, cover letters, evidence, and resumes to your account without touching your existing Master Resume by default.",
    discardLabel: "Discard Guest Workspace",
    discardDescription:
      "Clear local browser guest data without importing it to your account.",
    discardButtonLabel: "Discard Workspace",
  };
}

export interface GuestMigrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  draftSource?: string | null;
  hasCustomResumeDraft?: boolean;
  hasExistingMaster?: boolean;
  accountUserId?: string;
  onSuccess?: () => void;
}

function readInventorySafely(): GuestMigrationInventory {
  if (typeof window === "undefined") {
    return {
      resumes: [],
      evidenceItems: [],
      jobs: [],
      counts: { resumes: 0, evidence: 0, jobs: 0, notes: 0, statuses: 0, coverLetters: 0, events: 0 },
      referenceIssues: [],
      conflicts: {
        hasLocalMasterResume: false,
        duplicateEvidenceTitleCount: 0,
        duplicateRequisitionCount: 0,
        unresolvedReferenceCount: 0,
        reviewItemCount: 0,
      },
      hasInventory: false,
    };
  }
  return readGuestMigrationInventory(guestMigrationStorage);
}

function inventoryRow(label: string, value: number, testId: string, icon: React.ReactNode) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-inset px-2.5 py-1.5" data-testid={testId}>
      <span className="flex items-center gap-2 text-text-secondary">
        {icon}
        {label}
      </span>
      <span className="font-mono-data font-semibold text-foreground">{value}</span>
    </div>
  );
}

export function GuestMigrationModal({
  isOpen,
  onClose,
  draftSource,
  hasCustomResumeDraft,
  hasExistingMaster = false,
  accountUserId,
  onSuccess,
}: GuestMigrationModalProps) {
  const [strategy, setStrategy] = useState<ConflictStrategy>("IMPORT_AS_DRAFT");
  const [confirmReplaceMaster, setConfirmReplaceMaster] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [hasMigratedResume, setHasMigratedResume] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inventory, setInventory] = useState<GuestMigrationInventory>(() => readInventorySafely());

  const [migrationId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      let storedId = guestMigrationStorage.getItem("resumeforge_migration_id");
      if (!storedId) {
        storedId =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
        guestMigrationStorage.setItem("resumeforge_migration_id", storedId);
      }
      return storedId;
    }
    return "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
  });

  const [guestEvidenceState, setGuestEvidenceState] = useState<ParsedGuestEvidenceEntries>(() => {
    if (typeof window === "undefined") return { items: [], rawEntries: [] };
    return parseGuestEvidenceEntries(guestMigrationStorage.getItem("resumeforge_guest_evidence"));
  });
  const guestEvidenceItems = guestEvidenceState.items;

  if (!isOpen) return null;

  const hasResumeDraft =
    !hasMigratedResume &&
    (hasCustomResumeDraft ?? Boolean(draftSource && draftSource.trim().length > 0));
  const copy = getGuestMigrationCopy(hasResumeDraft, inventory.counts.evidence > 0, inventory.counts);
  const hasInventoryData = inventory.counts.resumes + inventory.counts.evidence + inventory.counts.jobs > 0;
  const unresolvedReferenceCount = inventory.referenceIssues.length;
  const masterConflict = inventory.conflicts.hasLocalMasterResume && hasExistingMaster;

  const clearDiscardedWorkspace = () => {
    guestMigrationStorage.removeItem("resumeforge_typst_source");
    guestMigrationStorage.removeItem("resumeforge_has_guest_draft");
    guestMigrationStorage.removeItem("resumeforge_guest_evidence");
    guestMigrationStorage.removeItem("resumeforge_guest_jobs");
    guestMigrationStorage.removeItem("resumeforge_application_events");
    guestMigrationStorage.removeItem("resumeforge_workspace_backup_state");
  };

  const handleMigrate = async () => {
    if (hasResumeDraft && strategy === "REPLACE_MASTER" && !confirmReplaceMaster) {
      setError("Explicit confirmation is required to replace your active Master Resume.");
      return;
    }
    if (!accountUserId) {
      setError("Unable to verify the active account. Refresh the page before migrating guest data.");
      return;
    }

    const lockKey = "resumeforge_migration_lock";
    let lockToken: string | null = null;

    try {
      setIsMigrating(true);
      setError(null);

      if (typeof window !== "undefined") {
        const now = Date.now();
        const existingLock = guestMigrationStorage.getItem(lockKey);
        const existingLockTime = Number.parseInt(existingLock?.split(":").pop() ?? "", 10);
        if (existingLock && Number.isFinite(existingLockTime) && now - existingLockTime < 15000) {
          setError("A migration is already in progress in another tab. Please wait a moment.");
          setIsMigrating(false);
          return;
        }
        lockToken = `${migrationId}:${now}`;
        guestMigrationStorage.setItem(lockKey, lockToken);
      }

      const result = await executeGuestMigrationBatches({
        storage: typeof window !== "undefined" ? guestMigrationStorage : null,
        fetchFn: fetch,
        draftSource,
        hasCustomResumeDraft: hasResumeDraft,
        evidenceItems: guestEvidenceItems,
        rawEvidenceEntries: guestEvidenceState.rawEntries,
        inventory,
        strategy: !hasResumeDraft && strategy === "REPLACE_MASTER" ? "IMPORT_AS_DRAFT" : strategy,
        confirmReplaceMaster,
        migrationId,
        accountUserId,
        shouldAbort: () => workspaceInvalidated(),
        onResumeMigrated: () => setHasMigratedResume(true),
        onRemainingEvidenceChange: (remaining, remainingRaw) =>
          setGuestEvidenceState({ items: remaining, rawEntries: remainingRaw }),
      });

      if (result.ok) {
        if (typeof window !== "undefined") {
          if (strategy === "DISCARD") clearDiscardedWorkspace();
          guestMigrationStorage.removeItem("resumeforge_migration_id");
          guestMigrationStorage.removeItem("resumeforge_migration_dismissed");
          guestMigrationStorage.removeItem(lockKey);
          if (!hasPendingGuestDraftInStorage(guestMigrationStorage)) {
            guestMigrationStorage.setItem("resumeforge_draft_migrated", "true");
          }
          window.dispatchEvent(
            new CustomEvent("resumeforge:guest-draft-migrated", { detail: { strategy } })
          );
        }
        onSuccess?.();
        onClose();
      } else {
        setInventory(readInventorySafely());
        setError(result.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during guest workspace import.");
    } finally {
      if (typeof window !== "undefined" && lockToken && guestMigrationStorage.getItem(lockKey) === lockToken) {
        guestMigrationStorage.removeItem(lockKey);
      }
      setIsMigrating(false);
    }
  };

  const handleDismiss = () => {
    if (typeof window !== "undefined") {
      guestMigrationStorage.setItem("resumeforge_migration_dismissed", "true");
    }
    onClose();
  };

  const isConfirmDisabled =
    isMigrating ||
    (strategy !== "DISCARD" && !hasInventoryData) ||
    (hasResumeDraft && strategy === "REPLACE_MASTER" && !confirmReplaceMaster);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleDismiss()}>
      <DialogContent
        data-testid="guest-migration-modal"
        className="max-w-2xl bg-elevated border-hairline text-foreground shadow-2xl"
      >
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary">
            <CloudUpload className="size-5 text-primary" />
            <DialogTitle className="text-base font-bold text-foreground">
              {copy.title}
            </DialogTitle>
          </div>
          <DialogDescription className="text-sm text-text-secondary">
            {copy.description}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] space-y-3.5 overflow-y-auto py-2 pr-1 text-xs">
          <div className="space-y-2" data-testid="guest-migration-inventory">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-primary">Guest workspace inventory</span>
              {unresolvedReferenceCount > 0 ? (
                <span className="rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 font-mono-data text-xs text-status-warning" data-testid="guest-migration-review-badge">
                  {unresolvedReferenceCount} reference{unresolvedReferenceCount === 1 ? "" : "s"} need review
                </span>
              ) : (
                <span className="rounded-full border border-status-success/30 bg-status-success/10 px-2 py-0.5 font-mono-data text-xs text-status-success">
                  Ready to review
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {inventoryRow("Resumes", inventory.counts.resumes, "inventory-resumes", <FileText className="size-3.5 text-signal" />)}
              {inventoryRow("Evidence", inventory.counts.evidence, "inventory-evidence", <Database className="size-3.5 text-signal" />)}
              {inventoryRow("Jobs", inventory.counts.jobs, "inventory-jobs", <Briefcase className="size-3.5 text-signal" />)}
              {inventoryRow("Notes", inventory.counts.notes, "inventory-notes", <NotebookPen className="size-3.5 text-signal" />)}
              {inventoryRow("Job statuses", inventory.counts.statuses, "inventory-statuses", <CheckCircle2 className="size-3.5 text-signal" />)}
              {inventoryRow("Cover letters", inventory.counts.coverLetters, "inventory-cover-letters", <Mail className="size-3.5 text-signal" />)}
              {inventoryRow("Status events", inventory.counts.events, "inventory-events", <History className="size-3.5 text-signal" />)}
            </div>
          </div>

          <div className="space-y-1.5 rounded-md border border-hairline bg-inset p-2.5" data-testid="guest-migration-conflict-preview">
            <span className="font-semibold text-primary">Conflict preview</span>
            <ul className="space-y-1 text-text-secondary">
              <li data-testid="master-conflict-preview">
                {masterConflict
                  ? "Master conflict: your account already has a master resume. The guest master will import as a separate draft unless you explicitly confirm replacement."
                  : inventory.conflicts.hasLocalMasterResume
                    ? "No account master conflict detected. The guest master can become your baseline if none exists."
                    : "No guest master resume is included in this migration."}
              </li>
              <li data-testid="evidence-conflict-preview">
                {inventory.conflicts.duplicateEvidenceTitleCount > 0
                  ? `${inventory.conflicts.duplicateEvidenceTitleCount} duplicate local evidence title${inventory.conflicts.duplicateEvidenceTitleCount === 1 ? "" : "s"} detected; records are preserved separately and should be reviewed after import.`
                  : "No duplicate local evidence titles detected."}
              </li>
              <li>
                {inventory.conflicts.duplicateRequisitionCount > 0
                  ? `${inventory.conflicts.duplicateRequisitionCount} duplicate local requisition entr${inventory.conflicts.duplicateRequisitionCount === 1 ? "y" : "ies"} will be deduplicated; distinct requisitions with the same title remain separate.`
                  : "No duplicate local requisitions detected."}
              </li>
              <li>
                {unresolvedReferenceCount > 0
                  ? `${unresolvedReferenceCount} missing evidence or bullet reference${unresolvedReferenceCount === 1 ? "" : "s"} will be preserved as review-required citation markers instead of being silently dropped.`
                  : "Evidence and cover-letter citations resolve to the migrated guest inventory."}
              </li>
              {inventory.conflicts.reviewItemCount > 0 ? (
                <li className="text-status-warning">
                  {inventory.conflicts.reviewItemCount} malformed local record{inventory.conflicts.reviewItemCount === 1 ? "" : "s"} remain in browser storage for manual review.
                </li>
              ) : null}
            </ul>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-text-secondary font-semibold">
              <div className="flex items-center gap-2">
                <FileText className="size-3.5 text-signal" />
                <span>
                  {hasResumeDraft && draftSource
                    ? `Draft Preview (${draftSource.split("\n").length} lines)`
                    : inventory.counts.jobs > 0 && inventory.counts.evidence === 0
                      ? "Guest Jobs Ready"
                      : "Guest Workspace Items Ready"}
                </span>
              </div>
              {inventory.counts.evidence > 0 && (
                <span
                  data-testid="guest-evidence-migration-badge"
                  className="rounded-full bg-status-success/15 border border-status-success/30 px-2 py-0.5 font-mono text-xs text-status-success"
                >
                  +{inventory.counts.evidence} Evidence Item{inventory.counts.evidence === 1 ? "" : "s"}
                </span>
              )}
            </div>
            {hasResumeDraft && draftSource ? (
              <div className="max-h-28 overflow-y-auto rounded-md border border-hairline bg-inset p-2.5 font-mono text-xs text-text-secondary whitespace-pre-wrap leading-relaxed">
                {draftSource.slice(0, 400)}
                {draftSource.length > 400 ? "\n..." : ""}
              </div>
            ) : (
              <div className="rounded-md border border-hairline bg-inset p-2.5 text-xs text-text-secondary">
                No custom resume draft was modified. Eligible jobs, notes, statuses, cover letters, and evidence will be imported—your Master Resume will not be created or overwritten.
              </div>
            )}
          </div>

          <div className="space-y-1.5" data-testid="conflict-strategy-selector">
            <span className="text-xs font-semibold text-primary">Select Sync Action:</span>
            <div className="space-y-1.5">
              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                  strategy === "IMPORT_AS_DRAFT"
                    ? "border-primary/80 bg-primary/10"
                    : "border-hairline bg-inset hover:border-control"
                }`}
              >
                <input id="import-draft"
                  type="radio"
                  name="conflictStrategy"
                  value="IMPORT_AS_DRAFT"
                  checked={strategy === "IMPORT_AS_DRAFT"}
                  onChange={() => setStrategy("IMPORT_AS_DRAFT")}
                  data-testid="strategy-import-draft"
                  className="mt-0.5 text-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div>
                  <span className="font-semibold text-foreground block text-xs">
                    {copy.importLabel}
                  </span>
                  <span className="text-xs text-text-muted leading-tight block mt-0.5">
                    {copy.importDescription}
                  </span>
                </div>
              </label>

              {hasResumeDraft && (
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                    strategy === "REPLACE_MASTER"
                      ? "border-primary/80 bg-primary/10"
                      : "border-hairline bg-inset hover:border-control"
                  }`}
                >
                  <input id="replace-master"
                    type="radio"
                    name="conflictStrategy"
                    value="REPLACE_MASTER"
                    checked={strategy === "REPLACE_MASTER"}
                    onChange={() => setStrategy("REPLACE_MASTER")}
                    data-testid="strategy-replace-master"
                    className="mt-0.5 text-primary focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div>
                    <span className="font-semibold text-foreground block text-xs">
                      Replace Account Master Resume
                    </span>
                    <span className="text-xs text-text-muted leading-tight block mt-0.5">
                      Replaces your primary Master baseline with this guest draft.
                    </span>
                  </div>
                </label>
              )}

              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                  strategy === "DISCARD"
                    ? "border-primary/80 bg-primary/10"
                    : "border-hairline bg-inset hover:border-control"
                }`}
              >
                <input id="discard-guest"
                  type="radio"
                  name="conflictStrategy"
                  value="DISCARD"
                  checked={strategy === "DISCARD"}
                  onChange={() => setStrategy("DISCARD")}
                  data-testid="strategy-discard"
                  className="mt-0.5 text-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div>
                  <span className="font-semibold text-foreground block text-xs">
                    {copy.discardLabel}
                  </span>
                  <span className="text-xs text-text-muted leading-tight block mt-0.5">
                    {copy.discardDescription}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {hasResumeDraft && strategy === "REPLACE_MASTER" && (
            <div
              data-testid="replace-master-confirmation-box"
              className="p-2.5 rounded-md bg-primary/10 border border-primary/50 space-y-2 text-xs"
            >
              <div className="flex items-center gap-1.5 text-primary font-semibold text-xs">
                <ShieldAlert className="size-4 text-primary shrink-0" />
                <span>Critical: Master Overwrite Verification</span>
              </div>
              <p className="text-text-secondary text-sm leading-relaxed">
                This action creates an automated snapshot of your previous master and updates your primary baseline to this draft.
              </p>
              <label className="flex items-start gap-2 pt-0.5 cursor-pointer select-none">
                <input id="confirm-master" name="confirm-master"
                  type="checkbox"
                  checked={confirmReplaceMaster}
                  onChange={(e) => setConfirmReplaceMaster(e.target.checked)}
                  data-testid="confirm-replace-master-checkbox"
                  className="mt-0.5 rounded border-primary text-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="text-xs text-foreground font-medium leading-snug">
                  I understand this will archive my existing Master Resume and freeze this guest draft as the new canonical baseline.
                </span>
              </label>
            </div>
          )}

          {error && (
            <div
              data-testid="migration-error-alert"
              className="p-2.5 rounded-md bg-status-danger/15 border border-status-danger/50 text-xs text-status-danger flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="size-4 text-status-danger shrink-0" />
                <span className="truncate">{error}</span>
              </div>
              <button
                type="button"
                onClick={handleMigrate}
                data-testid="retry-migrate-draft-btn"
                className="px-2 py-0.5 rounded bg-status-danger/20 hover:bg-status-danger/30 text-foreground text-xs font-semibold shrink-0 flex items-center gap-1"
              >
                <RefreshCw className="size-3" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <div className="mr-auto hidden items-center gap-1.5 text-xs text-text-muted sm:flex">
            <CheckCircle2 className="size-3.5 text-status-success" />
            Existing master stays untouched unless replacement is confirmed.
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={handleDismiss}
            data-testid="dismiss-migration-btn"
            className="text-text-muted hover:text-foreground text-xs"
          >
            Not Now
          </Button>
          <Button
            type="button"
            onClick={handleMigrate}
            disabled={isConfirmDisabled}
            data-testid="confirm-migrate-draft-btn"
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs gap-1.5 shadow-lg shadow-primary/20 disabled:opacity-50"
          >
            {isMigrating ? <Loader2 className="size-3.5 animate-spin" /> : <CloudUpload className="size-3.5" />}
            {strategy === "DISCARD" ? copy.discardButtonLabel : "Confirm Sync"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
