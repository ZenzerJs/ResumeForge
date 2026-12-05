"use client";

import React, { useEffect, useState } from "react";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AiJobStage =
  | "queued"
  | "connecting"
  | "extracting"
  | "matching"
  | "writing"
  | "verifying"
  | "done"
  | "error";

export const STAGE_COPY: Record<AiJobStage, string> = {
  queued: "Waiting for the model…",
  connecting: "Connecting to the AI provider…",
  extracting: "Reading the job and evidence bank…",
  matching: "Matching skills and bullets to the JD…",
  writing: "Drafting patches / cover letter…",
  verifying: "Checking claims against evidence…",
  done: "Ready to review",
  error: "Something failed — see details",
};

export const STAGE_ORDER: AiJobStage[] = [
  "queued",
  "connecting",
  "extracting",
  "matching",
  "writing",
  "verifying",
  "done",
];

export interface AiProgressProps {
  /** Current active stage */
  stage: AiJobStage;
  /** Optional custom stage sequence for this specific AI operation */
  stages?: AiJobStage[];
  /** Optional detailed error message if stage === 'error' */
  error?: string | null;
  /** Optional custom status copy override */
  customCopy?: string;
  /** Render compact single-line version (ideal for toolbars or inline cards) */
  compact?: boolean;
  /** Custom container class */
  className?: string;
  /** Callback to dismiss/reset error state */
  onDismissError?: () => void;
  /** Elapsed seconds if controlled externally */
  elapsedSeconds?: number;
}

/**
 * Shared AI Progress Component
 * Replaces bare spinners with accessible, staged feedback across all AI operations.
 */
export function AiProgress({
  stage,
  stages = STAGE_ORDER.filter((s) => s !== "error"),
  error,
  customCopy,
  compact = false,
  className,
  onDismissError,
  elapsedSeconds: controlledElapsed,
}: AiProgressProps) {
  const [internalElapsed, setInternalElapsed] = useState(0);
  const [showDetails, setShowDetails] = useState(false);

  // Auto-increment elapsed timer when running
  useEffect(() => {
    if (stage === "done" || stage === "error") return;
    const interval = setInterval(() => {
      setInternalElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [stage]);

  // Reset internal elapsed timer when restarting from queued/connecting
  useEffect(() => {
    if (stage === "queued" || stage === "connecting") {
      setInternalElapsed(0);
    }
  }, [stage]);

  const elapsed = controlledElapsed ?? internalElapsed;
  const isError = stage === "error" || Boolean(error);
  const isDone = stage === "done" && !isError;
  const currentStageIndex = stages.indexOf(stage);

  const message = customCopy || (isError && error ? error : STAGE_COPY[stage]) || "Processing…";

  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="ai-progress-compact"
        className={cn(
          "inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-medium border transition-colors",
          isDone && "bg-status-success/15 border-status-success/40 text-status-success-soft",
          isError && "bg-status-danger/10 border-status-danger/30 text-status-danger",
          !isDone && !isError && "bg-status-warning/15 border-status-warning/40 text-status-warning",
          className
        )}
      >
        {isDone ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-status-success shrink-0" />
        ) : isError ? (
          <AlertCircle className="h-3.5 w-3.5 text-status-danger shrink-0" />
        ) : (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-status-warning shrink-0" />
        )}
        <span className="truncate">{message}</span>
        {!isDone && !isError && elapsed > 0 && (
          <span className="font-mono text-xs text-status-warning/80 shrink-0">
            {elapsed}s
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="ai-progress-container"
      className={cn(
        "rounded-lg border p-3.5 shadow-sm transition-colors",
        isDone && "bg-status-success/10 border-status-success/35 text-status-success-soft",
        isError && "bg-status-danger/10 border-status-danger/30 text-status-danger",
        !isDone && !isError && "bg-inset border-hairline text-foreground",
        className
      )}
    >
      {/* Header Row: Stage Icon + Message + Timer */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {isDone ? (
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-success/20 text-status-success-soft">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          ) : isError ? (
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-danger/15 text-status-danger">
              <AlertCircle className="h-4 w-4" />
            </div>
          ) : (
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-warning/15 text-status-warning">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
          )}

          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-tight text-foreground truncate">
              {message}
            </p>
            {!isError && !isDone && (
              <p className="text-xs text-muted-foreground capitalize">
                Stage {currentStageIndex >= 0 ? currentStageIndex + 1 : 1} of {stages.length}: {stage}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isDone && !isError && (
            <span className="flex items-center gap-1 font-mono text-xs text-status-warning bg-status-warning/15 px-2 py-0.5 rounded border border-status-warning/40">
              <Clock className="h-3 w-3" />
              {elapsed}s
            </span>
          )}

          {isError && onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="px-2 py-0.5 rounded border border-status-danger/30 bg-status-danger/10 hover:bg-status-danger/20 text-xs font-medium text-status-danger transition"
            >
              Dismiss
            </button>
          )}

          {isError && error && (
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="text-muted-foreground hover:text-foreground transition p-1"
              aria-label="Toggle error details"
            >
              {showDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Stage Progress Stepper */}
      {!isError && stages.length > 1 && (
        <div className="mt-3 pt-2.5 border-t border-hairline">
          <div className="flex items-center justify-between gap-1">
            {stages.map((stg, idx) => {
              const isPast = currentStageIndex > idx || isDone;
              const isCurrent = currentStageIndex === idx && !isDone;

              return (
                <div
                  key={stg}
                  className="flex-1 flex flex-col items-center gap-1 group relative"
                  title={`${idx + 1}. ${STAGE_COPY[stg] || stg}`}
                >
                  <div
                    className={cn(
                      "h-1.5 w-full rounded-full transition-colors duration-300",
                      isPast && "bg-status-success",
                      isCurrent && "bg-status-warning animate-pulse",
                      !isPast && !isCurrent && "bg-elevated"
                    )}
                  />
                  <span
                    className={cn(
                      "text-xs font-mono capitalize transition-colors hidden sm:block truncate max-w-full text-center",
                      isPast && "text-status-success-soft font-medium",
                      isCurrent && "text-status-warning font-bold",
                      !isPast && !isCurrent && "text-muted-foreground"
                    )}
                  >
                    {stg}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error Details Accordion */}
      {isError && error && showDetails && (
        <div className="mt-2.5 pt-2 border-t border-status-danger/30">
          <pre className="text-xs font-mono text-status-danger whitespace-pre-wrap break-all bg-status-danger/10 p-2 rounded border border-status-danger/30 max-h-32 overflow-y-auto">
            {error}
          </pre>
        </div>
      )}
    </div>
  );
}

/**
 * Hook to manage staged progression for async tasks.
 */
export function useAiProgress(
  stageSequence: AiJobStage[] = ["queued", "connecting", "extracting", "matching", "writing", "verifying", "done"]
) {
  const [stage, setStage] = useState<AiJobStage>("done");
  const [error, setError] = useState<string | null>(null);

  const startProgress = () => {
    setError(null);
    setStage(stageSequence[0] || "queued");
  };

  const advanceStage = (nextStage: AiJobStage) => {
    setStage(nextStage);
  };

  const completeProgress = () => {
    setStage("done");
  };

  const failProgress = (errorMessage: string) => {
    setError(errorMessage);
    setStage("error");
  };

  const resetProgress = () => {
    setStage("done");
    setError(null);
  };

  return {
    stage,
    error,
    setStage,
    startProgress,
    advanceStage,
    completeProgress,
    failProgress,
    resetProgress,
  };
}
