"use client";

import React, { useEffect, useId, useState } from "react";
import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  BULLET_LENGTH_LABELS,
  clearDocumentWritingOverride,
  DEFAULT_WRITING_PREFERENCES,
  resolveWritingPreferences,
  saveDocumentWritingOverride,
  SPELLING_LABELS,
  WRITING_PREFERENCES_CHANGED_EVENT,
  WRITING_TONE_LABELS,
  type BulletLength,
  type ResolvedWritingPreferences,
  type SpellingConvention,
  type WritingPreferences,
  type WritingTone,
} from "@/lib/ai/writing-preferences";

interface WritingPreferencesOverrideProps {
  documentId: string | null | undefined;
  documentLabel?: string;
  compact?: boolean;
}

export function WritingPreferencesOverride({
  documentId,
  documentLabel,
  compact = false,
}: WritingPreferencesOverrideProps) {
  const spellingId = useId();
  const lengthId = useId();
  const toneId = useId();

  const [resolved, setResolved] = useState<ResolvedWritingPreferences>(() => ({
    preferences: { ...DEFAULT_WRITING_PREFERENCES },
    source: "default",
    version: "wp:v1:us:balanced:direct",
  }));
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    function refresh() {
      setResolved(resolveWritingPreferences(documentId));
    }
    refresh();
    window.addEventListener(WRITING_PREFERENCES_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(WRITING_PREFERENCES_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [documentId]);

  const cleanDocId = documentId?.trim() || "";
  const isOverride = resolved.source === "document";

  const updateField = <K extends keyof WritingPreferences>(
    key: K,
    value: WritingPreferences[K]
  ) => {
    if (!cleanDocId) return;
    const next: WritingPreferences = {
      ...resolved.preferences,
      [key]: value,
    };
    saveDocumentWritingOverride(cleanDocId, next);
  };

  return (
    <div
      data-testid="writing-style-override"
      data-writing-source={resolved.source}
      data-writing-version={resolved.version}
      className={`rounded-lg border border-hairline bg-inset ${compact ? "p-2.5 text-xs" : "p-3 text-xs"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          <span className="font-semibold text-foreground">Writing style</span>
          <span
            data-testid="writing-style-source-badge"
            className={`rounded-full border px-2 py-0.5 font-mono text-xs ${
              isOverride
                ? "border-status-success/35 bg-status-success/15 text-status-success-soft"
                : "border-hairline bg-elevated text-text-secondary"
            }`}
          >
            {isOverride ? "Document override" : resolved.source === "workspace" ? "Workspace default" : "Default"}
          </span>
          <span className="font-mono text-text-secondary truncate">
            {SPELLING_LABELS[resolved.preferences.spelling]} ·{" "}
            {BULLET_LENGTH_LABELS[resolved.preferences.bulletLength]} ·{" "}
            {WRITING_TONE_LABELS[resolved.preferences.tone]}
          </span>
        </div>

        {cleanDocId && (
          <div className="flex items-center gap-2">
            {isOverride && (
              <button
                type="button"
                data-testid="writing-style-clear-override"
                onClick={() => clearDocumentWritingOverride(cleanDocId)}
                className="inline-flex min-h-8 items-center gap-1 rounded px-2 py-1 font-medium text-text-secondary hover:bg-elevated hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
              >
                <RotateCcw className="h-3 w-3" aria-hidden />
                Use workspace default
              </button>
            )}
            <button
              type="button"
              data-testid="writing-style-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex min-h-8 items-center gap-1 rounded border border-control bg-panel px-2.5 py-1 font-medium text-foreground hover:bg-elevated focus-visible:ring-2 focus-visible:ring-primary"
            >
              {expanded ? "Hide" : "Customize"}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
          </div>
        )}
      </div>

      {expanded && cleanDocId && (
        <div className="mt-3 space-y-2 border-t border-hairline pt-3">
          {documentLabel && (
            <p className="text-text-secondary">
              Applies only to new AI wording for <span className="font-semibold text-foreground">{documentLabel}</span>.
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label htmlFor={spellingId} className="block font-medium text-text-secondary">
              Spelling
              <select name="writing-spelling"
                id={spellingId}
                data-testid="writing-override-spelling"
                value={resolved.preferences.spelling}
                onChange={(event) =>
                  updateField("spelling", event.target.value as SpellingConvention)
                }
                className="mt-1 block h-9 w-full rounded border border-control bg-panel px-2.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {(Object.keys(SPELLING_LABELS) as SpellingConvention[]).map((key) => (
                  <option key={key} value={key}>
                    {SPELLING_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor={lengthId} className="block font-medium text-text-secondary">
              Length
              <select name="writing-length"
                id={lengthId}
                data-testid="writing-override-length"
                value={resolved.preferences.bulletLength}
                onChange={(event) =>
                  updateField("bulletLength", event.target.value as BulletLength)
                }
                className="mt-1 block h-9 w-full rounded border border-control bg-panel px-2.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {(Object.keys(BULLET_LENGTH_LABELS) as BulletLength[]).map((key) => (
                  <option key={key} value={key}>
                    {BULLET_LENGTH_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            <label htmlFor={toneId} className="block font-medium text-text-secondary">
              Tone
              <select name="writing-tone"
                id={toneId}
                data-testid="writing-override-tone"
                value={resolved.preferences.tone}
                onChange={(event) =>
                  updateField("tone", event.target.value as WritingTone)
                }
                className="mt-1 block h-9 w-full rounded border border-control bg-panel px-2.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {(Object.keys(WRITING_TONE_LABELS) as WritingTone[]).map((key) => (
                  <option key={key} value={key}>
                    {WRITING_TONE_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
