"use client";

import { fetchWithUsage, UsageLimitError } from "@/lib/ai/usage";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  BarChart3,
  ShieldCheck,
  Briefcase,
  Layers,
  Sparkles,
  Info,
  Loader2,
} from "lucide-react";
import {
  AtsEvaluationResult,
  RoleProfile,
  ROLE_PROFILES,
  SkillEvaluation,
  SkillMatchStatus,
} from "@/lib/ats-evaluator/types";
import { getAtsDisplayState, type AtsDisplayState } from "@/lib/ats-evaluator/display-state";

export { getAtsDisplayState, type AtsDisplayState };
import { QualitativeReviewPanel } from "./qualitative-review-panel";
import { AtsQualitativeReviewResult } from "@/lib/ai/qualitative-schema";
import { resolveClientProviderConfig } from "@/lib/byok-vault";
import { useRequestPreview } from "@/components/ai/request-preview";
import { reviewScores } from "@/lib/ai/request-preview";
import { evidenceRevision, subscribeAiChanges } from "@/lib/ai/client-changes";
import { workspaceInvalidated } from "@/lib/workspace-storage";
import styles from "./ats-score-panel.module.css";

export type EvaluatedResumeSourceKind =
  | "master résumé"
  | "working draft"
  | "job-specific variant";

export type SkillBackingClassification =
  | "in-resume-experience"
  | "in-resume-skills"
  | "evidence-bank-only"
  | "unsupported";

export interface SkillBackingDetail {
  backing: SkillBackingClassification;
  inEvaluatedResume: boolean;
  evidenceBankOnly: boolean;
  badgeLabel: string;
  sourceNote: string | null;
  verifiedBrowserEvidence?: boolean;
}

function splitResumeBodyAndSkills(typstContent: string): {
  bodyLower: string;
  skillsLower: string;
} {
  const lines = typstContent.split("\n");
  const bodyLines: string[] = [];
  const skillsLines: string[] = [];
  let inSkillsSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const isCommentOrDefinition =
      trimmed.startsWith("//") || /^#let\b/.test(trimmed);
    const sectionCallMatch = !isCommentOrDefinition
      ? trimmed.match(/^#section\s*\(\s*"((?:\\.|[^"\\])*)"(?:\s*,|\s*\))/)
      : null;

    const isHeader =
      Boolean(sectionCallMatch) ||
      line.includes("resume-section") ||
      line.includes("#heading") ||
      /^(=+)\s+/i.test(line);

    if (isHeader) {
      const headingText = sectionCallMatch ? sectionCallMatch[1] : line;
      inSkillsSection = /skills|technologies|tools/i.test(headingText);
    }

    if (inSkillsSection) {
      skillsLines.push(line);
    } else {
      bodyLines.push(line);
    }
  }

  return {
    bodyLower: bodyLines.join("\n").toLowerCase(),
    skillsLower: skillsLines.join("\n").toLowerCase(),
  };
}

/**
 * Distinguishes skills worded in the evaluated résumé itself from skills that
 * only appear because Evidence Bank items were included during ATS evaluation.
 */
