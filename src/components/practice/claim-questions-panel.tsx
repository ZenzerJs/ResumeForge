"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, FileText, LockKeyhole } from "lucide-react";
import { workspaceStorage } from "@/lib/workspace-storage";
import { fetchSessionPayload } from "@/components/auth/session-user";
import {
  buildClaimQuestionSet,
  buildClaimRevisionOptions,
  chooseDefaultClaimRevisionId,
  createBrowserDraftRevision,
  readClaimPrepNote,
  writeClaimPrepNote,
  type ClaimEvidenceItemInput,
  type ClaimPatchInput,
  type ClaimQuestionSet,
  type ClaimRevisionInput,
  type ClaimRevisionOption,
  type VerifiableClaim,
} from "@/lib/practice/claim-questions";
import { cn } from "@/lib/utils";

export interface ClaimQuestionsJobContext {
  id: string;
  company?: string | null;
  roleTitle?: string | null;
  status?: string | null;
  appliedVariantId?: string | null;
  variants?: ReadonlyArray<{
    id: string;
    variantTitle?: string | null;
    status?: string | null;
    createdAt?: string | Date | null;
  }> | null;
}

interface VariantDetailResponse {
  id: string;
  variantTitle?: string | null;
  typstContent?: string | null;
  patches?: ClaimPatchInput[] | null;
}

function parseStoredEvidence(raw: string | null): ClaimEvidenceItemInput[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry): ClaimEvidenceItemInput[] => {
      if (!entry || typeof entry !== "object") return [];
      const item = entry as Partial<ClaimEvidenceItemInput>;
      if (typeof item.id !== "string" || typeof item.verifiedSummary !== "string") return [];
      return [{
        id: item.id,
        title: typeof item.title === "string" ? item.title : "Verified evidence",
        verifiedSummary: item.verifiedSummary,
        status: typeof item.status === "string" ? item.status : "verified",
        bullets: Array.isArray(item.bullets)
          ? item.bullets.flatMap((bullet) => {
              if (!bullet || typeof bullet !== "object") return [];
              const candidate = bullet as {
                id?: unknown;
                evidenceId?: unknown;
                text?: unknown;
                verified?: unknown;
              };
              if (typeof candidate.id !== "string" || typeof candidate.text !== "string") return [];
              return [{
                id: candidate.id,
                evidenceId: typeof candidate.evidenceId === "string" ? candidate.evidenceId : item.id,
                text: candidate.text,
                verified: candidate.verified !== false,
              }];
            })
          : [],
      }];
    });
  } catch {
    return [];
  }
}

function readBrowserDraft() {
  return {
    typstContent: workspaceStorage.getItem("resumeforge_typst_source") ?? "",
    evidenceItems: parseStoredEvidence(workspaceStorage.getItem("resumeforge_guest_evidence")),
  };
}

async function fetchEvidenceItems(): Promise<ClaimEvidenceItemInput[]> {
  try {
    const res = await fetch("/api/evidence?status=verified", { cache: "no-store" });
    if (!res.ok) return [];
    const json: unknown = await res.json();
    const data = json && typeof json === "object" && "data" in json
      ? (json as { data?: unknown }).data
      : [];
    return Array.isArray(data) ? data as ClaimEvidenceItemInput[] : [];
  } catch {
    return [];
  }
}

async function loadSavedVariantRevision(
  option: ClaimRevisionOption
): Promise<ClaimRevisionInput> {
  const [variantRes, evidenceItems] = await Promise.all([
    fetch(`/api/variants/${encodeURIComponent(option.id)}`, { cache: "no-store" }),
    option.kind === "submitted" ? [] : fetchEvidenceItems(),
  ]);
  if (!variantRes.ok) {
    throw new Error("This saved revision is unavailable. Choose another revision.");
  }
  const json: unknown = await variantRes.json();
  const data = json && typeof json === "object" && "data" in json
    ? (json as { data?: VariantDetailResponse }).data
    : undefined;
  if (!data?.id || typeof data.typstContent !== "string" || !data.typstContent.trim()) {
    throw new Error("This saved revision does not contain readable resume text.");
  }
  return {
    id: data.id,
    kind: option.kind,
    label: option.label,
    typstContent: data.typstContent,
    patches: Array.isArray(data.patches) ? data.patches : [],
    evidenceItems,
  };
}

function noteSaveKey(claim: VerifiableClaim): string {
  return claim.id;
}

