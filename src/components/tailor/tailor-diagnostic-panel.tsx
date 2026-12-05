"use client";

import React, { useState } from "react";
import { ResumeDiagnosticReport, ResumeDiagnosticItem } from "@/lib/schema/resumeFeedback";
import { applyDeterministicPatch } from "@/lib/diagnostics/deterministicPatcher";
import { validateMetricGrounding } from "@/lib/diagnostics/deterministicPatcher";
import { hasSkillWordBoundary } from "@/lib/diagnostics/auditResume";
import { applyPatchProposals } from "@/lib/ai/patch-application";
import { markDocumentAsPatched } from "@/lib/guardrail/policy";
import type { TailoringValidationContext } from "@/lib/facts/types";
import type { PatchErrorCategory } from "@/lib/ai/patch-schema";
import { BadgeCheck, TriangleAlert, Save } from "lucide-react";

interface RankedMatchLite {
  id: string;
  verifiedSummary: string;
  tags: string[];
  matchedBullets?: Array<{ id: string; text: string }>;
}

export interface DiagnosticVariantContext {
  masterResumeId: string | null;
  jobId: string | null;
}

interface TailorDiagnosticPanelProps {
  report?: ResumeDiagnosticReport;
  /** Current variant/master Typst source to patch — no fake AST fallback. */
  typstAst: string;
  /** Evidence bank items available for grounding deterministic fixes. */
  evidence?: RankedMatchLite[];
  /** Called with the patched Typst source so the parent can update working copy state. */
  onPatchApplied?: (patchedTypstAst: string) => void;
  /** Context required to persist a patched working copy as a ResumeVariant. */
  variantContext?: DiagnosticVariantContext;
  /** Versioned tailoring validation context from 1A. */
  validationContext?: TailoringValidationContext | null;
  /** Notify parent when diagnostic-patches or apply-patches returns an updated validationContext. */
  onValidationContextUpdate?: (ctx: TailoringValidationContext) => void;
}

/** Pure gating helper — exported for unit testing. */
export function canPersistDiagnosticVariant(
  context: DiagnosticVariantContext | undefined,
  patchedTypstAst: string | null
): { allowed: boolean; reason?: string } {
  if (!patchedTypstAst) return { allowed: false, reason: "Apply a fix first." };
  if (!context?.masterResumeId) return { allowed: false, reason: "Save a Master Resume first." };
  if (!context?.jobId) return { allowed: false, reason: "Save the job posting first." };
  return { allowed: true };
}

/** Pure title builder — exported for unit testing. */
export function buildDiagnosticVariantTitle(now: Date = new Date()): string {
  return `Deterministic Fix Variant — ${now.toLocaleDateString()}`;
}

/**
 * Extracts the canonical skill/requirement name from a diagnostic message,
 * stripping both the diagnostic prefix and the Evidence Bank advisory suffix.
 */
export function extractDiagnosticSkill(message: string): string {
  return message
    .replace(/^Missing required skill:\s*/i, "")
    .replace(/^Consider adding preferred tooling:\s*/i, "")
    .replace(/\.\s*Only add if you have real experience.*$/i, "")
    .replace(/\s*\(only add if you have real experience.*\)\.?$/i, "")
    .trim();
}

export type DiagnosticFixActionResult =
  | { applied: true; patchedTypstAst: string; evidenceId: string; targetBulletId: string }
  | { applied: false; error: string };

/**
 * Pure deterministic fix resolver — exported for unit testing.
 * Refuses to insert any unverified skill or fabricate content when no matching
 * Evidence Bank item or specific bullet anchor exists.
 */
