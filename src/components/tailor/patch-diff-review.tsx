"use client";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  Check,
  X,
  Loader2,
  Info,
  Edit3,
  RotateCcw,
  RefreshCw,
  BookOpen,
  ChevronDown,
  GitCompare,
} from "lucide-react";
import {
  getPatchRecoveryAction,
  PatchErrorCategorySchema,
  type PatchProposal,
  type Gap,
  type RejectedPatch,
  type PatchErrorCategory,
} from "@/lib/ai/patch-schema";
import { checkGuardrail } from "@/lib/guardrail/check";
import { hasUnverifiedMarker } from "@/lib/matching/matcher";
import { assertCanApplyPatches, GuardrailBlockError, markDocumentAsPatched } from "@/lib/guardrail/policy";
import { applyPatchProposals } from "@/lib/ai/patch-application";
import { preflightPatchProposal, type PatchPreflightResult } from "./patch-preflight";
export { preflightPatchProposal, type PatchPreflightResult };
import type { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import { readApiResponse } from "@/lib/api-error";
import {
  buildEditorHref,
  buildLibraryHref,
  type EditorModeParam,
  type TailorWorkspaceTab,
} from "@/lib/tailor/application-context";
import { SuggestionPreview } from "./suggestion-preview";
import { useRovingTablist } from "@/lib/hooks/use-roving-tablist";

/**
 * Pure helper that merges accepted patches into Typst source and stamps the document
 * with the persistent patch provenance marker so it travels with the document across sessions.
 */
export function mergeAndMarkAcceptedPatches(
  baseTypstSource: string,
  acceptedPatches: Array<{ before?: string; after?: string }>
): string {
  let mergedContent = baseTypstSource;
  for (const patch of acceptedPatches) {
    if (patch.before && patch.after && mergedContent.includes(patch.before)) {
      mergedContent = mergedContent.replace(patch.before, patch.after);
    }
  }
  return markDocumentAsPatched(mergedContent);
}

export type PatchDecision = "pending" | "accepted" | "rejected";
export type ReviewSubTab = "suggestions" | "gaps" | "blocked";

export interface EvidenceMetadataEntry {
  id: string;
  title: string;
  organization?: string | null;
  dates?: string | null;
  status: string;
  verifiedSummary: string;
  bulletTexts?: Record<string, string>;
}

export interface StructuredPatchError {
  category: PatchErrorCategory;
  message: string;
  recoveryAction: string;
  affectedPatchIds?: string[];
  details?: Record<string, unknown>;
}

function normalizeErrorCategory(value: unknown, fallback: PatchErrorCategory): PatchErrorCategory {
  const parsed = PatchErrorCategorySchema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

function buildErrorFromPayload(
  payload: Record<string, unknown> | null | undefined,
  fallbackMessage: string,
  fallbackCategory: PatchErrorCategory = "save_failed"
): StructuredPatchError {
  const category = normalizeErrorCategory(payload?.errorCategory, fallbackCategory);
  const message =
    typeof payload?.error === "string" && payload.error.trim()
      ? payload.error
      : fallbackMessage;
  const recoveryAction =
    typeof payload?.recoveryAction === "string" && payload.recoveryAction.trim()
      ? payload.recoveryAction
      : getPatchRecoveryAction(category);
  const details =
    payload?.details && typeof payload.details === "object"
      ? (payload.details as Record<string, unknown>)
      : undefined;
  const affectedPatchIds = Array.isArray(details?.affectedPatchIds)
    ? details.affectedPatchIds.filter((id): id is string => typeof id === "string")
    : undefined;

  return {
    category,
    message,
    recoveryAction,
    ...(affectedPatchIds?.length ? { affectedPatchIds } : {}),
    ...(details ? { details } : {}),
  };
}

const ERROR_CATEGORY_LABELS: Record<PatchErrorCategory, string> = {
  evidence_changed: "Evidence changed",
  evidence_unavailable: "Evidence unavailable",
  stale_resume_or_job: "Stale resume or job",
  missing_patch_anchor: "Missing patch anchor",
  compile_failed: "Typst compile failed",
  save_failed: "Save failed",
};

export interface PatchDiffReviewHandle {
  focusPatch(id: string): void;
}

interface PatchDiffReviewProps {
  reviewRef?: React.Ref<PatchDiffReviewHandle>;
  verified: PatchProposal[];
  rejected: RejectedPatch[];
  gaps: Gap[];
  masterTypstSource: string;
  jobId: string;
  batch: {
    batchId: string;
    revisionToken: string;
    baseTypstSource: string;
    jobId: string;
    evidenceRevision?: string;
  } | null;
  localOnly?: boolean;
  localBaseTypstSource?: string | null;
  localStorageSourceKey?: string;
  masterFactsSnapshot: ResumeFacts | null;
  validationContext?: TailoringValidationContext | null;
  onValidationContextUpdate?: (ctx: TailoringValidationContext) => void;
  evidenceMetadata?: Record<string, EvidenceMetadataEntry>;
  decisions?: Record<string, PatchDecision>;
  onDecisionsChange?: React.Dispatch<React.SetStateAction<Record<string, PatchDecision>>>;
  acknowledgedSkills?: Set<string>;
  onAcknowledgedSkillsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  selectedPatch?: string | null;
  onSelectedPatchChange?: (id: string | null) => void;
  onApplySuccess?: (variantId: string, mergedContent: string) => void;
  onRegeneratePatches?: () => void;
  renderInlinePreview?: boolean;
  tailorTab?: TailorWorkspaceTab;
  masterResumeId?: string | null;
  editorMode?: EditorModeParam | null;
  preflightById?: Record<string, PatchPreflightResult>;
  onRequestAlternate?: (patch: PatchProposal) => Promise<void> | void;
  alternateLoadingIds?: Set<string>;
  alternateErrors?: Record<string, string>;
  alternateCostHint?: string;
}

const SEVERITY_STYLES: Record<string, { bg: string; border: string; text: string }> = {
  CRITICAL: { bg: "bg-status-danger/10", border: "border-status-danger/30", text: "text-status-danger" },
  MODERATE: { bg: "bg-status-warning/15", border: "border-status-warning/40", text: "text-status-warning" },
  MINOR: { bg: "bg-elevated/80", border: "border-hairline", text: "text-text-secondary" },
};

const OPERATION_STYLES: Record<string, { bg: string; text: string }> = {
  MODIFY_BULLET: { bg: "bg-status-warning/15", text: "text-status-warning" },
  ADD_SKILL: { bg: "bg-status-success/15", text: "text-status-success-soft" },
  REORDER_BULLETS: { bg: "bg-status-info/10", text: "text-status-info" },
  TWEAK_SUMMARY: { bg: "bg-signal/15", text: "text-status-success-soft" },
};

function renderRecoveryActions(
  category: PatchErrorCategory,
  options: {
    onRegenerate?: () => void;
    onRetry?: () => void;
    libraryHref?: string;
  }
) {
  const showReviewEvidence =
    category === "evidence_changed" || category === "evidence_unavailable";
  const showRegenerate =
    Boolean(options.onRegenerate) &&
    (category === "evidence_changed" ||
      category === "evidence_unavailable" ||
      category === "stale_resume_or_job" ||
      category === "missing_patch_anchor");
  const showRetry = Boolean(options.onRetry) && category === "save_failed";

  if (!showReviewEvidence && !showRegenerate && !showRetry) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {showReviewEvidence && (
        <Link
          href={options.libraryHref || "/library"}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-hairline bg-elevated px-2.5 py-1 text-xs font-medium text-foreground hover:bg-panel transition-colors motion-reduce:transition-none"
        >
          <BookOpen className="h-3.5 w-3.5 text-status-success" aria-hidden />
          Review evidence
        </Link>
      )}
      {showRegenerate && (
        <button
          type="button"
          onClick={options.onRegenerate}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-opacity motion-reduce:transition-none"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Generate updated suggestions
        </button>
      )}
      {showRetry && (
        <button
          type="button"
          onClick={options.onRetry}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-hairline bg-elevated px-2.5 py-1 text-xs font-medium text-foreground hover:bg-panel transition-colors motion-reduce:transition-none"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Retry apply
        </button>
      )}
    </div>
  );
}

/**
 * Patch Diff Review Component
 *
 * Review-first proposal triage with counted tabs (Suggestions, Gaps, Blocked),
 * Workstream 1A verified-registry preflight and structured error recovery,
 * responsive Before/After diff cards, human-readable evidence disclosures,
 * and a sticky bottom action bar.
 */
export function PatchDiffReview({
  reviewRef,
  verified,
  rejected,
  gaps,
  masterTypstSource,
  jobId,
  batch,
  localOnly = false,
  localBaseTypstSource,
  localStorageSourceKey = "resumeforge_typst_source",
  masterFactsSnapshot,
  validationContext,
  onValidationContextUpdate,
  evidenceMetadata,
  decisions: controlledDecisions,
  onDecisionsChange,
  acknowledgedSkills: controlledAcknowledgedSkills,
  onAcknowledgedSkillsChange,
  selectedPatch: controlledSelectedPatch,
  onSelectedPatchChange,
  onApplySuccess,
  onRegeneratePatches,
  renderInlinePreview = true,
  tailorTab = "3-pane",
  masterResumeId = null,
  editorMode = null,
  preflightById: preflightByIdProp,
  onRequestAlternate,
  alternateLoadingIds,
  alternateErrors,
  alternateCostHint,
}: PatchDiffReviewProps) {
  const [internalDecisions, setInternalDecisions] = useState<Record<string, PatchDecision>>(() => {
    const initial: Record<string, PatchDecision> = {};
    for (const patch of verified) {
      initial[patch.id] = "pending";
    }
    return initial;
  });
  const decisions = controlledDecisions ?? internalDecisions;
  const setDecisions = onDecisionsChange ?? setInternalDecisions;

  const [internalSelectedPatch, setInternalSelectedPatch] = useState<string | null>(null);
  const selectedPatch =
    controlledSelectedPatch !== undefined ? controlledSelectedPatch : internalSelectedPatch;
  const setSelectedPatch = onSelectedPatchChange ?? setInternalSelectedPatch;

  const [activeSubTab, setActiveSubTab] = useState<ReviewSubTab>("suggestions");
  const { tablistRef: reviewTablistRef, getTabProps: getReviewTabProps } = useRovingTablist(
    (["suggestions", "gaps", "blocked"] as const).indexOf(activeSubTab)
  );
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<StructuredPatchError | null>(null);
  const [applySuccess, setApplySuccess] = useState<string | null>(null);
  const [createdVariantId, setCreatedVariantId] = useState<string | null>(null);
  const [appliedPatchIds, setAppliedPatchIds] = useState<Set<string>>(new Set());
  const [internalAcknowledgedSkills, setInternalAcknowledgedSkills] = useState<Set<string>>(new Set());
  const acknowledgedSkills = controlledAcknowledgedSkills ?? internalAcknowledgedSkills;
  const setAcknowledgedSkills = onAcknowledgedSkillsChange ?? setInternalAcknowledgedSkills;

  const reviewContainerRef = useRef<HTMLDivElement>(null);
  const patchHeadingPrefix = useId();
  const [focusRequest, setFocusRequest] = useState<{ patchId: string } | null>(null);
  const [reviewWidth, setReviewWidth] = useState<number | null>(null);

  useEffect(() => {
    const el = reviewContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const updateWidth = () => {
      setReviewWidth(el.getBoundingClientRect().width);
    };
    updateWidth();
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setReviewWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const diffGridClass =
    reviewWidth === null
      ? "grid grid-cols-1 md:grid-cols-2 gap-3"
      : reviewWidth >= 720
        ? "grid grid-cols-2 gap-3"
        : "grid grid-cols-1 gap-3";

  const baseTypstSource = localOnly ? localBaseTypstSource : batch?.baseTypstSource;
  const validationInput = validationContext ?? masterFactsSnapshot;

  const preflightById = useMemo(() => {
    if (preflightByIdProp) return preflightByIdProp;
    const map: Record<string, PatchPreflightResult> = {};
    const ackArray = Array.from(acknowledgedSkills);
    for (const patch of verified) {
      map[patch.id] = preflightPatchProposal(patch, {
        validationContext,
        baseTypstSource,
        masterTypstSource,
        acknowledgedSkills: ackArray,
      });
    }
    return map;
  }, [preflightByIdProp, verified, validationContext, baseTypstSource, masterTypstSource, acknowledgedSkills]);

  const actionablePatches = useMemo(
    () => verified.filter((patch) => !preflightById[patch.id]?.blocked),
    [verified, preflightById]
  );

  const primaryActionablePatches = useMemo(
    () => actionablePatches.filter((patch) => !patch.alternateOf),
    [actionablePatches]
  );

  const alternatesByPrimaryId = useMemo(() => {
    const map = new Map<string, PatchProposal>();
    for (const patch of actionablePatches) {
      if (patch.alternateOf) {
        map.set(patch.alternateOf, patch);
      }
    }
    return map;
  }, [actionablePatches]);

  const preflightBlockedPatches = useMemo(
    () => verified.filter((patch) => preflightById[patch.id]?.blocked),
    [verified, preflightById]
  );

  const blockedCount = rejected.length + preflightBlockedPatches.length;

  const acceptedPatches = actionablePatches.filter((p) => decisions[p.id] === "accepted");
  const rejectedByUser = primaryActionablePatches.filter((p) => {
    const alt = alternatesByPrimaryId.get(p.id);
    if (alt) return decisions[p.id] === "rejected" && decisions[alt.id] === "rejected";
    return decisions[p.id] === "rejected";
  });
  const pendingPatches = primaryActionablePatches.filter((p) => {
    const alt = alternatesByPrimaryId.get(p.id);
    if (alt) {
      const pDec = decisions[p.id] || "pending";
      const aDec = decisions[alt.id] || "pending";
      return pDec === "pending" && aDec === "pending";
    }
    return (decisions[p.id] || "pending") === "pending";
  });

  const unverifiedSkillsForAccepted = useMemo(() => {
    if (!validationInput || acceptedPatches.length === 0) return [];
    const gResult = checkGuardrail(masterTypstSource, validationInput, {
      patches: acceptedPatches,
    });
    return Array.from(
      new Set(
        gResult.violations
          .filter((v) => v.kind === "skill" && typeof v.actual === "string")
          .map((v) => v.actual as string)
      )
    );
  }, [masterTypstSource, validationInput, acceptedPatches]);

  const toggleSkillAck = (skill: string) => {
    setAcknowledgedSkills((prev) => {
      const next = new Set(prev);
      if (next.has(skill)) next.delete(skill);
      else next.add(skill);
      return next;
    });
  };

  const handleDecision = (patchId: string, decision: PatchDecision) => {
    setDecisions((prev) => {
      const next: Record<string, PatchDecision> = { ...prev, [patchId]: decision };
      if (decision === "accepted") {
        const target = actionablePatches.find((p) => p.id === patchId);
        if (target?.alternateOf) {
          next[target.alternateOf] = "rejected";
        } else {
          const siblingAlt = alternatesByPrimaryId.get(patchId);
          if (siblingAlt) {
            next[siblingAlt.id] = "rejected";
          }
        }
      }
      return next;
    });
  };

  const handleRejectBoth = (primaryId: string, alternateId: string) => {
    setDecisions((prev) => ({
      ...prev,
      [primaryId]: "rejected",
      [alternateId]: "rejected",
    }));
  };

  const handleAcceptAll = () => {
    setDecisions((prev) => {
      const updated: Record<string, PatchDecision> = { ...prev };
      for (const patch of primaryActionablePatches) {
        const alt = alternatesByPrimaryId.get(patch.id);
        if (alt && updated[alt.id] === "accepted") {
          updated[patch.id] = "rejected";
        } else {
          updated[patch.id] = "accepted";
          if (alt) updated[alt.id] = "rejected";
        }
      }
      return updated;
    });
  };

  const handleRejectAll = () => {
    setDecisions((prev) => {
      const updated: Record<string, PatchDecision> = { ...prev };
      for (const patch of actionablePatches) {
        updated[patch.id] = "rejected";
      }
      return updated;
    });
  };

  const focusPatchCard = (patchId: string) => {
    setSelectedPatch(patchId);
    setActiveSubTab("suggestions");
    setFocusRequest({ patchId });
  };

  useImperativeHandle(reviewRef, () => ({ focusPatch: focusPatchCard }));

  useLayoutEffect(() => {
    if (!focusRequest) return;
    const target = reviewContainerRef.current?.querySelector<HTMLElement>(
      `[data-testid="patch-card-${CSS.escape(focusRequest.patchId)}"]`
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: "instant", block: "start" });
  }, [focusRequest]);

  const resolveCitationLabel = (refId: string) => {
    if (!evidenceMetadata) return null;
    if (Object.hasOwn(evidenceMetadata, refId)) {
      return {
        entry: evidenceMetadata[refId],
        bulletText: undefined as string | undefined,
      };
    }
    for (const entry of Object.values(evidenceMetadata)) {
      if (entry.bulletTexts && Object.hasOwn(entry.bulletTexts, refId)) {
        return {
          entry,
          bulletText: entry.bulletTexts[refId],
        };
      }
    }
    return null;
  };

  const handleApplyAccepted = async () => {
    if (acceptedPatches.length === 0) {
      setApplyError({
        category: "stale_resume_or_job",
        message: "No patches accepted. Accept at least one suggestion to apply.",
        recoveryAction: "Accept one or more suggestions in the list above, then apply.",
      });
      return;
    }

    setIsApplying(true);
    setApplyError(null);
    setApplySuccess(null);

    try {
      const currentBase = localOnly ? localBaseTypstSource : batch?.baseTypstSource;
      if (!currentBase) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "This proposal is missing its original resume source.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }
      if (!localOnly && (!batch || batch.jobId !== jobId)) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "This proposal has no saved server batch.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }
      if (masterTypstSource !== currentBase) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "The resume changed after these suggestions were generated.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }
      if (localOnly && workspaceStorage.getItem(localStorageSourceKey) !== currentBase) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "The browser draft changed after these suggestions were generated.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }
      if (localOnly && !masterFactsSnapshot) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "Save a master résumé in the Editor before applying patches.",
          recoveryAction: "Open the Editor to save your master résumé, then generate updated suggestions.",
        });
        return;
      }

      if (validationInput) {
        try {
          assertCanApplyPatches(masterTypstSource, validationInput, acceptedPatches, {
            acknowledgedSkills: Array.from(acknowledgedSkills),
          });
        } catch (err) {
          const category =
            err instanceof GuardrailBlockError && err.errorCategory
              ? err.errorCategory
              : "evidence_unavailable";
          const affectedIds = acceptedPatches
            .filter((p) => {
              const g = checkGuardrail(masterTypstSource, validationInput, {
                patches: [p],
                acknowledgedSkills: Array.from(acknowledgedSkills),
              });
              return g.violations.some((v) => v.severity === "HARD");
            })
            .map((p) => p.id);
          setApplyError({
            category,
            message: err instanceof Error ? err.message : "Guardrail verification blocked apply.",
            recoveryAction: getPatchRecoveryAction(category),
            ...(affectedIds.length ? { affectedPatchIds: affectedIds } : {}),
            ...(err instanceof GuardrailBlockError && err.result
              ? { details: { violations: err.result.violations } }
              : {}),
          });
          return;
        }
      }

      let reconstructed;
      try {
        reconstructed = applyPatchProposals(currentBase, acceptedPatches);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Patch target anchor is missing or ambiguous.";
        const affectedIds = acceptedPatches
          .filter((p) => {
            try {
              applyPatchProposals(currentBase, [p]);
              return false;
            } catch {
              return true;
            }
          })
          .map((p) => p.id);
        setApplyError({
          category: "missing_patch_anchor",
          message: msg,
          recoveryAction: getPatchRecoveryAction("missing_patch_anchor"),
          ...(affectedIds.length ? { affectedPatchIds: affectedIds } : {}),
        });
        return;
      }

      const acceptedIds = acceptedPatches.map((patch) => patch.id);
      if (
        new Set(acceptedIds).size !== acceptedIds.length ||
        reconstructed.appliedIds.length !== acceptedIds.length ||
        acceptedIds.some((id) => !reconstructed.appliedIds.includes(id))
      ) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "The proposal set changed before applying.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }

      if (localOnly && validationInput) {
        assertCanApplyPatches(reconstructed.typstSource, validationInput, acceptedPatches, {
          acknowledgedSkills: Array.from(acknowledgedSkills),
        });
      }

      const mergedContent = markDocumentAsPatched(reconstructed.typstSource);

      const { compileTypstToSvg } = await import("@/lib/typst/compiler");
      const compileResult = await compileTypstToSvg(mergedContent);

      if (!compileResult.success) {
        const errorMsg = "error" in compileResult ? compileResult.error.message : "Unknown compilation error";
        setApplyError({
          category: "compile_failed",
          message: `Typst compilation failed — cannot apply patches: ${errorMsg}`,
          recoveryAction: getPatchRecoveryAction("compile_failed"),
          details: { compileError: errorMsg, acceptedPatchIds: acceptedIds },
        });
        return;
      }

      if (localOnly) {
        const localVariantId = `demo-local-${Date.now()}`;
        workspaceStorage.setItem(localStorageSourceKey, mergedContent);
        workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
        setCreatedVariantId(localVariantId);
        setAppliedPatchIds(new Set(acceptedIds));
        setApplySuccess("Job-specific variant applied to your working draft in this browser.");
        onApplySuccess?.(localVariantId, mergedContent);
        return;
      }

      if (!batch) {
        setApplyError({
          category: "stale_resume_or_job",
          message: "This proposal has no saved server batch.",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        });
        return;
      }

      const expectedEvidenceRevision = batch.evidenceRevision ?? validationContext?.revision;
      const res = await fetch("/api/ai/apply-patches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: batch.batchId,
          revisionToken: batch.revisionToken,
          acceptedPatchIds: acceptedIds,
          acknowledgedSkills: Array.from(acknowledgedSkills),
          variantTitle: `AI Tailored Variant — ${new Date().toLocaleDateString()}`,
          ...(expectedEvidenceRevision ? { expectedEvidenceRevision } : {}),
        }),
      });

      const { ok, data: json } = await readApiResponse<{
        success?: boolean;
        error?: string;
        errorCategory?: string;
        recoveryAction?: string;
        details?: Record<string, unknown>;
        data?: {
          variantId: string;
          variantTitle: string;
          typstContent: string;
          validationContext?: TailoringValidationContext;
        };
      }>(res, "Failed to save tailored variant.");

      if (!ok || !json?.success || !json.data) {
        setApplyError(
          buildErrorFromPayload(
            json as unknown as Record<string, unknown>,
            "Failed to save tailored variant.",
            "save_failed"
          )
        );
        return;
      }

      if (json.data.validationContext) {
        onValidationContextUpdate?.(json.data.validationContext);
      }

      setCreatedVariantId(json.data.variantId);
      setAppliedPatchIds(new Set(acceptedIds));
      setApplySuccess(`Job-specific variant "${json.data.variantTitle}" created successfully.`);
      onApplySuccess?.(json.data.variantId, json.data.typstContent);
    } catch (err) {
      setApplyError({
        category: "save_failed",
        message: err instanceof Error ? err.message : String(err),
        recoveryAction: getPatchRecoveryAction("save_failed"),
      });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div ref={reviewContainerRef} className="space-y-4 pb-6 scroll-pb-20" data-testid="patch-diff-review">
      {/* Counted Review Tabs + Bulk Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-2">
        <div
          ref={reviewTablistRef}
          role="tablist"
          aria-label="Proposal review sections"
          className="flex flex-wrap items-center gap-3 sm:gap-5"
        >
          <button
            type="button"
            role="tab"
            {...getReviewTabProps(0)}
            aria-selected={activeSubTab === "suggestions"}
            onClick={() => setActiveSubTab("suggestions")}
            data-testid="review-tab-suggestions"
            className={`min-h-11 border-b-2 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${
              activeSubTab === "suggestions"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Suggestions ({primaryActionablePatches.length})
          </button>
          <button
            type="button"
            role="tab"
            {...getReviewTabProps(1)}
            aria-selected={activeSubTab === "gaps"}
            onClick={() => setActiveSubTab("gaps")}
            data-testid="review-tab-gaps"
            className={`min-h-11 border-b-2 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${
              activeSubTab === "gaps"
                ? "border-status-warning text-status-warning"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Gaps ({gaps.length})
          </button>
          <button
            type="button"
            role="tab"
            {...getReviewTabProps(2)}
            aria-selected={activeSubTab === "blocked"}
            onClick={() => setActiveSubTab("blocked")}
            data-testid="review-tab-blocked"
            className={`min-h-11 border-b-2 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${
              activeSubTab === "blocked"
                ? "border-status-danger text-status-danger"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Blocked ({blockedCount})
          </button>
        </div>

        {actionablePatches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAcceptAll}
              className="min-h-9 px-3 py-1.5 status-success-surface border hover:bg-status-success/20 text-xs font-medium rounded-md transition-colors motion-reduce:transition-none"
              data-testid="accept-all-btn"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={handleRejectAll}
              className="min-h-9 px-3 py-1.5 bg-status-danger/10 hover:bg-status-danger/20 border border-status-danger/30 text-status-danger text-xs font-medium rounded-md transition-colors motion-reduce:transition-none"
              data-testid="reject-all-btn"
            >
              Reject All
            </button>
          </div>
        )}
      </div>

      {renderInlinePreview && actionablePatches.length > 0 && (
        <SuggestionPreview
          base={localOnly ? localBaseTypstSource : batch?.baseTypstSource}
          current={masterTypstSource}
          validBatch={localOnly || Boolean(batch && batch.jobId === jobId)}
          localStorageSourceKey={localOnly ? localStorageSourceKey : undefined}
          patches={actionablePatches}
          decisions={decisions}
          selected={selectedPatch}
          onSelect={focusPatchCard}
        />
      )}

      {/* TAB 1: Suggestions (Primary Review List) */}
      {activeSubTab === "suggestions" && (
        <div className="space-y-4" data-testid="verified-patches-panel">
          {actionablePatches.length > 0 ? (
            <>
              {/* Compact Patch Navigator */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-inset px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground mr-1">Jump to:</span>
                  {primaryActionablePatches.map((patch, idx) => {
                    const alt = alternatesByPrimaryId.get(patch.id);
                    const dec =
                      alt && decisions[alt.id] === "accepted"
                        ? "accepted"
                        : decisions[patch.id] || "pending";
                    const isApplied = appliedPatchIds.has(patch.id) || (alt ? appliedPatchIds.has(alt.id) : false);
                    const hasCardError = Boolean(
                      applyError?.affectedPatchIds?.includes(patch.id) ||
                        (alt && applyError?.affectedPatchIds?.includes(alt.id))
                    );
                    return (
                      <button
                        key={patch.id}
                        type="button"
                        onClick={() => focusPatchCard(patch.id)}
                        aria-label={`Jump to suggestion ${idx + 1}`}
                        aria-current={selectedPatch === patch.id ? "true" : undefined}
                        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-2 text-xs font-mono font-semibold transition-colors motion-reduce:transition-none ${
                          hasCardError
                            ? "border-status-danger/30 bg-status-danger/10 text-status-danger"
                            : isApplied || dec === "accepted"
                              ? "border-status-success/50 bg-status-success/20 text-status-success-soft"
                              : dec === "rejected"
                                ? "border-status-danger/30 bg-status-danger/10 text-status-danger"
                                : selectedPatch === patch.id
                                  ? "border-status-warning/40 bg-status-warning/15 text-status-warning"
                                  : "border-hairline bg-panel text-text-secondary hover:text-foreground"
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>

              {primaryActionablePatches.map((patch, patchIndex) => {
                const alternate = alternatesByPrimaryId.get(patch.id);
                const decision = decisions[patch.id] || "pending";
                const alternateDecision = alternate ? decisions[alternate.id] || "pending" : "pending";
                const opStyle = OPERATION_STYLES[patch.operation] || {
                  bg: "bg-elevated",
                  text: "text-text-secondary",
                };
                const preflight = preflightById[patch.id];
                const headingId = `${patchHeadingPrefix}-${patchIndex}`;
                const isApplied =
                  appliedPatchIds.has(patch.id) ||
                  (alternate ? appliedPatchIds.has(alternate.id) : false);
                const isAffectedByError = Boolean(
                  applyError &&
                    (applyError.affectedPatchIds?.includes(patch.id) ||
                      (alternate && applyError.affectedPatchIds?.includes(alternate.id)) ||
                      (!applyError.affectedPatchIds?.length &&
                        (decision === "accepted" || alternateDecision === "accepted")))
                );
                const canRequestAlternate =
                  Boolean(onRequestAlternate) &&
                  !alternate &&
                  (patch.operation === "MODIFY_BULLET" || patch.operation === "TWEAK_SUMMARY");
                const isAlternateLoading = Boolean(alternateLoadingIds?.has(patch.id));
                const alternateError = alternateErrors?.[patch.id];

                const citationRefs =
                  patch.citations && patch.citations.length > 0
                    ? patch.citations.map((c, cIdx) => ({
                        key: `${c.evidenceId ?? ""}-${c.bulletId ?? ""}-${cIdx}`,
                        primaryId: c.bulletId || c.evidenceId || "",
                        evidenceId: c.evidenceId,
                        bulletId: c.bulletId,
                      }))
                    : patch.evidenceIds.map((eid, cIdx) => ({
                        key: `${eid}-${cIdx}`,
                        primaryId: eid,
                        evidenceId: eid,
                        bulletId: undefined as string | undefined,
                      }));

                const sources = patch.claimReview?.sources ?? citationRefs.flatMap((ref) => {
                  const resolved = resolveCitationLabel(ref.primaryId);
                  if (!resolved || resolved.entry.status !== "verified") return [];
                  if (ref.bulletId && (!resolved.bulletText || (ref.evidenceId && resolved.entry.id !== ref.evidenceId))) return [];
                  if ([resolved.entry.title, resolved.entry.organization, resolved.entry.verifiedSummary].some(hasUnverifiedMarker)) return [];
                  const text = resolved.bulletText ?? resolved.entry.verifiedSummary;
                  return text?.trim() && !hasUnverifiedMarker(text)
                    ? [{ id: ref.primaryId, text }]
                    : [];
                });
                const quoted = patch.claimReview?.kind === "quote" && sources.length > 0;
                const reviewId = `${headingId}-review`;

                return (
                  <article
                    key={patch.id}
                    data-testid={`patch-card-${patch.id}`}
                    tabIndex={-1}
                    aria-labelledby={headingId}
                    aria-describedby={`${headingId}-before ${headingId}-after ${reviewId}`}
                    className={`scroll-mt-20 border-l-2 px-4 py-3 sm:px-5 space-y-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring transition-colors duration-150 motion-reduce:transition-none ${
                      isAffectedByError
                        ? "bg-status-danger/10 border-status-danger/30"
                        : isApplied || decision === "accepted"
                          ? "bg-status-success/10 border-status-success/40"
                          : decision === "rejected"
                            ? "bg-status-danger/10 border-status-danger/30 opacity-75"
                            : selectedPatch === patch.id
                              ? "bg-primary/5 border-primary"
                              : "border-hairline"
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`text-xs uppercase font-bold px-2 py-0.5 rounded ${opStyle.bg} ${opStyle.text} border border-current/20`}
                        >
                          {patch.operation.replace(/_/g, " ")}
                        </span>
                        <button
                          id={headingId}
                          type="button"
                          onClick={() => setSelectedPatch(patch.id)}
                          aria-pressed={selectedPatch === patch.id}
                          className="text-sm text-foreground font-semibold hover:underline text-left break-words"
                        >
                          {patchIndex + 1}. {patch.targetSection}
                        </button>
                        {/* Status Distinction Badges */}
                        {isApplied ? (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full border status-success-surface">
                            Applied
                          </span>
                        ) : decision === "accepted" ? (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full border status-success-surface">
                            Accepted
                          </span>
                        ) : decision === "rejected" ? (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full border border-status-danger/30 bg-status-danger/10 text-status-danger">
                            Rejected
                          </span>
                        ) : null}
                        {preflight?.citationChecked && (
                          <span
                            data-testid={`citation-checked-${patch.id}`}
                            className="text-xs font-medium px-2 py-0.5 rounded-full border border-signal/35 bg-signal/10 text-status-success-soft"
                          >
                            Citation IDs checked
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDecision(patch.id, "accepted")}
                          data-testid={`accept-patch-${patch.id}`}
                          className={`min-h-9 px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors motion-reduce:transition-none ${
                            decision === "accepted"
                              ? "bg-status-success text-contrast-ink"
                              : "bg-elevated hover:bg-status-success/20 text-muted-foreground hover:text-status-success-soft border border-hairline"
                          }`}
                          title="Accept suggestion"
                          aria-label={`Accept suggestion ${patchIndex + 1}`}
                          aria-describedby={reviewId}
                          aria-pressed={decision === "accepted"}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(patch.id, "rejected")}
                          data-testid={`reject-patch-${patch.id}`}
                          className={`min-h-9 px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors motion-reduce:transition-none ${
                            decision === "rejected"
                              ? "bg-status-danger/10 border border-status-danger/30 text-status-danger"
                              : "bg-elevated hover:bg-status-danger/10 text-muted-foreground hover:text-status-danger border border-hairline"
                          }`}
                          title="Reject suggestion"
                          aria-label={`Reject suggestion ${patchIndex + 1}`}
                          aria-pressed={decision === "rejected"}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                          <span>Reject</span>
                        </button>
                        {decision !== "pending" && (
                          <button
                            type="button"
                            onClick={() => handleDecision(patch.id, "pending")}
                            data-testid={`undo-patch-${patch.id}`}
                            className="min-h-9 px-2 py-1.5 rounded-md text-xs font-medium bg-elevated hover:bg-panel text-text-secondary border border-hairline flex items-center gap-1 transition-colors motion-reduce:transition-none"
                            title="Undo decision"
                            aria-label={`Undo decision for suggestion ${patchIndex + 1}`}
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden />
                            <span className="hidden sm:inline">Undo</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Card Error Callout (for affected patches) */}
                    {isAffectedByError && applyError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-status-danger/30 bg-status-danger/10 p-3 text-xs text-status-danger space-y-1.5 transition-opacity duration-150 motion-reduce:transition-none"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-status-danger mt-0.5" aria-hidden />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-semibold text-status-danger">
                              {ERROR_CATEGORY_LABELS[applyError.category]}: {applyError.message}
                            </p>
                            <p className="text-sm text-text-secondary">{applyError.recoveryAction}</p>
                            {renderRecoveryActions(applyError.category, {
                              onRegenerate: onRegeneratePatches,
                              onRetry: handleApplyAccepted,
                              libraryHref: buildLibraryHref({
                                from: "tailor",
                                tab: tailorTab,
                                jobId,
                                variantId: createdVariantId,
                                resumeId: masterResumeId,
                                mode: editorMode,
                              }),
                            })}
                            <details className="pt-1">
                              <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                                Technical details
                              </summary>
                              <div className="mt-1 rounded bg-inset p-2 font-mono text-xs text-muted-foreground break-all space-y-0.5">
                                <div>category: {applyError.category}</div>
                                <div>patchId: {patch.id}</div>
                                {batch?.batchId && <div>batchId: {batch.batchId}</div>}
                                {validationContext?.revision && (
                                  <div>evidenceRevision: {validationContext.revision}</div>
                                )}
                              </div>
                            </details>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Keep the proposal next to its sources, stacking in narrow panes. */}
                    <div className={diffGridClass}>
                      <div id={`${headingId}-before`} className="min-w-0 col-span-full">
                        <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                          Before
                        </span>
                        <div className="mt-1.5 rounded-lg border border-status-danger/30 bg-status-danger/10 p-3 text-body-dense leading-relaxed font-sans text-text-secondary whitespace-pre-wrap break-words">
                          {patch.before || "(empty)"}
                        </div>
                      </div>
                      <div id={`${headingId}-after`} className="min-w-0">
                        <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                          After
                        </span>
                        <div className="mt-1.5 rounded-lg border border-hairline bg-panel p-3 text-body-dense leading-relaxed font-sans text-foreground whitespace-pre-wrap break-words">
                          {patch.after || "(empty)"}
                        </div>
                      </div>
                      <div id={reviewId} data-testid={`claim-review-${patch.id}`} className="min-w-0 space-y-1.5">
                        <span className={`font-mono text-xs font-semibold ${quoted ? "text-status-success-soft" : "text-status-warning"}`}>
                          {quoted ? "Quoted wording" : "Needs review"}
                        </span>
                        {sources.length ? (
                          <>
                            <p className="text-xs text-text-secondary">
                              {quoted ? "From verified evidence" : "Compare the proposed wording with the verified evidence before accepting."}
                            </p>
                            {sources.map((source, index) => {
                              const title = resolveCitationLabel(source.id)?.entry.title;
                              return (
                                <figure key={`${source.id}-${index}`} className="border-l-2 border-signal/50 bg-inset p-3 break-words">
                                  {title && <figcaption className="mb-1 text-xs font-semibold">{title}</figcaption>}
                                  <blockquote className="text-body-dense leading-relaxed text-text-secondary whitespace-pre-wrap">
                                    {source.text}
                                  </blockquote>
                                </figure>
                              );
                            })}
                          </>
                        ) : (
                          <p className="text-sm text-text-secondary">
                            No verified excerpt available. Check the cited source in the Evidence Bank before accepting.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Compare alternate trigger / side-by-side comparison */}
                    {canRequestAlternate && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-inset px-3 py-2 text-xs">
                        <span className="text-text-secondary">
                          {alternateCostHint || "1 extra AI request for this bullet only"}
                        </span>
                        <button
                          type="button"
                          data-testid={`request-alternate-${patch.id}`}
                          disabled={isAlternateLoading}
                          onClick={() => void onRequestAlternate?.(patch)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-control bg-panel px-2.5 py-1 font-medium text-foreground hover:bg-elevated disabled:opacity-50"
                        >
                          {isAlternateLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <GitCompare className="h-3.5 w-3.5 text-primary" aria-hidden />
                          )}
                          {isAlternateLoading ? "Generating alternate…" : "Compare alternate"}
                        </button>
                      </div>
                    )}

                    {alternateError && (
                      <p role="alert" data-testid={`alternate-error-${patch.id}`} className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                        {alternateError}
                      </p>
                    )}

                    {alternate && (() => {
                      const altCitationIds = alternate.citations?.length
                        ? alternate.citations.map((c) => c.bulletId || c.evidenceId || "").filter(Boolean)
                        : alternate.evidenceIds;
                      const altSources = alternate.claimReview?.sources ?? altCitationIds.flatMap((id) => {
                        const resolved = resolveCitationLabel(id);
                        if (!resolved || resolved.entry.status !== "verified") return [];
                        const text = resolved.bulletText ?? resolved.entry.verifiedSummary;
                        return text?.trim() ? [{ id, text }] : [];
                      });
                      const altQuoted = alternate.claimReview?.kind === "quote" && altSources.length > 0;
                      return (
                        <section
                          data-testid={`alternate-compare-${patch.id}`}
                          aria-label={`Compare rewrite options for suggestion ${patchIndex + 1}`}
                          className="space-y-3 rounded-lg border border-hairline bg-inset p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                              <GitCompare className="h-3.5 w-3.5 text-primary" aria-hidden />
                              <span>Compare rewrites (select at most one)</span>
                            </div>
                            <button
                              type="button"
                              data-testid={`reject-both-${patch.id}`}
                              onClick={() => handleRejectBoth(patch.id, alternate.id)}
                              className="min-h-8 rounded-md border border-status-danger/30 bg-status-danger/10 px-2.5 py-1 text-xs font-medium text-status-danger hover:bg-status-danger/20"
                            >
                              Reject both
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div
                              data-testid={`compare-option-original-${patch.id}`}
                              className={`space-y-2 rounded-lg border p-3 ${
                                decision === "accepted"
                                  ? "border-status-success/50 bg-status-success/10"
                                  : "border-hairline bg-panel"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-foreground">
                                  Option A · Original ({patch.after.length} chars)
                                </span>
                                <button
                                  type="button"
                                  data-testid={`select-original-${patch.id}`}
                                  onClick={() => handleDecision(patch.id, "accepted")}
                                  aria-pressed={decision === "accepted"}
                                  className={`min-h-8 rounded px-2.5 py-1 text-xs font-semibold ${
                                    decision === "accepted"
                                      ? "bg-status-success text-contrast-ink"
                                      : "border border-hairline bg-elevated text-foreground hover:bg-status-success/20"
                                  }`}
                                >
                                  {decision === "accepted" ? "Selected" : "Use Option A"}
                                </button>
                              </div>
                              <p className="text-body-dense whitespace-pre-wrap break-words text-foreground">
                                {patch.after}
                              </p>
                              <p className="font-mono text-xs text-text-secondary">
                                Sources: {patch.evidenceIds.join(", ") || "none"} · {quoted ? "Quoted wording" : "Needs review"}
                              </p>
                            </div>

                            <div
                              data-testid={`compare-option-alternate-${alternate.id}`}
                              className={`space-y-2 rounded-lg border p-3 ${
                                alternateDecision === "accepted"
                                  ? "border-status-success/50 bg-status-success/10"
                                  : "border-hairline bg-panel"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-foreground">
                                  Option B · Alternate ({alternate.after.length} chars)
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    data-testid={`accept-patch-${alternate.id}`}
                                    onClick={() => handleDecision(alternate.id, "accepted")}
                                    aria-pressed={alternateDecision === "accepted"}
                                    className={`min-h-8 rounded px-2.5 py-1 text-xs font-semibold ${
                                      alternateDecision === "accepted"
                                        ? "bg-status-success text-contrast-ink"
                                        : "border border-hairline bg-elevated text-foreground hover:bg-status-success/20"
                                    }`}
                                  >
                                    {alternateDecision === "accepted" ? "Selected" : "Use Option B"}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`reject-patch-${alternate.id}`}
                                    onClick={() => handleDecision(alternate.id, "rejected")}
                                    aria-pressed={alternateDecision === "rejected"}
                                    className={`min-h-8 rounded px-2 py-1 text-xs font-medium ${
                                      alternateDecision === "rejected"
                                        ? "border border-status-danger/30 bg-status-danger/10 text-status-danger"
                                        : "border border-hairline bg-elevated text-text-secondary hover:text-status-danger"
                                    }`}
                                  >
                                    Reject
                                  </button>
                                </div>
                              </div>
                              <p className="text-body-dense whitespace-pre-wrap break-words text-foreground">
                                {alternate.after}
                              </p>
                              <p className="text-xs text-text-secondary">{alternate.rationale}</p>
                              <p className="font-mono text-xs text-text-secondary">
                                Sources: {alternate.evidenceIds.join(", ") || "none"} · {altQuoted ? "Quoted wording" : "Needs review"}
                              </p>
                            </div>
                          </div>
                        </section>
                      );
                    })()}

                    {/* Rationale */}
                    <p className="text-sm text-text-secondary leading-relaxed flex items-start gap-2 break-words">
                      <ArrowRight className="h-4 w-4 shrink-0 mt-1 text-primary" aria-hidden />
                      <span>{patch.rationale}</span>
                    </p>

                    {/* Human-readable Evidence Citations with expandable source/status/IDs */}
                    <div className="space-y-2 border-t border-hairline/70 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground font-medium">
                          Cited Evidence Bank sources ({citationRefs.length})
                        </span>
                        {patch.after &&
                          !masterTypstSource.toLowerCase().includes(patch.after.trim().toLowerCase()) && (
                            <span
                              data-testid={`draft-omits-badge-${patch.id}`}
                              className="text-xs font-medium text-primary"
                            >
                              Adds new wording to draft
                            </span>
                          )}
                      </div>
                      <div className="space-y-2">
                        {citationRefs.map((ref) => {
                          const resolved = resolveCitationLabel(ref.primaryId);
                          const displayTitle = resolved
                            ? resolved.entry.organization
                              ? `${resolved.entry.title} @ ${resolved.entry.organization}`
                              : resolved.entry.title
                            : "Evidence source";
                          const librarySourceHref = buildLibraryHref({
                            from: "tailor",
                            tab: tailorTab,
                            jobId,
                            variantId: createdVariantId,
                            resumeId: masterResumeId,
                            mode: editorMode,
                          });

                          return (
                            <details
                              key={ref.key}
                              data-testid={`citation-details-${patch.id}`}
                              className="rounded-lg border border-hairline bg-inset/70 px-3 py-2 text-xs"
                            >
                              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                                <span className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-medium text-foreground break-words">
                                    {displayTitle}
                                  </span>
                                  {resolved ? (
                                    <span
                                      className={`text-xs font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                        resolved.entry.status === "verified"
                                          ? "status-success-surface"
                                          : "border-status-warning/40 bg-status-warning/15 text-status-warning"
                                      }`}
                                    >
                                      {resolved.entry.status}
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">Status unavailable</span>
                                  )}
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <span>Inspect source &amp; IDs</span>
                                  <ChevronDown className="h-3 w-3" aria-hidden />
                                </span>
                              </summary>
                              <div className="mt-2 space-y-1.5 border-t border-hairline pt-2 text-xs">
                                {resolved?.bulletText && (
                                  <p className="text-text-secondary leading-relaxed break-words">
                                    <span className="font-semibold text-foreground">Bullet: </span>
                                    {resolved.bulletText}
                                  </p>
                                )}
                                {resolved?.entry.verifiedSummary && (
                                  <p className="text-text-secondary leading-relaxed break-words">
                                    <span className="font-semibold text-foreground">Summary: </span>
                                    {resolved.entry.verifiedSummary}
                                  </p>
                                )}
                                {!resolved && (
                                  <p className="text-muted-foreground leading-relaxed">
                                    Open the Evidence Bank to inspect or update this item.
                                  </p>
                                )}
                                <div className="font-mono text-xs text-muted-foreground break-all space-y-0.5">
                                  {ref.evidenceId && <div>evidenceId: {ref.evidenceId}</div>}
                                  {ref.bulletId && <div>bulletId: {ref.bulletId}</div>}
                                </div>
                                <div className="pt-1">
                                  <Link
                                    href={librarySourceHref}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                  >
                                    <BookOpen className="h-3 w-3" aria-hidden />
                                    Inspect in Evidence Bank
                                  </Link>
                                </div>
                              </div>
                            </details>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </>
          ) : (
            <div className="py-10 text-center text-sm text-text-secondary space-y-2">
              <p>
                {blockedCount > 0
                  ? `No ready suggestions right now — inspect Blocked (${blockedCount}) to review citation or anchor issues.`
                  : "No actionable patch proposals in this batch."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Gaps */}
      {activeSubTab === "gaps" && (
        <div className="space-y-3" data-testid="gaps-panel">
          {gaps.length > 0 ? (
            <>
              <h3 className="text-sm font-semibold text-status-warning flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" aria-hidden />
                Unmet Job Requirements ({gaps.length})
              </h3>
              {gaps.map((gap, idx) => {
                const style = SEVERITY_STYLES[gap.severity] || SEVERITY_STYLES.MINOR;
                return (
                  <div
                    key={`gap-${idx}`}
                    data-testid="gap-item"
                    className={`${style.bg} ${style.border} border rounded-xl p-4 space-y-2`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs uppercase font-bold px-2 py-0.5 rounded ${style.bg} ${style.text} border ${style.border}`}
                      >
                        {gap.severity}
                      </span>
                      <span className={`text-sm font-medium break-words ${style.text}`}>
                        {gap.requirement}
                      </span>
                    </div>
                    <p className="text-sm text-text-secondary flex items-start gap-2 leading-relaxed break-words">
                      <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" aria-hidden />
                      <span>{gap.recommendation}</span>
                    </p>
                    <div>
                      <Link
                        href={buildLibraryHref({
                          from: "tailor",
                          tab: tailorTab,
                          jobId,
                          skill: gap.requirement,
                          variantId: createdVariantId,
                          resumeId: masterResumeId,
                          mode: editorMode,
                        })}
                        data-testid={`gap-open-library-${idx}`}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden />
                        Add or verify in Evidence Bank
                      </Link>
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="py-10 text-center text-sm text-text-secondary">
              No unmet requirement gaps reported for this batch.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Blocked (Rejected citations + Preflight-blocked proposals) */}
      {activeSubTab === "blocked" && (
        <div className="space-y-4" data-testid="rejected-patches-panel">
          {blockedCount > 0 ? (
            <>
              {preflightBlockedPatches.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-status-warning flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                    Needs Review — Preflight Blocked ({preflightBlockedPatches.length})
                  </h3>
                  {preflightBlockedPatches.map((patch) => {
                    const pf = preflightById[patch.id];
                    return (
                      <div
                        key={`pf-blocked-${patch.id}`}
                        className="rounded-xl border border-status-warning/40 bg-status-warning/15 p-4 space-y-2.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground break-words">
                            {patch.targetSection} ({patch.operation.replace(/_/g, " ")})
                          </span>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full border border-status-warning/40 bg-status-warning/15 text-status-warning">
                            Needs review
                          </span>
                        </div>
                        <p className="text-sm text-status-warning leading-relaxed break-words">
                          {pf.reason}
                        </p>
                        {pf.recoveryAction && (
                          <p className="text-sm text-text-secondary leading-relaxed">
                            {pf.recoveryAction}
                          </p>
                        )}
                        {pf.category &&
                          renderRecoveryActions(pf.category, {
                            onRegenerate: onRegeneratePatches,
                            libraryHref: buildLibraryHref({
                              from: "tailor",
                              tab: tailorTab,
                              jobId,
                              variantId: createdVariantId,
                              resumeId: masterResumeId,
                              mode: editorMode,
                            }),
                          })}
                        <details className="text-xs">
                          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                            Technical IDs
                          </summary>
                          <div className="mt-1 rounded bg-inset p-2 font-mono text-xs text-muted-foreground break-all">
                            patchId: {patch.id} · evidenceIds: {patch.evidenceIds.join(", ")}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              )}

              {rejected.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-status-danger flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4" aria-hidden />
                    Rejected patches ({rejected.length})
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Check each reason below for invalid citations or unsupported claims.
                    Review your Evidence Bank or generate updated suggestions.
                  </p>
                  {rejected.map((item, idx) => (
                    <div
                      key={`rejected-${idx}`}
                      data-testid="rejected-patch-item"
                      className="bg-status-danger/10 border border-status-danger/30 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <XCircle className="h-4 w-4 text-status-danger shrink-0" aria-hidden />
                        <span className="text-xs font-mono text-status-danger bg-status-danger/10 px-2 py-0.5 rounded">
                          {item.patch.operation}
                        </span>
                        <span className="text-xs text-status-danger break-words">
                          {item.patch.targetSection}
                        </span>
                      </div>
                      <div className="text-xs text-status-danger bg-status-danger/10 rounded p-2.5 leading-relaxed break-words">
                        {item.reason}
                      </div>
                      <div className={diffGridClass}>
                        <div className="min-w-0">
                          <span className="text-muted-foreground text-xs uppercase">Before</span>
                          <div className="text-text-secondary bg-inset rounded p-2.5 mt-1 text-sm font-sans break-words whitespace-pre-wrap">
                            {item.patch.before || "(empty)"}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <span className="text-muted-foreground text-xs uppercase">
                            After (Blocked)
                          </span>
                          <div className="text-status-danger bg-inset rounded p-2.5 mt-1 text-sm font-sans line-through break-words whitespace-pre-wrap">
                            {item.patch.after || "(empty)"}
                          </div>
                        </div>
                      </div>
                      {renderRecoveryActions("evidence_unavailable", {
                        onRegenerate: onRegeneratePatches,
                        libraryHref: buildLibraryHref({
                          from: "tailor",
                          tab: tailorTab,
                          jobId,
                          variantId: createdVariantId,
                          resumeId: masterResumeId,
                          mode: editorMode,
                        }),
                      })}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="py-10 text-center text-sm text-text-secondary">
              No blocked or rejected proposals in this batch.
            </div>
          )}
        </div>
      )}

      {/* Unverified Skills Acknowledgment + Error / Success Feedback */}
      {verified.length > 0 && (
        <div className="space-y-3">
          {unverifiedSkillsForAccepted.length > 0 && (
            <div
              role="alert"
              data-testid="unverified-skills-ack-box"
              className="p-3.5 bg-status-warning/15 border border-status-warning/40 rounded-xl space-y-2 text-xs text-status-warning"
            >
              <div className="flex items-center gap-2 font-semibold text-status-warning">
                <AlertTriangle className="h-4 w-4 shrink-0 text-status-warning" aria-hidden />
                <span>Acknowledge unverified skills before applying</span>
              </div>
              <p className="text-sm text-text-secondary leading-relaxed">
                Only add skills if you have real experience; log them in your Evidence Bank first, or
                check below to confirm each skill:
              </p>
              <div className="space-y-1.5 pt-1">
                {unverifiedSkillsForAccepted.map((skill) => (
                  <label
                    key={skill}
                    className="flex items-center gap-2 text-xs text-status-warning cursor-pointer"
                  >
                    <input
                      id={`patch-review-ack-skill-${skill.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                      name="acknowledgedSkill"
                      type="checkbox"
                      checked={acknowledgedSkills.has(skill)}
                      onChange={() => toggleSkillAck(skill)}
                      data-testid={`ack-skill-checkbox-${skill}`}
                      className="rounded border-status-warning/40 bg-inset text-status-warning focus:ring-ring"
                    />
                    <span>
                      I have real experience with <strong>{skill}</strong>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {applyError && (
            <div
              role="alert"
              className="p-4 bg-status-danger/10 border border-status-danger/30 rounded-xl flex items-start gap-3 text-xs text-status-danger transition-opacity duration-150 motion-reduce:transition-none"
              data-testid="apply-error"
            >
              <XCircle className="h-4 w-4 shrink-0 text-status-danger mt-0.5" aria-hidden />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold text-status-danger">
                  {ERROR_CATEGORY_LABELS[applyError.category]}: {applyError.message}
                </p>
                <p className="text-sm text-text-secondary leading-relaxed">{applyError.recoveryAction}</p>
                {renderRecoveryActions(applyError.category, {
                  onRegenerate: onRegeneratePatches,
                  onRetry: handleApplyAccepted,
                  libraryHref: buildLibraryHref({
                    from: "tailor",
                    tab: tailorTab,
                    jobId,
                    variantId: createdVariantId,
                    resumeId: masterResumeId,
                    mode: editorMode,
                  }),
                })}
                <details className="pt-1">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                    Technical IDs &amp; details
                  </summary>
                  <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-inset p-2 font-mono text-xs text-muted-foreground">
                    {JSON.stringify(
                      {
                        category: applyError.category,
                        batchId: batch?.batchId ?? null,
                        expectedEvidenceRevision:
                          batch?.evidenceRevision ?? validationContext?.revision ?? null,
                        ...(applyError.details ? { details: applyError.details } : {}),
                      },
                      null,
                      2
                    )}
                  </pre>
                </details>
              </div>
            </div>
          )}

          {applySuccess && (
            <div
              className="p-4 status-success-surface border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-md transition-opacity duration-150 motion-reduce:transition-none"
              data-testid="apply-success"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-status-success mt-0.5" aria-hidden />
                <div>
                  <span className="font-semibold block text-foreground text-sm">{applySuccess}</span>
                  <span className="text-xs text-text-secondary">
                    {localOnly
                      ? "Saved to your working draft in this browser. Open in Editor to refine or export."
                      : "Saved as a job-specific variant (master résumé unchanged). Open in Editor to refine or export."}
                  </span>
                </div>
              </div>

              {createdVariantId && (
                <Link
                  href={buildEditorHref({
                    variantId: localOnly ? null : createdVariantId,
                    resumeId: localOnly ? null : masterResumeId,
                    mode: editorMode,
                    from: "tailor",
                    tab: tailorTab,
                    jobId,
                  })}
                  data-testid="open-variant-in-editor-btn"
                  className="min-h-10 px-4 py-2 bg-status-success hover:bg-status-success/90 text-contrast-ink font-semibold rounded-lg flex items-center gap-1.5 shadow-md transition-colors motion-reduce:transition-none shrink-0 self-start sm:self-center"
                >
                  <Edit3 className="h-4 w-4" aria-hidden />
                  Open in Editor
                </Link>
              )}
            </div>
          )}

          {/* Sticky Bottom Action Bar */}
          <div
            data-testid="patch-sticky-action-bar"
            className="sticky bottom-2 z-20 rounded-xl border border-hairline glass-bar p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-2)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-text-secondary">
              <span className="font-semibold text-foreground">
                {acceptedPatches.length} accepted · {pendingPatches.length} pending
              </span>
              {rejectedByUser.length > 0 && (
                <span className="text-muted-foreground">· {rejectedByUser.length} rejected</span>
              )}
            </div>

            <button
              type="button"
              onClick={handleApplyAccepted}
              disabled={isApplying || acceptedPatches.length === 0}
              data-testid="apply-patches-btn"
              className="min-h-11 w-full sm:w-auto bg-primary hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground font-semibold text-sm px-5 py-2.5 rounded-lg flex items-center justify-center gap-2 shadow-lg shadow-primary/20 transition-opacity motion-reduce:transition-none"
            >
              {isApplying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Compiling &amp; Applying Patches...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  {localOnly
                    ? `Apply ${acceptedPatches.length} Accepted Patch${acceptedPatches.length !== 1 ? "es" : ""} to Working Draft`
                    : `Apply ${acceptedPatches.length} Accepted Patch${acceptedPatches.length !== 1 ? "es" : ""} & Save Variant`}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {verified.length === 0 && rejected.length === 0 && gaps.length === 0 && (
        <div className="text-center py-12 text-muted-foreground text-xs">
          No patch proposals generated yet.
        </div>
      )}
    </div>
  );
}