export function classifySkillBacking(
  skillEval: SkillEvaluation,
  evaluatedTypstContent: string,
  includeEvidenceBank: boolean,
  sourceLabel: EvaluatedResumeSourceKind = "working draft",
  precomputedSplit?: { bodyLower: string; skillsLower: string },
  verifiedBrowserEvidence?: boolean
): SkillBackingDetail {
  if (verifiedBrowserEvidence !== undefined) {
    // The guest score already reports wording in the evaluated résumé alone.
    const inEvaluatedResume = skillEval.status !== "UNSUPPORTED_GAP";
    return {
      backing: skillEval.status === "DEMONSTRATED_IN_EXPERIENCE"
        ? "in-resume-experience"
        : skillEval.status === "LISTED_IN_SKILLS_ONLY"
          ? "in-resume-skills"
          : verifiedBrowserEvidence ? "evidence-bank-only" : "unsupported",
      inEvaluatedResume,
      evidenceBankOnly: !inEvaluatedResume && verifiedBrowserEvidence,
      badgeLabel: skillEval.status === "DEMONSTRATED_IN_EXPERIENCE"
        ? "In résumé experience"
        : skillEval.status === "LISTED_IN_SKILLS_ONLY"
          ? "In résumé skills only"
          : "Missing from this résumé",
      sourceNote: null,
      verifiedBrowserEvidence,
    };
  }

  if (skillEval.status === "UNSUPPORTED_GAP") {
    return {
      backing: "unsupported",
      inEvaluatedResume: false,
      evidenceBankOnly: false,
      badgeLabel: "Unsupported Gap",
      sourceNote: `Not found in ${sourceLabel} or Evidence Bank.`,
    };
  }

  const skillLower = skillEval.skill.toLowerCase();
  const { bodyLower, skillsLower } = precomputedSplit ?? splitResumeBodyAndSkills(evaluatedTypstContent);

  if (bodyLower.includes(skillLower)) {
    return {
      backing: "in-resume-experience",
      inEvaluatedResume: true,
      evidenceBankOnly: false,
      badgeLabel: `In ${sourceLabel}`,
      sourceNote: `Worded in this ${sourceLabel}'s experience or project bullets.`,
    };
  }

  if (skillsLower.includes(skillLower)) {
    return {
      backing: "in-resume-skills",
      inEvaluatedResume: true,
      evidenceBankOnly: false,
      badgeLabel: "In résumé skills only",
      sourceNote: `Listed in this ${sourceLabel}'s skills section, not yet demonstrated in bullets.`,
    };
  }

  if (includeEvidenceBank) {
    return {
      backing: "evidence-bank-only",
      inEvaluatedResume: false,
      evidenceBankOnly: true,
      badgeLabel: "Evidence Bank only",
      sourceNote: `Backed in your Evidence Bank, but omitted from this ${sourceLabel}'s wording.`,
    };
  }

  return {
    backing: "in-resume-experience",
    inEvaluatedResume: true,
    evidenceBankOnly: false,
    badgeLabel: STATUS_BADGES[skillEval.status].label,
    sourceNote: skillEval.matchedContext || `Matched in ${sourceLabel}.`,
  };
}

interface AtsScorePanelProps {
  reviewScope?: string;
  typstContent: string;
  extractedRequirements: {
    requiredSkills: string[];
    preferredSkills: string[];
    domainTerms: string[];
  };
  roleTitle?: string;
  rawDescription?: string;
  /** Score against DB master resume instead of the provided typstContent. */
  useMasterResume?: boolean;
  /** Merge latest Evidence Bank into the scored document. */
  includeEvidenceBank?: boolean;
  /** Verified local coverage for display only. */
  verifiedBrowserSkills?: ReadonlySet<string>;
  /** Actual object currently evaluated for display clarity. */
  evaluatedSourceLabel?: EvaluatedResumeSourceKind;
  measuredPages?: number;
  initialProfile?: RoleProfile;
  onProfileChange?: (profile: RoleProfile) => void;
  onEvaluationComplete?: (result: AtsEvaluationResult | null) => void;
  className?: string;
  appearance?: "default" | "tailor";
}

const STATUS_BADGES: Record<
  SkillMatchStatus,
  { label: string; bg: string; text: string; border: string; icon: string }
> = {
  DEMONSTRATED_IN_EXPERIENCE: {
    label: "Demonstrated in Experience",
    bg: "bg-signal/10",
    text: "text-status-success-soft",
    border: "border-signal/35",
    icon: "✓",
  },
  LISTED_IN_SKILLS_ONLY: {
    label: "Listed in Skills Only",
    bg: "bg-primary/10",
    text: "text-primary",
    border: "border-primary/35",
    icon: "~",
  },
  UNSUPPORTED_GAP: {
    label: "Unsupported Gap",
    bg: "bg-status-danger/10",
    text: "text-status-danger",
    border: "border-status-danger/35",
    icon: "✗",
  },
};