export function resolveDiagnosticFixAction(
  item: ResumeDiagnosticItem,
  typstAst: string,
  evidence: RankedMatchLite[]
): DiagnosticFixActionResult {
  if (typstAst.trim().length === 0) {
    return {
      applied: false,
      error: "No resume content loaded — cannot apply a deterministic fix.",
    };
  }

  const diagnosticSkill = extractDiagnosticSkill(item.message);
  const evidenceMatch = evidence.find((e) => {
    const haystack = [e.verifiedSummary, ...(e.tags || [])].join(" ");
    return diagnosticSkill.length > 0 && hasSkillWordBoundary(haystack, diagnosticSkill);
  });

  if (!evidenceMatch) {
    return {
      applied: false,
      error: `No verified evidence found for "${item.message}". Add matching evidence in the Library first — this tool never invents experience.`,
    };
  }

  const targetBulletId =
    item.targetLineOrBulletId && item.targetLineOrBulletId !== "global"
      ? item.targetLineOrBulletId
      : null;
  if (!targetBulletId) {
    return {
      applied: false,
      error: "This diagnostic is document-level (no bullet anchor). Edit the resume directly in the editor.",
    };
  }

  const grounding = validateMetricGrounding(
    evidenceMatch.verifiedSummary,
    evidenceMatch.verifiedSummary
  );
  if (!grounding.valid) {
    return {
      applied: false,
      error: `Evidence metric not grounded: ${grounding.reason}`,
    };
  }

  const result = applyDeterministicPatch(typstAst, evidenceMatch.id, targetBulletId, [
    {
      id: evidenceMatch.id,
      content: evidenceMatch.verifiedSummary,
      extractedTechnologies: e_tags(evidenceMatch),
    },
  ]);

  if (!result.applied) {
    return {
      applied: false,
      error: result.error || "Patch could not be applied — anchor not found.",
    };
  }

  return {
    applied: true,
    patchedTypstAst: result.patchedTypstAst,
    evidenceId: evidenceMatch.id,
    targetBulletId,
  };
}

/**
 * Renders the deterministic resume diagnostics and applies real, evidence-grounded
 * patches against the caller's Typst source. Never fabricates evidence content:
 * a fix only applies when the diagnostic maps to a real Evidence Bank item.
 */