export function ClaimQuestionsPanel({ job }: { job: ClaimQuestionsJobContext | null }) {
  const [browserDraft, setBrowserDraft] = useState<{ typstContent: string; evidenceItems: ClaimEvidenceItemInput[] }>({
    typstContent: "",
    evidenceItems: [],
  });
  const [selectedRevisionId, setSelectedRevisionId] = useState("");
  const [practiceSet, setPracticeSet] = useState<ClaimQuestionSet | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteSaveError, setNoteSaveError] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    void fetchSessionPayload().then(() => {
      if (!cancelled) setBrowserDraft(readBrowserDraft());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const browserDraftRevision = useMemo(() => {
    if (!browserDraft.typstContent.trim()) return null;
    return createBrowserDraftRevision(browserDraft.typstContent, browserDraft.evidenceItems);
  }, [browserDraft]);

  const revisionOptions = useMemo(() => {
    const savedOptions = buildClaimRevisionOptions(job);
    if (!browserDraftRevision) return savedOptions;
    return [
      ...savedOptions,
      {
        id: browserDraftRevision.id,
        kind: "draft" as const,
        label: browserDraftRevision.label,
        title: "Current browser revision",
        source: "browser-draft" as const,
      },
    ];
  }, [job, browserDraftRevision]);

  useEffect(() => {
    setSelectedRevisionId((current) => {
      if (current && revisionOptions.some((option) => option.id === current)) return current;
      return chooseDefaultClaimRevisionId(revisionOptions);
    });
  }, [revisionOptions]);

  useEffect(() => {
    const option = revisionOptions.find((entry) => entry.id === selectedRevisionId);
    if (!option) {
      setPracticeSet(null);
      setLoading(false);
      setLoadError(null);
      return;
    }

    const revisionOption = option;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    async function loadRevision() {
      try {
        const revision = revisionOption.source === "browser-draft"
          ? createBrowserDraftRevision(browserDraft.typstContent, browserDraft.evidenceItems)
          : await loadSavedVariantRevision(revisionOption);
        const nextSet = buildClaimQuestionSet(revision);
        if (!cancelled) {
          setPracticeSet(nextSet);
          setLoadError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setPracticeSet(null);
          setLoadError(error instanceof Error ? error.message : "Could not load claim practice for this revision.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadRevision();
    return () => {
      cancelled = true;
    };
  }, [selectedRevisionId, revisionOptions, browserDraft]);

  useEffect(() => {
    if (!practiceSet) {
      setNotes({});
      setExpandedEvidence({});
      return;
    }
    const nextNotes: Record<string, string> = {};
    for (const claim of practiceSet.claims) {
      nextNotes[claim.id] = readClaimPrepNote(workspaceStorage, practiceSet.revision.id, claim.id);
    }
    setNotes(nextNotes);
  }, [practiceSet]);

  const selectedOption = revisionOptions.find((option) => option.id === selectedRevisionId) ?? null;

  const handleNoteChange = (claim: VerifiableClaim, value: string) => {
    if (!practiceSet) return;
    setNotes((current) => ({ ...current, [noteSaveKey(claim)]: value }));
    try {
      writeClaimPrepNote(workspaceStorage, practiceSet.revision.id, claim.id, value);
      setNoteSaveError(null);
    } catch {
      setNoteSaveError("Notes could not be saved in this browser workspace.");
    }
  };

  return (
    <section
      data-testid="claim-questions-panel"
      aria-labelledby="claim-questions-heading"
      className="surface-raised rounded-[10px] border border-hairline p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-primary">
            Claim-based prep
          </p>
          <h2 id="claim-questions-heading" className="mt-1 text-lg font-semibold text-foreground">
            Practice the claims you submitted
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-text-secondary">
            Deterministic local questions generated from verified resume claims. No AI provider or API key is used.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 md:w-auto md:min-w-[300px]">
          <label htmlFor="claim-revision-select" className="text-xs font-semibold text-foreground">
            Revision to practice
          </label>
          <select
            id="claim-revision-select"
            name="claimRevision"
            data-testid="claim-revision-select"
            value={selectedRevisionId}
            onChange={(event) => setSelectedRevisionId(event.target.value)}
            disabled={revisionOptions.length === 0}
            className="min-h-11 w-full rounded-[6px] border border-control/70 bg-inset px-3 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:min-h-10"
          >
            <option value="">Choose a revision…</option>
            {revisionOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          {selectedOption ? (
            <span
              data-testid="claim-revision-kind"
              className={cn(
                "inline-flex w-fit items-center rounded-full border px-2.5 py-1 font-mono text-xs font-semibold",
                selectedOption.kind === "submitted"
                  ? "border-status-success/35 bg-status-success/10 text-status-success-soft"
                  : "border-status-warning/40 bg-status-warning/10 text-status-warning"
              )}
            >
              {selectedOption.kind === "submitted" ? "Submitted revision" : "Working draft · not submitted"}
            </span>
          ) : null}
        </div>
      </div>

      {revisionOptions.length === 0 ? (
        <div data-testid="claim-revision-empty" className="rounded-[8px] border border-dashed border-hairline bg-inset p-4 text-sm text-text-secondary">
          No saved tailored revision or browser draft is available yet. Choose a target role after saving a variant, or keep a working resume draft in the editor.
        </div>
      ) : !selectedRevisionId ? (
        <div data-testid="claim-revision-choice-hint" className="rounded-[8px] border border-dashed border-hairline bg-inset p-4 text-sm text-text-secondary">
          Choose a clearly labeled revision. Drafts are never treated as submitted application snapshots.
        </div>
      ) : null}

      {loading ? (
        <div data-testid="claim-questions-loading" className="rounded-[8px] border border-hairline bg-inset p-4 font-mono text-xs text-muted-foreground">
          Loading verified claims…
        </div>
      ) : null}

      {loadError ? (
        <div data-testid="claim-questions-error" className="rounded-[8px] border border-status-danger/35 bg-status-danger/10 p-4 text-sm text-status-danger">
          {loadError}
        </div>
      ) : null}

      {!loading && !loadError && practiceSet && selectedRevisionId ? (
        practiceSet.claims.length > 0 ? (
          <div className="space-y-4" data-testid="claim-questions-list">
            {practiceSet.claims.map((claim) => {
              const evidenceOpen = Boolean(expandedEvidence[claim.id]);
              const excerptRegionId = `claim-excerpts-${claim.id}`;
              return (
                <article
                  key={claim.id}
                  data-testid={`claim-card-${claim.id}`}
                  className="rounded-[8px] border border-hairline bg-inset p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs uppercase tracking-[0.1em] text-muted-foreground">
                        {claim.section} · verified claim
                      </p>
                      <p data-testid={`claim-text-${claim.id}`} className="mt-1 text-sm font-medium leading-relaxed text-foreground">
                        {claim.text}
                      </p>
                    </div>
                    <FileText className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Interview questions
                    </h3>
                    <ul className="mt-2 space-y-2" data-testid={`claim-questions-${claim.id}`}>
                      {claim.questions.map((question) => (
                        <li key={question.id} className="rounded-[6px] border border-hairline bg-panel px-3 py-2 text-sm leading-relaxed text-foreground">
                          {question.text}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <button
                      type="button"
                      data-testid={`claim-evidence-toggle-${claim.id}`}
                      aria-expanded={evidenceOpen}
                      aria-controls={excerptRegionId}
                      onClick={() => setExpandedEvidence((current) => ({ ...current, [claim.id]: !current[claim.id] }))}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-hairline bg-elevated px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
                    >
                      {selectedOption?.kind === "submitted" ? "Evidence saved with this revision" : "Supporting evidence"}
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", evidenceOpen && "rotate-180")} aria-hidden="true" />
                    </button>
                    {evidenceOpen ? (
                      <div id={excerptRegionId} className="mt-2 space-y-2" data-testid={`claim-evidence-excerpts-${claim.id}`}>
                        {claim.evidenceExcerpts.map((excerpt) => (
                          <blockquote key={excerpt.id} className="rounded-[6px] border-l-2 border-primary bg-panel px-3 py-2">
                            <p className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-primary">
                              {excerpt.title}
                            </p>
                            <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                              {excerpt.text}
                            </p>
                          </blockquote>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="border-t border-hairline pt-3">
                    <label htmlFor={`claim-notes-input-${claim.id}`} className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <LockKeyhole className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Private prep notes
                    </label>
                    <textarea
                      id={`claim-notes-input-${claim.id}`}
                      name={`claimNotes-${claim.id}`}
                      data-testid={`claim-prep-notes-${claim.id}`}
                      value={notes[claim.id] ?? ""}
                      onChange={(event) => handleNoteChange(claim, event.target.value)}
                      rows={3}
                      placeholder="Write private reminders for how you will explain this claim."
                      className="mt-2 min-h-[84px] w-full resize-y rounded-[6px] border border-control/70 bg-panel px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Saved only in this workspace owner&apos;s browser storage.
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div data-testid="claim-questions-empty" className="rounded-[8px] border border-dashed border-hairline bg-inset p-4 text-sm text-text-secondary">
            {selectedOption?.kind === "submitted"
              ? "No verified excerpts were saved with these claims. Older revisions may have citation IDs only. Choose a draft to practice with current evidence."
              : "No verifiable cited claims were found in this draft."}
          </div>
        )
      ) : null}

      {noteSaveError ? (
        <p data-testid="claim-notes-save-error" className="text-xs text-status-danger">
          {noteSaveError}
        </p>
      ) : null}
    </section>
  );
}