export function AtsScorePanel({
  reviewScope,
  typstContent,
  extractedRequirements,
  roleTitle,
  rawDescription,
  useMasterResume = false,
  includeEvidenceBank = true,
  verifiedBrowserSkills,
  evaluatedSourceLabel,
  measuredPages,
  initialProfile = "Backend",
  onProfileChange,
  onEvaluationComplete,
  className = "",
  appearance = "default",
}: AtsScorePanelProps) {
  const sourceLabel: EvaluatedResumeSourceKind =
    evaluatedSourceLabel ?? (useMasterResume ? "master résumé" : "working draft");
  const [selectedProfile, setSelectedProfile] = useState<RoleProfile>(initialProfile);
  const evaluationProfile = appearance === "tailor" ? initialProfile : selectedProfile;
  const [result, setResult] = useState<AtsEvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const [qualitativeResult, setQualitativeResult] = useState<AtsQualitativeReviewResult | null>(null);
  const [isLoadingQualitative, setIsLoadingQualitative] = useState(false);
  const [qualitativeError, setQualitativeError] = useState<string | null>(null);

  const onEvaluationCompleteRef = useRef(onEvaluationComplete);
  onEvaluationCompleteRef.current = onEvaluationComplete;
  const qualitativeAbortRef = useRef<AbortController | null>(null);
  const privacy = useRequestPreview();
  const [evidenceGeneration, setEvidenceGeneration] = useState(0);
  const feedbackRef = useRef<HTMLDivElement | null>(null);

  const evaluationRequestBody =
    !useMasterResume && !typstContent.trim()
      ? null
      : JSON.stringify({
          typstContent: typstContent || undefined,
          extractedRequirements: {
            requiredSkills: extractedRequirements.requiredSkills,
            preferredSkills: extractedRequirements.preferredSkills,
            domainTerms: extractedRequirements.domainTerms,
          },
          roleTitle,
          roleProfile: evaluationProfile,
          useMasterResume,
          includeEvidenceBank,
          measuredPages,
        });

  const invalidateFeedback = React.useCallback(() => {
    qualitativeAbortRef.current?.abort();
    qualitativeAbortRef.current = null;
    setQualitativeResult(null);
    setQualitativeError(null);
    setIsLoadingQualitative(false);
  }, []);

  useEffect(() => subscribeAiChanges(kind => {
    invalidateFeedback();
    if (kind === "evidence") setEvidenceGeneration(previous => previous + 1);
  }), [invalidateFeedback]);

  // A job rewrite can preserve every extracted skill while changing the advice.
  React.useLayoutEffect(() => {
    invalidateFeedback();
    return () => {
      qualitativeAbortRef.current?.abort();
      qualitativeAbortRef.current = null;
    };
  }, [evaluationRequestBody, rawDescription, reviewScope, invalidateFeedback]);

  useEffect(() => {
    setResult(null);
    if (!evaluationRequestBody || workspaceInvalidated()) {
      setIsEvaluating(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setIsEvaluating(true);
    setEvalError(null);

    (async () => {
      try {
        const res = await fetch("/api/ats/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: evaluationRequestBody,
          signal: controller.signal,
        });

        const json = await res.json();
        if (!active || controller.signal.aborted) return;

        if (res.ok && json.success) {
          setResult(json.data);
          onEvaluationCompleteRef.current?.(json.data);
        } else {
          setEvalError(json.error || "Failed to calculate ATS evaluation score.");
          onEvaluationCompleteRef.current?.(null);
        }
      } catch (err) {
        if (
          !active ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setEvalError(`Evaluation error: ${err instanceof Error ? err.message : String(err)}`);
        onEvaluationCompleteRef.current?.(null);
      } finally {
        if (active && !controller.signal.aborted) {
          setIsEvaluating(false);
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [evaluationRequestBody, evidenceGeneration, reviewScope]);

  const handleFetchQualitativeReview = async () => {
    if (!result || isEvaluating || qualitativeAbortRef.current || workspaceInvalidated()) return;
    if (qualitativeResult) {
      feedbackRef.current?.focus();
      return;
    }

    const controller = new AbortController();
    qualitativeAbortRef.current = controller;

    setIsLoadingQualitative(true);
    setQualitativeError(null);

    try {
      const revision = evidenceRevision();
      const aiSettings = await resolveClientProviderConfig();
      if (controller.signal.aborted) return;
      if (!aiSettings) {
        setQualitativeError("No AI provider configured. The ATS grade and skill breakdown are available without AI.");
        return;
      }
      const decision = await privacy.review({
        typstContent,
        jobRequirements: {
          requiredSkills: extractedRequirements.requiredSkills,
          preferredSkills: extractedRequirements.preferredSkills,
          domainTerms: extractedRequirements.domainTerms,
          roleTitle: roleTitle || undefined,
        },
        rawDescription: rawDescription || undefined,
        deterministicResult: reviewScores(result),
      }, aiSettings, () => qualitativeAbortRef.current === controller && revision === evidenceRevision(), controller.signal);
      if (!decision || controller.signal.aborted) return;
      if ("error" in decision) {
        setQualitativeError(decision.error);
        return;
      }
      const res = await fetchWithUsage(decision.usage, "/api/ai/qualitative-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ ...JSON.parse(decision.body), evidenceRevision: revision }),
      });

      const json = await res.json();
      if (controller.signal.aborted || workspaceInvalidated() || revision !== evidenceRevision()) return;

      if (!res.ok || !json.success) {
        const status = json.providerStatus ?? res.status;
        setQualitativeError(status === 429
          ? "Your AI provider reached its rate limit. You can still review the ATS breakdown."
          : status === 408 || status === 504
          ? "AI feedback timed out. Your ATS score and skill breakdown are still available."
          : json.failureKind === "validation"
          ? "The provider returned unreadable feedback. Use the ATS breakdown or choose another model."
          : "Could not generate feedback. Check your AI settings and try again.");
      } else {
        setQualitativeResult(json.data);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
      setQualitativeError(err instanceof UsageLimitError ? err.message : "Could not load AI feedback. Check your connection. Your ATS breakdown is still available.");
    } finally {
      if (!controller.signal.aborted) {
        qualitativeAbortRef.current = null;
        setIsLoadingQualitative(false);
      }
    }
  };

  const handleSelectProfile = (profile: RoleProfile) => {
    setSelectedProfile(profile);
    onProfileChange?.(profile);
  };

  const splitResume = useMemo(
    () => splitResumeBodyAndSkills(typstContent),
    [typstContent]
  );

  const skillBackingDetails = useMemo(
    () =>
      (result?.skillEvaluations ?? []).map((se) => ({
        eval: se,
        backing: classifySkillBacking(
          se,
          typstContent,
          includeEvidenceBank,
          sourceLabel,
          splitResume,
          verifiedBrowserSkills?.has(se.skill)
        ),
      })),
    [result?.skillEvaluations, typstContent, includeEvidenceBank, sourceLabel, splitResume, verifiedBrowserSkills]
  );

  if (!useMasterResume && !typstContent.trim()) {
    return null;
  }

  const displayState = result ? getAtsDisplayState(result, extractedRequirements, roleTitle) : null;
  const evidenceBankOnlyCount = skillBackingDetails.filter(
    (item) => item.backing.evidenceBankOnly
  ).length;
  const describeMatchFinding = (finding: string) => verifiedBrowserSkills
    ? finding.replace("verified in experience/project bullets", "found in résumé bullets")
        .replace("unsupported gap", "missing from this résumé")
    : finding;

  return (
    <div
      className={`@container bg-panel border border-hairline rounded-[10px] p-6 shadow-lg space-y-6 min-w-0 ${appearance === "tailor" ? styles.tailor : ""} ${className}`}
      data-testid="ats-score-panel"
    >
      {privacy.dialog}
      {/* Header & Overall Match Meter — Ember Ink ATS Grade ring + summary */}
      <div className="flex flex-col gap-4 border-b border-hairline pb-6">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground flex flex-wrap items-center gap-2">
            <BarChart3 className="h-5 w-5 shrink-0 text-signal" />
            <span>ATS Grade</span>
            <span className={`text-xs font-mono bg-signal/10 text-status-success-soft border border-signal/30 px-2 py-0.5 rounded-full whitespace-nowrap ${styles.engineBadge}`}>
              Deterministic Engine
            </span>
          </h2>
          <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
            {appearance === "tailor"
              ? `Evaluates your ${sourceLabel}${includeEvidenceBank ? " alongside Evidence Bank backing" : ""} against this job's requirements.`
              : `Rule-based evaluation of your ${sourceLabel}${includeEvidenceBank ? " + Evidence Bank" : ""} against job description & role overlay.`}
          </p>
          <p
            data-testid="ats-methodology-note"
            className="mt-1 text-xs text-muted-foreground leading-relaxed"
          >
            Rule-based parseability &amp; JD requirement check — not an employer ATS.
          </p>
          <p
            data-testid="ats-evaluated-source"
            className="mt-1.5 text-xs font-mono text-text-secondary"
          >
            Evaluated source: <span className="font-semibold text-foreground">{sourceLabel}</span>
            {includeEvidenceBank ? " + Evidence Bank backing" : ""}
          </p>
          {verifiedBrowserSkills && Boolean(result?.skillEvaluations.length) && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              The grade uses this résumé. Verified evidence from this browser is shown separately below.
            </p>
          )}
          {evidenceBankOnlyCount > 0 && (
            <p
              role="alert"
              data-testid="ats-evidence-bank-only-notice"
              className="mt-2 rounded-md border border-primary/35 bg-primary/10 px-3 py-2 text-xs text-foreground leading-relaxed"
            >
              {evidenceBankOnlyCount} matched {evidenceBankOnlyCount === 1 ? "skill is" : "skills are"} backed by your Evidence Bank but omitted from this {sourceLabel}&apos;s current wording.
            </p>
          )}
        </div>

        {isEvaluating && !result && (
          <div
            data-testid="ats-evaluating-skeleton"
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-[10px] border border-hairline bg-inset px-4 py-4 text-xs text-text-secondary"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
            <span>Evaluating ATS rubric against resume structure and requirements…</span>
          </div>
        )}

        {result && displayState && (
          <div className={`flex flex-col @md:flex-row @md:items-center justify-between gap-4 min-w-0 ${styles.scoreSummary}`}>
            <div
              data-testid="overall-score-badge"
              className={`px-4 py-3 rounded-[10px] border border-hairline bg-inset flex items-center gap-4 min-w-0 ${styles.scoreBadge}`}
            >
              <div
                data-testid="ats-overall-score"
                className="relative grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full"
                style={{
                  background: `conic-gradient(rgb(var(--accent-contrast)) ${displayState.overallRingPct}%, rgb(var(--text-secondary) / 0.14) 0)`,
                  filter: displayState.hasJobRequirements
                    ? "drop-shadow(0 0 14px rgb(var(--accent-contrast) / 0.35))"
                    : undefined,
                }}
              >
                <div className="grid h-[58px] w-[58px] place-items-center rounded-full bg-panel font-sans text-heading-lg font-bold tracking-[-0.03em] tabular-nums text-foreground">
                  {displayState.overallRingText}
                </div>
              </div>
              <div className="min-w-0">
                <span className="block text-xs uppercase tracking-wider font-semibold text-muted-foreground">
                  {displayState.overallMatchLabel}
                </span>
                <div className={`text-2xl font-bold tracking-tight font-mono tabular-nums leading-tight text-foreground ${styles.scoreValue}`}>
                  {displayState.hasJobRequirements ? (
                    <>
                      {displayState.overallScorePrimary}{" "}
                      <span className="text-sm font-normal text-muted-foreground">/ 100</span>
                    </>
                  ) : (
                    displayState.overallScorePrimary
                  )}
                </div>
                {displayState.overallScoreSubtext && (
                  <p className="mt-0.5 text-xs text-muted-foreground truncate">
                    {displayState.overallScoreSubtext}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleFetchQualitativeReview}
              disabled={isLoadingQualitative || isEvaluating || !result}
              data-testid="get-ai-feedback-btn"
              className={`px-4 py-3 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground btn-glow font-semibold text-xs rounded-[8px] flex items-center justify-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background @md:shrink-0 ${styles.feedback}`}
            >
              {isLoadingQualitative ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Feedback...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {qualitativeResult ? "View AI Feedback" : "Get AI Feedback"}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Interactive Role Profile Selector */}
      {appearance !== "tailor" && <div className="space-y-2">
        <label className="block text-xs font-semibold text-on-surface-variant flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-primary" />
          Target Role Profile Weighting
        </label>
        <div className="flex flex-wrap gap-2" data-testid="role-profile-selector">
          {ROLE_PROFILES.map((profile) => {
            const isSelected = selectedProfile === profile;
            return (
              <button
                key={profile}
                type="button"
                onClick={() => handleSelectProfile(profile)}
                aria-pressed={isSelected}
                data-testid={`profile-btn-${profile}`}
                className={`px-3 py-1.5 rounded-[6px] text-xs transition flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  isSelected
                    ? "bg-primary text-primary-foreground font-semibold border border-primary"
                    : "bg-inset hover:bg-elevated text-on-surface-variant border border-border font-normal"
                }`}
              >
                {isSelected && <Sparkles className="h-3 w-3" />}
                {profile}
              </button>
            );
          })}
        </div>
      </div>}

      {evalError && (
        <div className="p-3 bg-status-danger/10 border border-status-danger/40 rounded-[6px] flex items-center gap-2 text-xs text-status-danger">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{evalError}</span>
        </div>
      )}

      {/* 4 Rubric Category Breakdown Cards */}
      {result && (
        <div className={`grid grid-cols-1 gap-3 ${styles.categories}`} data-testid="category-breakdown-grid">
          {/* Category 1: Base Resume Health (30 pts) */}
          <div className="bg-inset border border-hairline rounded-[10px] p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="h-4 w-4 shrink-0 text-signal" />
                <span className="break-words">Base Resume Health</span>
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-foreground shrink-0">
                {result.baseHealth.score} / {result.baseHealth.maxScore} pts ({result.baseHealth.percentage}% match)
              </span>
            </div>
            <div className="w-full bg-panel h-1.5 rounded-full overflow-hidden">
              <div
                className={`${result.baseHealth.percentage >= 75 ? "bg-signal" : "bg-primary"} h-full w-full origin-left rounded-full transition-transform motion-reduce:transition-none`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, result.baseHealth.percentage / 100))})` }}
              />
            </div>
            <ul className="text-xs space-y-1.5 text-on-surface-variant leading-relaxed break-words">
              {result.baseHealth.findings.map((f, idx) => (
                <li
                  key={`base-${idx}`}
                  className={
                    f.startsWith("Penalized:")
                      ? "text-status-danger font-bold"
                      : f.startsWith("Warning:")
                      ? "text-status-warning"
                      : "text-on-surface-variant"
                  }
                >
                  {f}
                </li>
              ))}
            </ul>
          </div>

          {/* Category 2: Required Role Match (40 pts) */}
          <div className="bg-inset border border-hairline rounded-[10px] p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 min-w-0">
                <Briefcase className="h-4 w-4 shrink-0 text-signal" />
                <span className="break-words">Required Role Match</span>
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-foreground shrink-0">
                {displayState?.requiredMatchLabel}
              </span>
            </div>
            <div className="w-full bg-panel h-1.5 rounded-full overflow-hidden">
              <div
                className={`${(displayState?.requiredMatchPct ?? 0) >= 75 ? "bg-signal" : "bg-primary"} h-full w-full origin-left rounded-full transition-transform motion-reduce:transition-none`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, (displayState?.requiredMatchPct ?? 0) / 100))})` }}
              />
            </div>
            <ul className="text-xs space-y-1.5 text-on-surface-variant leading-relaxed break-words">
              {result.requiredMatch.findings.slice(0, 5).map((f, idx) => (
              <li key={`req-${idx}`}>{describeMatchFinding(f)}</li>
              ))}
            </ul>
          </div>

          {/* Category 3: Preferred Match (15 pts) */}
          <div className="bg-inset border border-hairline rounded-[10px] p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="break-words">Preferred Match</span>
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-foreground shrink-0">
                {displayState?.preferredMatchLabel}
              </span>
            </div>
            <div className="w-full bg-panel h-1.5 rounded-full overflow-hidden">
              <div
                className={`${(displayState?.preferredMatchPct ?? 0) >= 75 ? "bg-signal" : "bg-primary"} h-full w-full origin-left rounded-full transition-transform motion-reduce:transition-none`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, (displayState?.preferredMatchPct ?? 0) / 100))})` }}
              />
            </div>
            <ul className="text-xs space-y-1.5 text-on-surface-variant leading-relaxed break-words">
              {result.preferredMatch.findings.slice(0, 5).map((f, idx) => (
              <li key={`pref-${idx}`}>{describeMatchFinding(f)}</li>
              ))}
            </ul>
          </div>

          {/* Category 4: Role-Relevant Evidence (15 pts) */}
          <div className="bg-inset border border-hairline rounded-[10px] p-4 space-y-3 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 min-w-0">
                <Layers className="h-4 w-4 shrink-0 text-signal" />
                <span className="break-words">Role-Relevant Evidence ({result.selectedProfile})</span>
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-foreground shrink-0">
                {result.roleEvidence.score} / {result.roleEvidence.maxScore} pts ({result.roleEvidence.percentage}% match)
              </span>
            </div>
            <div className="w-full bg-panel h-1.5 rounded-full overflow-hidden">
              <div
                className={`${result.roleEvidence.percentage >= 75 ? "bg-signal" : "bg-primary"} h-full w-full origin-left rounded-full transition-transform motion-reduce:transition-none`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, result.roleEvidence.percentage / 100))})` }}
              />
            </div>
            <ul className="text-xs space-y-1.5 text-on-surface-variant leading-relaxed break-words">
              {result.roleEvidence.findings.map((f, idx) => (
                <li key={`role-${idx}`}>{f}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Per-Skill Evidence Status Breakdown */}
      {result && result.skillEvaluations.length > 0 && (
        <div className="space-y-3 border-t border-border pt-5">
          <h3 className="text-xs font-semibold text-foreground flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            Skill Demonstration Status Tracing (<span className="tabular-nums">{result.skillEvaluations.length}</span> skills)
          </h3>
          <div className="grid grid-cols-1 gap-2" data-testid="skill-evaluations-list">
            {skillBackingDetails.map(({ eval: se, backing }, idx) => {
              const badge = STATUS_BADGES[se.status];
              const itemPct =
                se.maxScore > 0 ? Math.round((se.score / se.maxScore) * 100) : 0;
              return (
                <div
                  key={`se-${idx}`}
                  data-testid="skill-evaluation-item"
                  className="bg-inset border border-border rounded-[6px] p-3 flex flex-col items-start gap-2 text-xs min-w-0"
                >
                  <div className="min-w-0 w-full">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-foreground break-words">{se.skill}</span>
                        <span className="text-xs text-muted-foreground uppercase font-mono">
                          ({se.category})
                        </span>
                      </div>
                      <span
                        data-testid={`skill-match-pct-${se.skill}`}
                        className="text-xs font-mono tabular-nums text-muted-foreground shrink-0"
                      >
                        {itemPct}% skill match
                      </span>
                    </div>
                    {backing.sourceNote && (
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed break-words">
                        {backing.sourceNote}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      data-testid={`status-badge-${se.skill}`}
                      className={`w-fit max-w-full px-2 py-0.5 rounded text-xs font-semibold border inline-flex items-center gap-1 whitespace-normal ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      <span aria-hidden="true">{badge.icon}</span>{" "}
                      {backing.verifiedBrowserEvidence === undefined ? badge.label : backing.badgeLabel}
                    </span>
                    <span
                      data-testid={`backing-badge-${se.skill}`}
                      className={`w-fit max-w-full px-2 py-0.5 rounded text-xs font-medium border whitespace-normal ${
                        backing.verifiedBrowserEvidence !== undefined
                          ? backing.verifiedBrowserEvidence
                            ? "border-signal/35 bg-signal/10 text-status-success-soft"
                            : "border-hairline bg-panel text-muted-foreground"
                          : backing.evidenceBankOnly
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : backing.inEvaluatedResume
                            ? "border-signal/35 bg-signal/10 text-status-success-soft"
                            : "border-hairline bg-panel text-muted-foreground"
                      }`}
                    >
                      {backing.verifiedBrowserEvidence === undefined
                        ? backing.badgeLabel
                        : backing.verifiedBrowserEvidence
                          ? "Backed by verified evidence"
                          : "No verified evidence"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Truthful Actionable Gaps Guidance Panel — Ember Ink Urgent / Non-urgent issue cards */}
      {result && result.gaps.length > 0 && (
        <div className="bg-panel border border-hairline rounded-[10px] p-4 space-y-3" data-testid="actionable-gaps-panel">
          <h3 className="text-xs font-semibold text-primary flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-primary" />
            Actionable Gaps Guidance (Truthful Recommendations)
          </h3>
          <p className="text-sm text-muted-foreground">
            {verifiedBrowserSkills
              ? "These gaps are in this résumé. The skill breakdown shows verified evidence you can add."
              : "Recommendations point to real, verifiable evidence additions or formatting improvements. No keyword stuffing or hidden text."}
          </p>
          <ul className="space-y-2 text-xs text-on-surface-variant leading-relaxed">
            {result.gaps.map((gap, idx) => {
              const isUrgent =
                gap.startsWith("Missing required") || gap.startsWith("Penalized:");
              return (
                <li
                  key={`gap-${idx}`}
                  className="flex items-start gap-2.5 rounded-[8px] border border-hairline bg-inset p-2.5 min-w-0"
                >
                  <span
                    className={`shrink-0 rounded-[5px] border px-1.5 py-0.5 text-xs font-semibold ${
                      isUrgent
                        ? "border-status-danger/40 bg-status-danger/10 text-status-danger"
                        : "border-primary/40 bg-primary/10 text-primary"
                    }`}
                  >
                    {isUrgent ? "Urgent" : "Non-urgent"}
                  </span>
                  <span className="min-w-0 break-words text-text-secondary">
                    {verifiedBrowserSkills ? gap.replace(" (no verified evidence or mention found)", "") : gap}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {qualitativeError && (
        <div className="p-3 bg-status-danger/10 border border-status-danger/40 rounded-[6px] flex items-center gap-2 text-xs text-status-danger" data-testid="qualitative-error-banner">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{qualitativeError}</span>
        </div>
      )}

      {qualitativeResult && result && (
        <div ref={feedbackRef} tabIndex={-1} className="border-t border-border pt-6 scroll-mt-20">
          <QualitativeReviewPanel
            result={qualitativeResult}
            deterministicScore={result.overallScore}
          />
        </div>
      )}
    </div>
  );
}
