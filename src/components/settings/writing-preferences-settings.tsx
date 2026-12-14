"use client";

import React, { useEffect, useId, useState } from "react";
import {
  BULLET_LENGTH_LABELS,
  buildSyntheticWritingExample,
  DEFAULT_WRITING_PREFERENCES,
  readWritingPreferencesStore,
  resetWorkspaceWritingPreferences,
  saveWorkspaceWritingPreferences,
  SPELLING_LABELS,
  WRITING_PREFERENCES_CHANGED_EVENT,
  WRITING_TONE_LABELS,
  writingPreferencesVersion,
  type BulletLength,
  type SpellingConvention,
  type WritingPreferences,
  type WritingTone,
} from "@/lib/ai/writing-preferences";

export function WritingPreferencesSettings() {
  const spellingId = useId();
  const lengthId = useId();
  const toneId = useId();

  const [savedPrefs, setSavedPrefs] = useState<WritingPreferences>(DEFAULT_WRITING_PREFERENCES);
  const [draft, setDraft] = useState<WritingPreferences>(DEFAULT_WRITING_PREFERENCES);
  const [hasSavedDefault, setHasSavedDefault] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    function refresh() {
      const store = readWritingPreferencesStore();
      setSavedPrefs(store.defaults);
      setDraft(store.defaults);
      setHasSavedDefault(store.hasWorkspaceDefault);
    }
    refresh();
    window.addEventListener(WRITING_PREFERENCES_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(WRITING_PREFERENCES_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const example = buildSyntheticWritingExample(draft);
  const hasUnsavedChanges =
    writingPreferencesVersion(draft) !== writingPreferencesVersion(savedPrefs);

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const saved = saveWorkspaceWritingPreferences(draft);
      setSavedPrefs(saved);
      setDraft(saved);
      setHasSavedDefault(true);
      setStatusMessage("Writing preferences saved in this browser.");
    } catch {
      setStatusMessage("Couldn't save writing preferences. Check browser storage and try again.");
    }
  };

  const handleReset = () => {
    try {
      const defaults = resetWorkspaceWritingPreferences();
      setSavedPrefs(defaults);
      setDraft(defaults);
      setHasSavedDefault(false);
      setStatusMessage(
        "Writing preferences reset to defaults. Saved letters and master resumes are unchanged."
      );
    } catch {
      setStatusMessage("Couldn't reset writing preferences. Check browser storage and try again.");
    }
  };

  return (
    <section
      id="writing-preferences"
      data-testid="writing-preferences-settings"
      className="scroll-mt-24 space-y-4 border-t border-hairline pt-6 text-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
          Writing preferences
        </h2>
        <span className="font-mono text-xs text-text-secondary" data-testid="writing-prefs-badge">
          {hasSavedDefault ? "Workspace default" : "Default"} · {writingPreferencesVersion(draft)}
        </span>
      </div>

      <p className="text-muted-foreground">
        Applied only to newly proposed AI wording. Quoted evidence, product and technology names,
        metrics, citation IDs, saved cover letters, and master resumes remain untouched.
      </p>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label htmlFor={spellingId} className="block font-medium text-foreground">
            Spelling
            <select
              id={spellingId}
              name="spelling"
              data-testid="writing-pref-spelling"
              value={draft.spelling}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  spelling: event.target.value as SpellingConvention,
                }))
              }
              className="mt-1 block h-10 w-full rounded-md border border-control bg-inset px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {(Object.keys(SPELLING_LABELS) as SpellingConvention[]).map((key) => (
                <option key={key} value={key}>
                  {SPELLING_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor={lengthId} className="block font-medium text-foreground">
            Bullet length
            <select
              id={lengthId}
              name="bulletLength"
              data-testid="writing-pref-length"
              value={draft.bulletLength}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  bulletLength: event.target.value as BulletLength,
                }))
              }
              className="mt-1 block h-10 w-full rounded-md border border-control bg-inset px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {(Object.keys(BULLET_LENGTH_LABELS) as BulletLength[]).map((key) => (
                <option key={key} value={key}>
                  {BULLET_LENGTH_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor={toneId} className="block font-medium text-foreground">
            Tone
            <select
              id={toneId}
              name="tone"
              data-testid="writing-pref-tone"
              value={draft.tone}
              onChange={(event) =>
                setDraft((prev) => ({
                  ...prev,
                  tone: event.target.value as WritingTone,
                }))
              }
              className="mt-1 block h-10 w-full rounded-md border border-control bg-inset px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {(Object.keys(WRITING_TONE_LABELS) as WritingTone[]).map((key) => (
                <option key={key} value={key}>
                  {WRITING_TONE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div
          data-testid="writing-pref-example"
          className="space-y-2.5 rounded-lg border border-hairline bg-inset p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Synthetic example · {example.label}
            </span>
            {hasUnsavedChanges && (
              <span className="rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-mono text-xs text-primary">
                Unsaved preview
              </span>
            )}
          </div>
          <div className="space-y-1.5 text-xs leading-relaxed">
            <p className="text-text-secondary">
              <span className="font-mono font-semibold text-muted-foreground">Before: </span>
              {example.before}
            </p>
            <p className="text-foreground" data-testid="writing-pref-example-after">
              <span className="font-mono font-semibold text-primary">After: </span>
              {example.after}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="font-mono text-xs text-text-muted">Preserved verbatim:</span>
            {example.preservedTerms.map((term) => (
              <span
                key={term}
                className="rounded border border-status-success/35 bg-status-success/15 px-2 py-0.5 font-mono text-xs text-status-success-soft"
              >
                {term}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            data-testid="save-writing-prefs-btn"
            className="min-h-10 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            Save preferences
          </button>
          <button
            type="button"
            data-testid="reset-writing-prefs-btn"
            onClick={handleReset}
            className="min-h-10 rounded-md border border-control bg-canvas px-4 py-2 font-medium text-foreground hover:bg-elevated focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            Reset to defaults
          </button>
        </div>
      </form>

      <p
        role="status"
        aria-live="polite"
        data-testid="writing-prefs-status"
        className="text-xs text-text-secondary"
      >
        {statusMessage}
      </p>
    </section>
  );
}
