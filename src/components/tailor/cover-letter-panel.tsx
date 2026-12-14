"use client";

import { fetchWithUsage, UsageLimitError } from "@/lib/ai/usage";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useState } from "react";
import {
  FileText,
  Sparkles,
  Loader2,
  Copy,
  Check,
  Download,
  Save,
  AlertTriangle,
  CheckCircle2,
  FileCode2,
} from "lucide-react";
import { CoverLetterResponseSchema, type CoverLetterResponse } from "@/lib/ai/cover-letter-schema";
import { buildCoverLetterTemplate, type LetterEvidence } from "@/lib/ai/cover-letter-template";
import { coverLetterFailure, isCoverLetterFailureKind } from "@/lib/ai/cover-letter-failure";
import { subscribeAiChanges } from "@/lib/ai/client-changes";
import { resolveClientProviderConfig } from "@/lib/byok-vault";
import { getDemoContextFromBrowser } from "@/lib/demo-client";
import { fetchDemoConfig } from "@/components/auth/session-user";
import { downloadBlob } from "@/lib/utils";
import { extractCandidateNameFromTypst, replacePlaceholderSignature } from "@/lib/export/resume-text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useRovingTablist } from "@/lib/hooks/use-roving-tablist";
import {
  resolveWritingPreferences,
  WRITING_PREFERENCES_CHANGED_EVENT,
} from "@/lib/ai/writing-preferences";
import { WritingPreferencesOverride } from "@/components/ai/writing-preferences-override";

interface CoverLetterPanelProps {
  jobId: string;
  evidence?: LetterEvidence[];
  variantId?: string;
  company?: string;
  roleTitle?: string;
  rawDescription: string;
  extractedRequirements?: Record<string, unknown>;
  activeRoleProfile?: string;
  candidateName?: string;
  masterTypstSource?: string;
  draftCoverLetter?: CoverLetterResponse | null;
  onDraftCoverLetterChange?: (draft: CoverLetterResponse | null) => void;
}

function resolveSignatureName(fullMarkdown: string, fallbackName?: string | null): string {
  const parsed = fullMarkdown.match(/Sincerely,\s*\n([^\n]+)/i)?.[1]?.trim();
  if (parsed && parsed.toLowerCase() !== "candidate") return parsed;
  const cleanFallback = fallbackName?.trim();
  if (cleanFallback && cleanFallback.toLowerCase() !== "candidate") return cleanFallback;
  return parsed || "Candidate";
}