export const TailorDiagnosticPanel = ({
  report,
  typstAst,
  evidence = [],
  onPatchApplied,
  variantContext,
  validationContext,
  onValidationContextUpdate,
}: TailorDiagnosticPanelProps) => {
  const [patchResult, setPatchResult] = useState<string | null>(null);
  const [patchError, setPatchError] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [descriptors, setDescriptors] = useState<Array<{ evidenceId: string; targetBulletId: string }>>([]);
  const [baseSource, setBaseSource] = useState<string | null>(null);
  const [isPersisting, setIsPersisting] = useState(false);
  const [persistedVariantId, setPersistedVariantId] = useState<string | null>(null);
  const [persistError, setPersistError] = useState<{
    message: string;
    category?: PatchErrorCategory;
    recoveryAction?: string;
  } | null>(null);

  if (!report) return <div>No diagnostics</div>;

  const handleApplyFix = (item: ResumeDiagnosticItem) => {
    setPatchError(null);

    try {
      const outcome = resolveDiagnosticFixAction(item, typstAst, evidence);
      if (!outcome.applied) {
        setPatchError(outcome.error);
        return;
      }
      setPatchResult(outcome.patchedTypstAst);
      setBaseSource((current) => current ?? typstAst);
      setDescriptors((current) => [...current, { evidenceId: outcome.evidenceId, targetBulletId: outcome.targetBulletId }]);
      setAppliedIds((prev) => [...prev, item.id]);
      setPersistedVariantId(null);
      setPersistError(null);
    } catch (err) {
      console.error(err);
      setPatchError("Unexpected error while applying the deterministic fix.");
    }
  };

  /**
   * Persists the patched working copy as a ResumeVariant via the same
   * Amendment-2/Amendment-3 guarded pipeline used by AI patch application.
   * Gated on a real master resume + saved job — never fabricates either.
   */
  const handleSaveVariant = async () => {
    setPersistError(null);
    const gate = canPersistDiagnosticVariant(variantContext, patchResult);
    if (!gate.allowed) {
      setPersistError({ message: gate.reason || "Cannot save variant." });
      return;
    }

    setIsPersisting(true);
    try {
      if (!baseSource || typstAst !== baseSource) {
        setPersistError({
          category: "stale_resume_or_job",
          message: "The resume changed after these fixes were selected. Reapply the fixes to the current text before saving.",
          recoveryAction: "Reapply the diagnostic fixes against your current Master Resume before saving.",
        });
        return;
      }
      const proposalRes = await fetch("/api/ai/diagnostic-patches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: variantContext!.jobId, descriptors }),
      });
      const proposalJson = await proposalRes.json().catch(() => ({}));
      if (!proposalRes.ok || !proposalJson.success || !proposalJson.data?.batch) {
        setPersistError({
          category: proposalJson.errorCategory,
          message: proposalJson.error || "Could not create a saved diagnostic proposal batch.",
          recoveryAction: proposalJson.recoveryAction,
        });
        return;
      }
      if (proposalJson.data.validationContext) {
        onValidationContextUpdate?.(proposalJson.data.validationContext as TailoringValidationContext);
      }
      const batch = proposalJson.data.batch;
      if (batch.baseTypstSource !== baseSource) {
        setPersistError({
          category: "stale_resume_or_job",
          message: "The saved resume changed while preparing these fixes. Reapply the fixes before saving.",
          recoveryAction: "Reload and reapply diagnostic fixes against your updated Master Resume.",
        });
        return;
      }
      const reconstructed = applyPatchProposals(batch.baseTypstSource, proposalJson.data.verified || []);
      const acceptedPatchIds = reconstructed.appliedIds;
      if (acceptedPatchIds.length === 0) {
        setPersistError({
          category: "evidence_unavailable",
          message: "No verified diagnostic fixes were returned.",
          recoveryAction: "Verify the supporting Evidence Bank item before saving.",
        });
        return;
      }
      const preview = markDocumentAsPatched(reconstructed.typstSource);
      const { compileTypstToSvg } = await import("@/lib/typst/compiler");
      const compileResult = await compileTypstToSvg(preview);
      if (!compileResult.success) {
        const errorMsg =
          "error" in compileResult ? compileResult.error.message : "Unknown compilation error";
        setPersistError({
          category: "compile_failed",
          message: `Typst compilation failed — variant not saved. Error: ${errorMsg}`,
          recoveryAction: "Review or adjust the conflicting fix before saving.",
        });
        return;
      }

      const expectedEvidenceRevision =
        batch.evidenceRevision ??
        proposalJson.data.validationContext?.revision ??
        validationContext?.revision;

      const res = await fetch("/api/ai/apply-patches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: batch.batchId,
          revisionToken: batch.revisionToken,
          acceptedPatchIds,
          acknowledgedSkills: [],
          variantTitle: buildDiagnosticVariantTitle(),
          ...(expectedEvidenceRevision ? { expectedEvidenceRevision } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setPersistError({
          category: json.errorCategory,
          message: json.error || "Failed to save deterministic fix variant.",
          recoveryAction: json.recoveryAction,
        });
        return;
      }
      if (json.data?.validationContext) {
        onValidationContextUpdate?.(json.data.validationContext as TailoringValidationContext);
      }
      setPersistedVariantId(json.data.variantId ?? null);
      if (typeof json.data.typstContent === "string") {
        setPatchResult(json.data.typstContent);
        onPatchApplied?.(json.data.typstContent);
      }
    } catch (err) {
      setPersistError({
        category: "save_failed",
        message: err instanceof Error ? err.message : "Failed to save deterministic fix variant.",
      });
    } finally {
      setIsPersisting(false);
    }
  };

  const formatSeverityLabel = (severity: ResumeDiagnosticItem["severity"]) => {
    if (severity === "urgent") return "Urgent";
    if (severity === "non_urgent") return "Non-urgent";
    return "Cosmetic";
  };

  return (
    <div
      className="flex flex-col gap-4 rounded-xl surface-raised p-5 text-foreground"
      data-testid="tailor-diagnostic-panel"
    >
      <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3">
        <h3 className="text-lg font-semibold text-foreground">Diagnostics</h3>
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-medium text-muted-foreground">Diagnostic coverage</span>
          <span className="font-mono text-sm font-semibold tabular-nums text-on-surface-variant">
            {report.overallScore}%
          </span>
        </div>
      </div>

      {patchResult && (
        <div
          data-testid="diagnostic-patch-success"
          className="flex items-center gap-1.5 rounded-md border border-status-success/40 bg-status-success/15 px-3 py-2 text-xs text-status-success-soft"
        >
          <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Patched successfully! Review the change in the editor before saving.
        </div>
      )}

      {patchResult && (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            data-testid="save-diagnostic-variant-btn"
            onClick={handleSaveVariant}
            disabled={isPersisting || Boolean(persistedVariantId)}
            className="inline-flex w-fit items-center justify-center gap-1.5 rounded-md border border-status-warning/40 bg-status-warning/15 px-3 py-1.5 text-xs font-semibold text-status-warning transition hover:bg-status-warning/25 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" aria-hidden />
            {persistedVariantId ? "Variant saved" : isPersisting ? "Saving variant…" : "Save as variant"}
          </button>
          {persistedVariantId && (
            <div data-testid="diagnostic-variant-saved" className="text-xs text-status-success-soft">
              Saved as ResumeVariant. Open it from the Editor via ?variantId=.
            </div>
          )}
          {persistError && (
            <div
              data-testid="diagnostic-variant-save-error"
              role="alert"
              className="space-y-1 rounded-md border border-status-danger/40 bg-status-danger/15 p-2.5 text-xs text-status-danger"
            >
              <p className="font-semibold">
                {persistError.category ? `[${persistError.category}] ` : ""}
                {persistError.message}
              </p>
              {persistError.recoveryAction && (
                <p className="text-text-secondary">{persistError.recoveryAction}</p>
              )}
            </div>
          )}
        </div>
      )}

      {patchError && (
        <div
          data-testid="diagnostic-patch-error"
          role="alert"
          className="flex items-start gap-1.5 rounded-md border border-status-warning/40 bg-status-warning/15 p-2.5 text-xs text-status-warning"
        >
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {patchError}
        </div>
      )}

      <div className="space-y-2.5">
        {report.items.map((item, index) => {
          const applied = appliedIds.includes(item.id);
          const severityEdge =
            item.severity === "urgent"
              ? "border-l-status-danger"
              : item.severity === "non_urgent"
                ? "border-l-status-warning"
                : "border-l-status-info";
          return (
            <div
              key={item.id}
              className={`rounded-lg surface-raised border-l-[3px] ${severityEdge} p-3.5`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    item.severity === "urgent"
                      ? "border-status-danger/40 bg-status-danger/15 text-status-danger"
                      : item.severity === "non_urgent"
                        ? "border-status-warning/40 bg-status-warning/15 text-status-warning"
                        : "border-status-info/40 bg-status-info/15 text-status-info"
                  }`}
                >
                  {formatSeverityLabel(item.severity)}
                </span>
                <span className="text-xs font-medium text-muted-foreground">{item.category}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">{item.message}</p>
              {applied ? (
                <span
                  data-testid={`diagnostic-fix-applied-${index}`}
                  className="mt-2 inline-block text-xs font-medium text-status-success-soft"
                >
                  Fix applied.
                </span>
              ) : (
                <button
                  type="button"
                  data-testid={`apply-diagnostic-fix-${index}`}
                  onClick={() => handleApplyFix(item)}
                  className="mt-2 text-xs font-semibold text-primary hover:underline"
                >
                  Apply Fix
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

function e_tags(item: RankedMatchLite): string[] {
  return item.tags || [];
}