export function CoverLetterPanel({
  jobId,
  evidence = [],
  variantId,
  company,
  roleTitle,
  rawDescription,
  extractedRequirements,
  activeRoleProfile = "Full-stack",
  candidateName,
  masterTypstSource,
  draftCoverLetter,
  onDraftCoverLetterChange,
}: CoverLetterPanelProps) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingDraft, setIsLoadingDraft] = useState(true);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [cancelledGeneration, setCancelledGeneration] = useState(false);
  const [manualDraft, setManualDraft] = useState<string | null>(null);
  const [internalCoverLetter, setInternalCoverLetter] = useState<CoverLetterResponse | null>(null);
  const coverLetter = draftCoverLetter !== undefined ? draftCoverLetter : internalCoverLetter;
  const setCoverLetter = onDraftCoverLetterChange ?? setInternalCoverLetter;
  const [activeFormat, setActiveFormat] = useState<"markdown" | "text">("markdown");
  const { tablistRef: formatTablistRef, getTabProps: getFormatTabProps } = useRovingTablist(
    activeFormat === "markdown" ? 0 : 1
  );
  const generateAbortRef = React.useRef<AbortController | null>(null);
  const saveAbortRef = React.useRef<AbortController | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const isGuestJob = jobId.startsWith("guest-job-");
  const activeWritingDocumentId = variantId
    ? `variant:${variantId}`
    : jobId
      ? `job:${jobId}`
      : "local-draft";
  const [demoMode, setDemoMode] = useState(false);
  const [resolvedCandidateName, setResolvedCandidateName] = useState<string | null>(() => {
    const provided = candidateName?.trim();
    if (provided && provided.toLowerCase() !== "candidate") return provided;
    return extractCandidateNameFromTypst(masterTypstSource);
  });
  const [pendingRegenerateJob, setPendingRegenerateJob] = useState<{
    jobId: string;
    label: string;
    mode: "template" | "ai";
  } | null>(null);
  const prevJobIdRef = React.useRef<string | undefined>(jobId);
  const draftCoverLetterRef = React.useRef(draftCoverLetter);
  draftCoverLetterRef.current = draftCoverLetter;
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Task 8.6: Load existing cover letter draft for jobId on mount or job switch
  React.useEffect(() => {
    setManualDraft(null);
    setIsSaving(false);
    setCancelledGeneration(false);
    setPendingRegenerateJob(null);
    setGenerateError(null);
    setIsGenerating(false);
    setIsLoadingDraft(true);
    setSaveSuccess(false);
    const jobChanged = prevJobIdRef.current !== jobId;
    if (jobChanged) setCoverLetter(null);
    prevJobIdRef.current = jobId;
    if (!jobId) return;
    let cancelled = false;

    async function loadExistingDraft() {
      try {
        const config = await fetchDemoConfig();
        if (cancelled) return;
        setDemoMode(config.demoMode === true);
        if (isGuestJob && !config.demoMode) {
          const jobs = JSON.parse(workspaceStorage.getItem("resumeforge_guest_jobs") ?? "[]");
          const job = Array.isArray(jobs) ? jobs.find(row => row?.id === jobId) : null;
          const draft = CoverLetterResponseSchema.safeParse(job?.coverLetterDraft);
          if (draft.success && (jobChanged || !draftCoverLetterRef.current)) setCoverLetter(draft.data);
          return;
        }
        if (config.demoMode) {
          const demoCtx = getDemoContextFromBrowser();
          const demoName = extractCandidateNameFromTypst(demoCtx?.masterTypst);
          if (demoName) setResolvedCandidateName(demoName);
        } else if (!candidateName?.trim() || candidateName.trim().toLowerCase() === "candidate") {
          const fromProp = extractCandidateNameFromTypst(masterTypstSource);
          if (fromProp) {
            setResolvedCandidateName(fromProp);
          } else {
            try {
              const resumesRes = await fetch("/api/resumes");
              if (!cancelled && resumesRes.ok) {
                const resumesJson = await resumesRes.json();
                const resumes = Array.isArray(resumesJson?.data) ? resumesJson.data : [];
                const master = resumes.find((r: { isMaster?: boolean }) => r?.isMaster) ?? resumes[0];
                const extracted = extractCandidateNameFromTypst(master?.typstSource);
                if (!cancelled && extracted) setResolvedCandidateName(extracted);
              }
            } catch {
              // Non-fatal
            }
          }
        }
        if (cancelled || (!jobChanged && draftCoverLetterRef.current)) return;
        if (config.demoMode) {
          const local = workspaceStorage.getItem(`resumeforge_demo_cover_letter_${jobId}`);
          if (local) {
            const draft = CoverLetterResponseSchema.safeParse(JSON.parse(local));
            if (draft.success) setCoverLetter(draft.data);
          } else if (jobChanged) {
            setCoverLetter(null);
          }
          return;
        }
        const res = await fetch(`/api/cover-letters?jobId=${jobId}`);
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.success && Array.isArray(json.data) && json.data.length > 0) {
          const draft = json.data[0];
          setCoverLetter({
            title: draft.title,
            salutation: draft.salutation || "Dear Hiring Team,",
            openingParagraph: draft.openingParagraph,
            bodyParagraphs: Array.isArray(draft.bodyParagraphs) ? draft.bodyParagraphs : [],
            closingParagraph: draft.closingParagraph,
            fullMarkdown: draft.fullMarkdown ?? draft.proseMarkdown ?? "",
            evidenceCitations: Array.isArray(draft.evidenceCitations) ? draft.evidenceCitations : [],
            gapsAddressed: [],
          });
        } else if (jobChanged) {
          setCoverLetter(null);
        }
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) setIsLoadingDraft(false);
      }
    }
    void loadExistingDraft();
    return () => {
      cancelled = true;
      generateAbortRef.current?.abort();
      generateAbortRef.current = null;
      saveAbortRef.current?.abort();
      saveAbortRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, isGuestJob]);

  const cancelGeneration = () => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    setIsGenerating(false);
    setCancelledGeneration(true);
  };

  const invalidateGeneration = React.useCallback(() => {
    if (!generateAbortRef.current) return;
    generateAbortRef.current.abort();
    generateAbortRef.current = null;
    setIsGenerating(false);
    setGenerateError("The job, résumé, evidence or AI settings changed. Review the current inputs before generating again.");
  }, []);
  React.useEffect(() => subscribeAiChanges(invalidateGeneration), [invalidateGeneration]);
  React.useEffect(() => {
    window.addEventListener(WRITING_PREFERENCES_CHANGED_EVENT, invalidateGeneration);
    return () => window.removeEventListener(WRITING_PREFERENCES_CHANGED_EVENT, invalidateGeneration);
  }, [invalidateGeneration]);
  React.useLayoutEffect(invalidateGeneration, [
    invalidateGeneration, jobId, variantId, company, roleTitle, rawDescription, activeRoleProfile, masterTypstSource,
  ]);

  const performGenerateCoverLetter = async (mode: "template" | "ai") => {
    if (generateAbortRef.current || isLoadingDraft) return;
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerating(true);
    setCancelledGeneration(false);
    setGenerateError(null);
    setSaveSuccess(false);

    try {
      const demoContext = demoMode ? getDemoContextFromBrowser() : undefined;
      if (demoMode && !demoContext) {
        setManualDraft(previous => previous ?? "");
        setGenerateError("Add a local resume and verified evidence before generating a cover letter.");
        return;
      }

      const effectiveCandidateName =
        resolvedCandidateName ||
        extractCandidateNameFromTypst(demoContext?.masterTypst || masterTypstSource);
      if (effectiveCandidateName && !resolvedCandidateName) {
        setResolvedCandidateName(effectiveCandidateName);
      }

      if (mode === "template") {
        const draft = buildCoverLetterTemplate({
          evidence: demoContext?.evidenceItems ?? evidence,
          company, roleTitle, candidateName: effectiveCandidateName,
          requirements: extractedRequirements,
        });
        if (!draft) {
          setManualDraft(previous => previous ?? "");
          setGenerateError("Add a verified summary in the Evidence Bank to draft without AI.");
          return;
        }
        if (demoMode) workspaceStorage.setItem(`resumeforge_demo_cover_letter_${jobId}`, JSON.stringify(draft));
        if (isGuestJob && !demoMode) {
          // Keep the draft with its posting so removing the posting clears both.
          const jobs = JSON.parse(workspaceStorage.getItem("resumeforge_guest_jobs") ?? "[]");
          const job = Array.isArray(jobs) ? jobs.find(row => row?.id === jobId) : null;
          if (!job) {
            setGenerateError("Save the job in this browser before drafting a letter.");
            return;
          }
          job.coverLetterDraft = draft;
          workspaceStorage.setItem("resumeforge_guest_jobs", JSON.stringify(jobs));
        }
        setCoverLetter(draft);
        return;
      }

      const providerConfig = await resolveClientProviderConfig();
      if (controller.signal.aborted) return;
      if (!providerConfig) {
        setGenerateError("Choose Draft without AI or connect an AI provider in Settings.");
        return;
      }

      const res = await fetchWithUsage(providerConfig, demoMode ? "/api/demo/generate-cover-letter" : "/api/ai/generate-cover-letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          jobId,
          variantId,
          company: company || "Target Company",
          roleTitle: roleTitle || "Target Position",
          rawDescription,
          extractedRequirements: extractedRequirements || undefined,
          activeRoleProfile,
          ...(effectiveCandidateName ? { candidateName: effectiveCandidateName } : {}),
          providerConfig,
          writingPreferences: resolveWritingPreferences(activeWritingDocumentId).preferences,
          ...(demoMode ? { masterTypst: demoContext?.masterTypst, evidenceItems: demoContext?.evidenceItems } : {}),
        }),
      });

      const json = await res.json().catch(() => null);
      if (controller.signal.aborted) return;

      if (!res.ok || !json?.success) {
        const kind = isCoverLetterFailureKind(json?.failureKind) ? json.failureKind :
          res.status === 429 ? "rate_limit" : res.status === 401 || res.status === 403 ? "configuration" :
          res.status === 504 || res.status === 408 ? "connectivity" : res.status >= 500 ? "service" : "validation";
        if (kind === "evidence") setManualDraft(previous => previous ?? "");
        setGenerateError(coverLetterFailure(kind).error);
        return;
      }

      const result = CoverLetterResponseSchema.safeParse(json.data);
      if (!result.success) {
        setGenerateError(coverLetterFailure("validation").error);
        return;
      }
      const generatedDraft: CoverLetterResponse = {
        ...result.data,
        fullMarkdown: replacePlaceholderSignature(result.data.fullMarkdown, effectiveCandidateName),
      };
      if (demoMode) workspaceStorage.setItem(`resumeforge_demo_cover_letter_${jobId}`, JSON.stringify(generatedDraft));
      setCoverLetter(generatedDraft);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
      setGenerateError(err instanceof UsageLimitError ? err.message
        : mode === "template" ? "Could not prepare the local draft. Check browser storage or write your own letter."
        : coverLetterFailure("connectivity").error);
      if (mode === "template") setManualDraft(previous => previous ?? "");
    } finally {
      if (!controller.signal.aborted) {
        generateAbortRef.current = null;
        setIsGenerating(false);
      }
    }
  };

  const handleGenerateCoverLetter = (mode: "template" | "ai") => {
    if (coverLetter) {
      const targetName =
        roleTitle || company
          ? `${roleTitle || "this role"}${company ? ` at ${company}` : ""}`
          : "this job";
      setPendingRegenerateJob({ jobId, label: targetName, mode });
      return;
    }
    void performGenerateCoverLetter(mode);
  };

  const getFullContent = () => {
    if (!coverLetter) return "";
    if (activeFormat === "markdown") {
      return replacePlaceholderSignature(coverLetter.fullMarkdown, resolvedCandidateName);
    }

    const name = resolveSignatureName(coverLetter.fullMarkdown, resolvedCandidateName);

    return `${coverLetter.salutation}\n\n${coverLetter.openingParagraph}\n\n${coverLetter.bodyParagraphs.join(
      "\n\n"
    )}\n\n${coverLetter.closingParagraph}\n\nSincerely,\n${name}`;
  };

  const handleCopy = async () => {
    const textToCopy = getFullContent();
    if (!textToCopy) return;

    setActionError(null);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setActionError(
        err instanceof Error && err.message
          ? `Could not copy to clipboard: ${err.message}`
          : "Could not copy cover letter to clipboard."
      );
    }
  };

  const handleDownload = () => {
    const content = getFullContent();
    if (!content) return;

    const ext = activeFormat === "markdown" ? "md" : "txt";
    const filename = `Cover_Letter_${(company || "Company").replace(/\s+/g, "_")}.${ext}`;

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, filename);
  };

  const handleSaveToDatabase = async () => {
    if (!coverLetter || saveAbortRef.current) return;
    const controller = new AbortController();
    saveAbortRef.current = controller;

    setIsSaving(true);
    setSaveSuccess(false);
    setActionError(null);

    try {
      const res = await fetch("/api/cover-letters", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          variantId: variantId || undefined,
          title: coverLetter.title || `Cover Letter — ${company || "Target Company"}`,
          salutation: coverLetter.salutation,
          openingParagraph: coverLetter.openingParagraph,
          bodyParagraphs: coverLetter.bodyParagraphs,
          closingParagraph: coverLetter.closingParagraph,
          fullMarkdown: replacePlaceholderSignature(coverLetter.fullMarkdown, resolvedCandidateName),
          evidenceCitations: coverLetter.evidenceCitations,
          status: "DRAFT",
        }),
      });

      if (controller.signal.aborted) return;
      if (res.ok) {
        setGenerateError(null);
        setSaveSuccess(true);
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        setActionError("Could not save this cover letter. Your draft is still here. Try again.");
      }
    } catch {
      if (!controller.signal.aborted) setActionError("Could not save this cover letter. Check your connection and retry.");
    } finally {
      if (saveAbortRef.current === controller) {
        saveAbortRef.current = null;
        setIsSaving(false);
      }
    }
  };

  return (
    <div
      className="bg-panel border border-hairline rounded-xl p-5 space-y-5"
      data-testid="cover-letter-panel"
    >
      {/* Top Banner Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <FileText className="h-5 w-5 text-signal" />
            Tailored Cover Letter Generator
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-signal/15 text-status-success-soft border border-signal/35">
              Evidence Grounded
            </span>
          </h3>
          <p className="text-sm text-muted-foreground">
            Draft without AI uses up to two verified summaries as written. Review the wording and signature before sending.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleGenerateCoverLetter("template")}
            disabled={isLoadingDraft || isGenerating || isSaving}
            data-testid="draft-without-ai-btn"
            className="px-4 py-2.5 rounded-lg border border-control bg-elevated text-foreground text-xs font-semibold hover:bg-control/30 disabled:opacity-50"
          >
            Draft without AI
          </button>
          {isGuestJob && !demoMode ? (
            <p className="self-center text-sm text-muted-foreground">AI drafting requires a job saved to your account.</p>
          ) : <button
            type="button"
            onClick={() => handleGenerateCoverLetter("ai")}
            disabled={isLoadingDraft || isGenerating || isSaving}
            data-testid="generate-cover-letter-btn"
            className="px-4 py-2.5 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-semibold text-xs rounded-lg flex items-center justify-center gap-2 shadow-lg shadow-primary/20 transition shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating Cover Letter...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {coverLetter ? "Regenerate with AI" : "Generate with AI"}
              </>
            )}
          </button>}
          {isGenerating && (
            <button type="button" data-testid="cancel-letter-generation" onClick={cancelGeneration}
              className="min-h-11 px-3 text-sm font-semibold text-foreground hover:underline">
              Cancel generation
            </button>
          )}
        </div>
      </div>

      {/* Action Error state (save / copy) */}
      {actionError && (
        <div
          role="alert"
          data-testid="cover-letter-action-error"
          className="p-3 bg-status-danger/10 border border-status-danger/30 rounded-xl flex items-center justify-between gap-3 text-xs text-status-danger"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-status-danger mt-0.5" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss cover letter error"
            className="text-xs underline font-medium hover:text-foreground shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {cancelledGeneration && <p role="status" className="text-sm text-text-secondary">
        Generation cancelled. A request already sent may still count toward your provider quota.
      </p>}

      {/* Error state */}
      <WritingPreferencesOverride
        documentId={activeWritingDocumentId}
        documentLabel={roleTitle || company || "this cover letter"}
        compact
      />

      {generateError && (
        <div
          role="alert"
          data-testid="cover-letter-error"
          className="p-4 bg-status-danger/10 border border-status-danger/30 rounded-xl flex items-start gap-3 text-xs text-status-danger"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-status-danger mt-0.5" />
          <div className="space-y-1">
            <span>{generateError}</span>
            {coverLetter && <p>Your current draft is unchanged.</p>}
            {manualDraft === null && !coverLetter && <p>Choose Draft without AI to use your verified summaries.</p>}
          </div>
        </div>
      )}

      {manualDraft !== null && (
        <section className="space-y-3 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label htmlFor="manual-letter" className="font-semibold">Write your own letter</label>
            <a href="/library" target="_blank" rel="noopener noreferrer" data-testid="letter-evidence-link"
              className="text-sm font-semibold text-primary underline underline-offset-4">Add evidence in a new tab</a>
          </div>
          <p id="manual-letter-note" className="text-sm text-text-secondary">
            This text stays in this panel. Download a copy before leaving or switching jobs.
          </p>
          <textarea name="manual-letter" id="manual-letter" data-testid="manual-letter-input" aria-describedby="manual-letter-note"
            className="min-h-52 w-full rounded-md border border-control bg-inset p-3 leading-relaxed text-foreground"
            value={manualDraft} onChange={event => setManualDraft(event.target.value)} />
          <button type="button" disabled={!manualDraft.trim()} className="min-h-11 text-sm font-semibold text-primary disabled:opacity-50"
            onClick={() => downloadBlob(new Blob([manualDraft], { type: "text/plain;charset=utf-8" }), "Cover_Letter.txt")}>
            Download letter (.txt)
          </button>
        </section>
      )}

      {/* Generated Cover Letter Workspace */}
      {coverLetter && (
        <div className="space-y-4" data-testid="cover-letter-workspace">
          {/* Format selector and action toolbar */}
          <div className="bg-inset border border-hairline rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            {/* Format toggle */}
            <div
              ref={formatTablistRef}
              role="tablist"
              aria-label="Cover letter format"
              className="flex items-center gap-1.5"
            >
              <span className="text-xs text-muted-foreground font-medium mr-1">View Format:</span>
              <button
                type="button"
                role="tab"
                aria-selected={activeFormat === "markdown"}
                {...getFormatTabProps(0)}
                onClick={() => setActiveFormat("markdown")}
                data-testid="format-markdown-btn"
                className={`px-3 py-1 rounded-md text-xs font-mono transition flex items-center gap-1.5 ${
                  activeFormat === "markdown"
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "bg-elevated text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                Markdown
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeFormat === "text"}
                {...getFormatTabProps(1)}
                onClick={() => setActiveFormat("text")}
                data-testid="format-text-btn"
                className={`px-3 py-1 rounded-md text-xs font-mono transition flex items-center gap-1.5 ${
                  activeFormat === "text"
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "bg-elevated text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Plain Text
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                data-testid="copy-cover-letter-btn"
                className="px-3 py-1.5 bg-elevated hover:bg-control/30 text-foreground border border-hairline text-xs rounded-md font-medium transition flex items-center gap-1.5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-status-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied!" : "Copy to Clipboard"}
              </button>

              <button
                type="button"
                onClick={handleDownload}
                data-testid="download-cover-letter-btn"
                className="px-3 py-1.5 bg-elevated hover:bg-control/30 text-foreground border border-hairline text-xs rounded-md font-medium transition flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Download ({activeFormat === "markdown" ? ".md" : ".txt"})
              </button>

              {demoMode || isGuestJob ? (
                <span className="px-3 py-1.5 text-xs text-muted-foreground" data-testid="cover-letter-local-only">
                  Saved in this browser
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveToDatabase}
                  disabled={isSaving || isGenerating}
                  data-testid="save-cover-letter-btn"
                  className="px-3 py-1.5 bg-status-success hover:bg-status-success/90 disabled:opacity-50 text-contrast-ink text-xs rounded-md font-semibold transition-colors flex items-center gap-1.5"
                >
                  {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : saveSuccess ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  {saveSuccess ? "Saved to Database!" : "Save Cover Letter"}
                </button>
              )}
            </div>
          </div>

          {/* Evidence Citations Badges */}
          {coverLetter.evidenceCitations && coverLetter.evidenceCitations.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs bg-signal/10 border border-signal/30 rounded-lg p-3">
              <span className="text-status-success-soft font-semibold uppercase text-xs tracking-wider">
                Grounded Evidence Citations ({coverLetter.evidenceCitations.length}):
              </span>
              {coverLetter.evidenceCitations.map((cid) => (
                <span
                  key={cid}
                  data-testid="evidence-citation-badge"
                  className="text-xs font-mono px-2 py-0.5 rounded bg-signal/15 text-status-success-soft border border-signal/35"
                >
                  ✓ {cid}
                </span>
              ))}
            </div>
          )}

          {/* Letter body — markdown shows assembled letter; text shows modular paragraphs */}
          {activeFormat === "markdown" ? (
            <div
              data-testid="cover-letter-markdown-view"
              className="bg-inset border border-hairline rounded-xl p-5 text-sm text-foreground leading-relaxed whitespace-pre-wrap font-sans"
            >
              {replacePlaceholderSignature(coverLetter.fullMarkdown, resolvedCandidateName)}
            </div>
          ) : (
            <div className="space-y-3" data-testid="cover-letter-plain-view">
              <div className="bg-inset border border-hairline rounded-xl p-4 space-y-2">
                <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider">
                  Salutation & Opening Hook
                </span>
                <p className="text-sm text-foreground font-medium">{coverLetter.salutation}</p>
                <p className="text-sm text-text-secondary leading-relaxed font-sans">{coverLetter.openingParagraph}</p>
              </div>

              {coverLetter.bodyParagraphs.map((para, idx) => (
                <div key={idx} className="bg-inset border border-hairline rounded-xl p-4 space-y-2">
                  <span className="text-xs uppercase font-bold text-signal tracking-wider">
                    Body Paragraph {idx + 1}
                  </span>
                  <p className="text-sm text-foreground leading-relaxed font-sans">{para}</p>
                </div>
              ))}

              <div className="bg-inset border border-hairline rounded-xl p-4 space-y-2">
                <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider">
                  Closing Statement
                </span>
                <p className="text-sm text-text-secondary leading-relaxed font-sans">{coverLetter.closingParagraph}</p>
                <p className="text-sm text-muted-foreground font-medium whitespace-pre-line">
                  {`Sincerely,\n${resolveSignatureName(coverLetter.fullMarkdown, resolvedCandidateName)}`}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRegenerateJob)}
        onOpenChange={(open) => {
          if (!open) setPendingRegenerateJob(null);
        }}
        title="Regenerate Cover Letter"
        description={
          pendingRegenerateJob
            ? `Regenerate the cover letter for ${pendingRegenerateJob.label}? ${pendingRegenerateJob.mode === "ai" ? "This sends a full letter request and may incur another provider charge." : "This uses verified summaries without an AI request."} Only a successful draft replaces the current one.`
            : ""
        }
        confirmLabel="Regenerate"
        isConfirming={isGenerating}
        dialogTestId="regenerate-cover-letter-confirm-modal"
        confirmTestId="confirm-regenerate-cover-letter-btn"
        cancelTestId="cancel-regenerate-cover-letter-btn"
        onConfirm={async () => {
          if (!pendingRegenerateJob || pendingRegenerateJob.jobId !== jobId) {
            setPendingRegenerateJob(null);
            return;
          }
          setPendingRegenerateJob(null);
          await performGenerateCoverLetter(pendingRegenerateJob.mode);
        }}
      />
    </div>
  );
}
