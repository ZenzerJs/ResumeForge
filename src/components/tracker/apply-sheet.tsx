"use client";

import { fetchWithUsage } from "@/lib/ai/usage";

import { useServerReview } from "@/components/ai/server-review";
import { ClaimSources } from "@/components/ai/claim-sources";

import { workspaceStorage } from "@/lib/workspace-storage";

import React, { useState, useEffect } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Briefcase,
  ShieldCheck,
  Download,
  ExternalLink,
  FileText,
  Sparkles,
  CheckCircle2,
  BarChart3,
  Loader2,
  AlertCircle,
  Package,
} from "lucide-react";
import { GuardrailFeedback } from "@/components/ui/guardrail-feedback";
import { GuardrailResult } from "@/lib/guardrail/types";
import { checkGuardrail } from "@/lib/guardrail/check";
import { assertCanExport, GuardrailBlockError } from "@/lib/guardrail/policy";
import { assertCanApplyPatches, markDocumentAsPatched } from "@/lib/guardrail/policy";
import { applyPatchProposals } from "@/lib/ai/patch-application";
import type { PatchProposal } from "@/lib/ai/patch-schema";
import { evaluateAtsScore } from "@/lib/ats-evaluator/evaluator";
import { AtsEvaluationResult } from "@/lib/ats-evaluator/types";
import { generateAtsDocx } from "@/lib/export/docx";
import { computeSha256, generateApplicationPackageZip } from "@/lib/export/zip";
import { ApplicationTimeline } from "@/components/tracker/application-timeline";
import { recordClientApplicationEvent } from "@/lib/applications/event-history-client";
import type { ApplicationEventSnapshotRef } from "@/lib/applications/event-history";
import { useApplicationChecks } from "./use-application-checks";
import { isSafeHref } from "@/lib/security/safe-url";
import { ResumeFacts } from "@/lib/facts/types";
import { resolveClientProviderConfig } from "@/lib/byok-vault";
import { getDemoContextFromBrowser } from "@/lib/demo-client";
import type { Gap } from "@/lib/ai/patch-schema";
import { fetchDemoConfig } from "@/components/auth/session-user";
import { useResumeExport } from "@/components/use-resume-export";
import { readApiResponse, parseApiError } from "@/lib/api-error";
import { parseJobDescription } from "@/lib/jd-parser/parser";

export interface TrackerJobItem {
  missingProof?: string[];
  id: string;
  company: string;
  roleTitle: string;
  jobUrl?: string | null;
  status: string;
  variants?: { id: string; variantTitle: string }[];
  appliedVariantId?: string | null;
  source?: string;
  location?: string | null;
  salarySnippet?: string | null;
  rawDescription?: string | null;
  requirements?: {
    requiredSkills: string[];
    preferredSkills: string[];
    domainTerms: string[];
  } | null;
}

export interface ApplicationConfirmationUpdate {
  status: "APPLIED";
  appliedAt: string;
  variantId: string | null;
  updatedAt: string;
}

interface ApplySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: TrackerJobItem | null;
  masterTypst?: string;
  masterFacts?: ResumeFacts | null;
  onVariantChange?: (jobId: string, variantId: string | null) => void;
  onApplicationConfirmed?: (jobId: string, update: ApplicationConfirmationUpdate) => void;
}

type ApplyStep = "load" | "tailor" | "guardrail" | "score" | "export";
type PatchReviewDecision = "pending" | "accepted" | "rejected";

function citationReferences(accepted: PatchProposal[]) {
  return accepted.flatMap(patch => patch.citations?.length
    ? patch.citations.map(citation => JSON.stringify([citation.evidenceId ?? null, citation.bulletId ?? null]))
    : patch.evidenceIds);
}

export function selectAcceptedPatchProposals(
  proposals: PatchProposal[],
  decisions: Record<string, PatchReviewDecision>
): PatchProposal[] {
  return proposals.filter((proposal) => decisions[proposal.id] === "accepted");
}

export function ApplySheetPatchCard({
  patch,
  decision,
  onAccept,
  onReject,
}: {
  patch: PatchProposal;
  decision: PatchReviewDecision;
  onAccept: () => void;
  onReject: () => void;
}) {
  return (
    <article data-testid={`apply-sheet-patch-${patch.id}`} className="rounded-lg border border-hairline bg-inset p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{patch.operation.replace(/_/g, " ")} · {patch.targetSection}</span>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={decision === "accepted" ? "default" : "outline"} onClick={onAccept} data-testid={`apply-sheet-accept-${patch.id}`}>Accept</Button>
          <Button type="button" size="sm" variant={decision === "rejected" ? "destructive" : "outline"} onClick={onReject} data-testid={`apply-sheet-reject-${patch.id}`}>Reject</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs font-mono whitespace-pre-wrap">
        <div className="rounded bg-status-danger/10 p-2 text-text-secondary"><span className="mb-1 block text-xs uppercase text-muted-foreground">Before</span>{patch.before || "(empty)"}</div>
        <div className="rounded bg-status-success/15 p-2 text-status-success-soft"><span className="mb-1 block text-xs uppercase text-muted-foreground">After</span>{patch.after || "(empty)"}</div>
      </div>
      <ClaimSources review={patch.claimReview} />
      <p className="text-sm text-muted-foreground">{patch.rationale}</p>
    </article>
  );
}

export function ApplySheet({
  open,
  onOpenChange,
  job,
  masterTypst = "",
  masterFacts,
  onVariantChange,
  onApplicationConfirmed,
}: ApplySheetProps) {
  const [currentStep, setCurrentStep] = useState<ApplyStep>("load");
  const [isProcessing, setIsProcessing] = useState(false);
  const [guardrailResult, setGuardrailResult] = useState<GuardrailResult | null>(null);
  const [atsScore, setAtsScore] = useState<AtsEvaluationResult | null>(null);
  const [tailoredTypst, setTailoredTypst] = useState<string>(masterTypst);
  const [appliedPatchCount, setAppliedPatchCount] = useState<number>(0);
  const [includedPosting, setIncludedPosting] = useState<string | null>(null);
  const [appliedReferences, setAppliedReferences] = useState<string[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExportSnapshot, setLastExportSnapshot] = useState<ApplicationEventSnapshotRef | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const submissionTime = React.useRef<string | null>(null);
  const [isConfirmingSubmission, setIsConfirmingSubmission] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(job?.appliedVariantId ?? null);
  const [patchBatch, setPatchBatch] = useState<{ batchId: string; revisionToken: string; baseTypstSource: string; jobId: string } | null>(null);
  const [demoLocalPatches, setDemoLocalPatches] = useState(false);
  const [demoPatchBaseSource, setDemoPatchBaseSource] = useState<string | null>(null);
  const [pendingPatches, setPendingPatches] = useState<PatchProposal[]>([]);
  const [patchGaps, setPatchGaps] = useState<Gap[]>([]);
  const [tailoringNotice, setTailoringNotice] = useState<string | null>(null);
  const [patchDecisions, setPatchDecisions] = useState<Record<string, PatchReviewDecision>>({});
  const [acknowledgedSkills, setAcknowledgedSkills] = useState<string[]>([]);
  const [skillsNeedingAck, setSkillsNeedingAck] = useState<string[]>([]);

  const sheetInitializationRef = React.useRef<{ jobId: string; masterTypst: string } | null>(null);

  useEffect(() => {
    if (!open || !job) {
      sheetInitializationRef.current = null;
      return;
    }
    if (
      sheetInitializationRef.current?.jobId === job.id &&
      sheetInitializationRef.current.masterTypst === masterTypst
    ) return;
    sheetInitializationRef.current = { jobId: job.id, masterTypst };

    setCurrentStep("load");
    setTailoredTypst(masterTypst);
    setAppliedPatchCount(0);
    setIncludedPosting(null);
    setAppliedReferences([]);
    setGuardrailResult(null);
    setAtsScore(null);
    setExportError(null);
    setLastExportSnapshot(null);
    setSubmissionMessage(null);
    setVariantError(null);
    setPatchBatch(null);
    setDemoLocalPatches(false);
    setDemoPatchBaseSource(null);
    setPendingPatches([]);
    setPatchGaps([]);
    setTailoringNotice(null);
    setPatchDecisions({});
    setAcknowledgedSkills([]);
    setSkillsNeedingAck([]);
    setSelectedVariantId(job.appliedVariantId ?? null);

    if (!masterTypst) {
      let cancelled = false;
      (async () => {
        try {
          const demoConfig = await fetchDemoConfig();
          if (cancelled) return;
          if (!demoConfig?.demoMode) {
            const res = await fetch("/api/resumes");
            const { ok, data: json } = await readApiResponse<{
              success?: boolean;
              data?: { isMaster?: boolean; typstSource?: string }[];
            }>(res);
            if (!cancelled && ok && json?.success && Array.isArray(json.data) && json.data.length > 0) {
              const master = json.data.find((r) => r.isMaster) || json.data[0];
              if (master?.typstSource) {
                setTailoredTypst(master.typstSource);
                return;
              }
            }
          }
        } catch {}
        if (typeof window !== "undefined") {
          const localSource = workspaceStorage.getItem("resumeforge_typst_source");
          if (!cancelled && localSource) {
            setTailoredTypst(localSource);
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [open, job, masterTypst]);

  const workingTypst = tailoredTypst || masterTypst;
  const checks = useApplicationChecks(open, job?.id ?? "", job?.company ?? "", workingTypst, job?.missingProof ?? []);
  const postingText = includedPosting === job?.rawDescription ? includedPosting : null;
  const jobMetadata = JSON.stringify([job?.roleTitle, job?.location, job?.salarySnippet, job?.requirements]);
  const packageRevision = React.useMemo(() => ({
    documents: checks.revision, postingText, appliedReferences, jobMetadata, selectedVariantId, atsScore, masterTypst,
  }), [checks.revision, postingText, appliedReferences, jobMetadata, selectedVariantId, atsScore, masterTypst]);
  const { nameFields, exportName, versionLabel, filenames, saveExport } = useResumeExport({
    source: workingTypst, documentKey: job?.id, company: job?.company, roleTitle: job?.roleTitle,
    suggest: open && !!guardrailResult, unavailable: !open || checks.blocked, packageRevision, active: open,
  });

  // A change and subsequent undo must still invalidate an in-flight export.
  const exportRevision = React.useMemo(() => ({ packageRevision, exportName, versionLabel, blocked: checks.blocked }),
    [packageRevision, exportName, versionLabel, checks.blocked]);
  const activeRevision = React.useRef<typeof exportRevision | null>(null);
  React.useLayoutEffect(() => {
    activeRevision.current = exportRevision;
    submissionTime.current = null;
    setLastExportSnapshot(null);
    setSubmissionMessage(null);
    setIsExporting(false);
    setIsConfirmingSubmission(false);
    return () => { activeRevision.current = null; };
  }, [exportRevision]);
  const isCurrent = () => activeRevision.current === exportRevision;

  const privacy = useServerReview();
  const patchInputRevision = React.useRef(0);
  React.useLayoutEffect(() => {
    patchInputRevision.current++;
  }, [open, job, workingTypst]);

  if (!job) return null;

  const handleVariantSelectChange = async (variantId: string | null) => {
    setVariantError(null);
    const prevVariant = selectedVariantId;
    setSelectedVariantId(variantId);

    if (onVariantChange) {
      try {
        await Promise.resolve(onVariantChange(job.id, variantId));
      } catch {
        setSelectedVariantId(prevVariant);
        setVariantError("Failed to update sent variant.");
      }
      return;
    }
    try {
      const demoConfig = await fetchDemoConfig();
      const isLocalJob =
        demoConfig?.demoMode === true ||
        job.id.startsWith("guest-job-") ||
        job.id.startsWith("demo-sample-");
      if (isLocalJob) {
        try {
          const raw = workspaceStorage.getItem("resumeforge_guest_jobs");
          const parsed = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) {
            const updated = parsed.map((item) =>
              item && item.id === job.id ? { ...item, appliedVariantId: variantId } : item
            );
            workspaceStorage.setItem("resumeforge_guest_jobs", JSON.stringify(updated));
          }
        } catch {}
        return;
      }

      const res = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId }),
      });
      if (!res.ok) {
        const msg = await parseApiError(res, "Failed to update sent variant.");
        setSelectedVariantId(prevVariant);
        setVariantError(msg);
      }
    } catch {
      setSelectedVariantId(prevVariant);
      setVariantError("Network error updating sent variant.");
    }
  };

  const handleStartTailoring = async (localOnly = false) => {
    const inputRevision = patchInputRevision.current;
    if (localOnly && (patchBatch || demoLocalPatches)) return;
    setIsProcessing(true);
    setCurrentStep("tailor");
    setExportError(null);

    try {
      let workingTypst = tailoredTypst || masterTypst;
      if (!workingTypst && typeof window !== "undefined") {
        workingTypst = workspaceStorage.getItem("resumeforge_typst_source") || "";
      }
      if (demoLocalPatches) {
        const baseSource = demoPatchBaseSource;
        if (!baseSource || workingTypst !== baseSource || workspaceStorage.getItem("resumeforge_typst_source") !== baseSource) {
          throw new Error("The browser draft changed after these patches were generated. Generate patches again to protect your edits.");
        }
        const acceptedPatches = selectAcceptedPatchProposals(pendingPatches, patchDecisions);
        if (acceptedPatches.length === 0) throw new Error("Accept at least one patch before applying the local variant.");
        const reconstructed = applyPatchProposals(baseSource, acceptedPatches);
        const acceptedIds = acceptedPatches.map((patch) => patch.id);
        if (new Set(acceptedIds).size !== acceptedIds.length || reconstructed.appliedIds.length !== acceptedIds.length || acceptedIds.some((id) => !reconstructed.appliedIds.includes(id))) {
          throw new Error("The local proposal set changed. Generate patches again before applying.");
        }
        const rawFacts = workspaceStorage.getItem("resumeforge_demo_master_facts");
        const facts = rawFacts ? JSON.parse(rawFacts) as ResumeFacts : null;
        if (!facts) throw new Error("Freeze a local master resume before applying patches.");
        const unacknowledged = checkGuardrail(baseSource, facts, { patches: acceptedPatches }).violations
          .filter((violation) => violation.kind === "skill" && typeof violation.actual === "string")
          .map((violation) => violation.actual as string);
        setSkillsNeedingAck(Array.from(new Set(unacknowledged)));
        if (unacknowledged.some((skill) => !acknowledgedSkills.includes(skill))) {
          throw new Error("Acknowledge each unverified skill below before applying these patches.");
        }
        assertCanApplyPatches(baseSource, facts, acceptedPatches, { acknowledgedSkills });
        assertCanApplyPatches(reconstructed.typstSource, facts, acceptedPatches, { acknowledgedSkills });
        const localContent = markDocumentAsPatched(reconstructed.typstSource);
        const { compileTypstToSvg } = await import("@/lib/typst/compiler");
        const compiled = await compileTypstToSvg(localContent);
        if (!compiled.success) throw new Error("The local resume does not compile. Review the generated patches.");
        workspaceStorage.setItem("resumeforge_typst_source", localContent);
        workingTypst = localContent;
        setTailoredTypst(localContent);
        setAppliedPatchCount(acceptedIds.length);
        setAppliedReferences(citationReferences(acceptedPatches));
        setDemoLocalPatches(false);
        setDemoPatchBaseSource(null);
        setPendingPatches([]);
        setPatchDecisions({});
      }
      if (patchBatch) {
        const acceptedPatches = selectAcceptedPatchProposals(pendingPatches, patchDecisions);
        if (acceptedPatches.length === 0) throw new Error("Accept at least one patch before applying the tailored variant.");
        if (workingTypst !== patchBatch.baseTypstSource) {
          throw new Error("The resume changed after these patches were generated. Generate patches again to protect your edits.");
        }
        const reconstructed = applyPatchProposals(patchBatch.baseTypstSource, acceptedPatches);
        const acceptedPatchIds = acceptedPatches.map((patch) => patch.id);
        if (reconstructed.appliedIds.length !== acceptedPatchIds.length || acceptedPatchIds.some((id) => !reconstructed.appliedIds.includes(id))) {
          throw new Error("The server proposal set changed. Generate patches again before applying.");
        }
        if (masterFacts) {
          const unacknowledged = checkGuardrail(workingTypst, masterFacts, { patches: acceptedPatches }).violations
            .filter((violation) => violation.kind === "skill" && typeof violation.actual === "string")
            .map((violation) => violation.actual as string);
          setSkillsNeedingAck(Array.from(new Set(unacknowledged)));
          if (unacknowledged.some((skill) => !acknowledgedSkills.includes(skill))) {
            throw new Error("Acknowledge each unverified skill below before applying these patches.");
          }
          assertCanApplyPatches(workingTypst, masterFacts, acceptedPatches, { acknowledgedSkills });
        }
        const preview = markDocumentAsPatched(reconstructed.typstSource);
        const { compileTypstToSvg } = await import("@/lib/typst/compiler");
        const compiled = await compileTypstToSvg(preview);
        if (!compiled.success) throw new Error("The reconstructed resume does not compile. Review the generated patches.");
        const applyRes = await fetch("/api/ai/apply-patches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId: patchBatch.batchId,
            revisionToken: patchBatch.revisionToken,
            acceptedPatchIds,
            acknowledgedSkills,
            variantTitle: `AI Tailored Variant — ${new Date().toLocaleDateString()}`,
          }),
        });
        const { ok: applyOk, data: applyJson, error: applyError } = await readApiResponse<{
          success?: boolean;
          data?: { typstContent: string };
        }>(applyRes, "Failed to save tailored variant.");
        if (!applyOk || !applyJson?.success || !applyJson.data) {
          throw new Error(applyError || "Failed to save tailored variant.");
        }
        workingTypst = applyJson.data.typstContent;
        setTailoredTypst(workingTypst);
        setAppliedPatchCount(acceptedPatchIds.length);
        setAppliedReferences(citationReferences(acceptedPatches));
        setPatchBatch(null);
        setPendingPatches([]);
        setPatchDecisions({});
      }

      let reqs = job.requirements || {
        requiredSkills: [],
        preferredSkills: [],
        domainTerms: [],
      };

      const demoConfig = localOnly ? null : await fetchDemoConfig();
      const isDemo = demoConfig?.demoMode === true;

      if (
        reqs.requiredSkills.length === 0 &&
        reqs.preferredSkills.length === 0 &&
        job.rawDescription &&
        job.rawDescription.trim().length > 20
      ) {
        if (isDemo || localOnly) {
          const parsed = parseJobDescription(job.rawDescription);
          reqs = {
            requiredSkills: parsed.requiredSkills || [],
            preferredSkills: parsed.preferredSkills || [],
            domainTerms: parsed.domainTerms || [],
          };
        } else {
          try {
            const extRes = await fetch("/api/jobs/extract", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ rawDescription: job.rawDescription }),
            });
            const { ok: extOk, status: extStatus, data: extJson, error: extError } =
              await readApiResponse<{
                success?: boolean;
                data?: {
                  requiredSkills?: string[];
                  preferredSkills?: string[];
                  domainTerms?: string[];
                };
              }>(extRes, "Failed to extract job requirements.");
            if (extStatus === 401) {
              setTailoringNotice(extError || "Sign in to extract job requirements.");
            } else if (extOk && extJson?.success && extJson.data) {
              reqs = {
                requiredSkills: extJson.data.requiredSkills || [],
                preferredSkills: extJson.data.preferredSkills || [],
                domainTerms: extJson.data.domainTerms || [],
              };
            }
          } catch {}
        }
      }

      // Generate a saved proposal batch for signed-in use, or a stateless BYOK
      // proposal set for the browser-local public demo.
      if (!localOnly && !patchBatch && !demoLocalPatches && (reqs.requiredSkills.length > 0 || reqs.preferredSkills.length > 0)) {
        const aiConfig = await resolveClientProviderConfig();
        if (!aiConfig) {
          setTailoringNotice(isDemo
            ? "Add your own provider API key in Settings to generate demo patches. Your key is used for this request only."
            : "Configure an AI provider to generate tailored patches.");
        } else {
          setTailoringNotice(null);
          const demoContext = isDemo ? getDemoContextFromBrowser() : undefined;
          if (isDemo && (!demoContext?.masterTypst || demoContext.masterTypst !== workingTypst || workspaceStorage.getItem("resumeforge_typst_source") !== workingTypst)) {
            throw new Error("The browser resume changed. Reload the demo draft before generating patches.");
          }
          const url = isDemo ? "/api/demo/generate-patches" : "/api/ai/generate-patches";
          const decision = await privacy.review("patches", url, {
            providerConfig: aiConfig,
            jobRequirements: {
              requiredSkills: reqs.requiredSkills,
              preferredSkills: reqs.preferredSkills,
              domainTerms: reqs.domainTerms,
              roleTitle: job.roleTitle || undefined,
              company: job.company || undefined,
            },
            ...(isDemo ? (demoContext || {}) : { jobId: job.id }),
          }, () =>
            open &&
            patchInputRevision.current === inputRevision &&
            (!isDemo || JSON.stringify(getDemoContextFromBrowser()) === JSON.stringify(demoContext))
          );
          if (!decision) {
            setCurrentStep("load");
            return;
          }
          const patchRes = await fetchWithUsage(decision.usage, url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: decision.body,
          });
          const { ok: patchOk, data: patchJson } = await readApiResponse<{
            success?: boolean;
            data?: {
              verified?: PatchProposal[];
              gaps?: Gap[];
              batch?: { batchId: string; revisionToken: string; baseTypstSource: string; jobId: string };
            };
          }>(patchRes, "AI patch generation failed.");
          if (patchOk && patchJson?.success && Array.isArray(patchJson.data?.verified)) {
            const verified = patchJson.data.verified as PatchProposal[];
            setPatchGaps(Array.isArray(patchJson.data.gaps) ? patchJson.data.gaps as Gap[] : []);
            if (verified.length > 0) {
              if (isDemo) {
                if (workingTypst !== demoContext?.masterTypst || workspaceStorage.getItem("resumeforge_typst_source") !== workingTypst) {
                  throw new Error("The browser resume changed during generation. Generate patches again.");
                }
                setDemoLocalPatches(true);
                setDemoPatchBaseSource(workingTypst);
                setPatchBatch(null);
              } else {
                const batch = patchJson.data.batch;
                if (!batch) throw new Error("Save this job before applying a persistent tailored variant.");
                if (workingTypst !== batch.baseTypstSource) throw new Error("The resume changed during generation. Generate patches again.");
                setPatchBatch(batch);
              }
              setPendingPatches(verified);
              setPatchDecisions(Object.fromEntries(verified.map((patch) => [patch.id, "pending"])));
              setSkillsNeedingAck([]);
            }
            if (masterFacts && verified.length > 0) {
              const unacknowledged = checkGuardrail(workingTypst, masterFacts, { patches: patchJson.data.verified }).violations
                .filter((violation) => violation.kind === "skill" && typeof violation.actual === "string")
                .map((violation) => violation.actual as string);
              setSkillsNeedingAck(Array.from(new Set(unacknowledged)));
            }
            if (verified.length > 0) {
              setCurrentStep("tailor");
              return;
            }
          } else {
            throw new Error(patchRes.status === 409
              ? "The patch request changed. Review it again before sending."
              : "Could not generate patches. Please try again.");
          }
        }
      }

      // 1. Guardrail check
      let gResult: GuardrailResult;
      try {
        gResult = assertCanExport(workingTypst, masterFacts);
      } catch (error) {
        if (!(error instanceof GuardrailBlockError)) throw error;
        gResult = error.result;
      }
      setGuardrailResult(gResult);
      setCurrentStep("guardrail");

      // 2. Score evaluation
      const score = evaluateAtsScore(workingTypst, reqs, "Full-stack");
      setAtsScore(score);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Tailoring failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const buildSnapshotRef = async (packageHash: string): Promise<ApplicationEventSnapshotRef> => {
    const sourceHash = (await computeSha256(workingTypst)).slice(0, 16);
    const revisionParts = [
      versionLabel.trim() || null,
      `source:${sourceHash}`,
    ].filter((part): part is string => Boolean(part));
    return {
      ...(selectedVariantId ? { variantId: selectedVariantId } : {}),
      packageHash,
      revision: revisionParts.join(" · ").slice(0, 256),
    };
  };

  const recordExportEvent = async (bytes: Uint8Array) => {
    const packageHash = await computeSha256(bytes);
    const snapshotRef = await buildSnapshotRef(packageHash);
    if (!isCurrent()) return;
    try {
      await recordClientApplicationEvent(job.id, {
        eventType: "exported",
        occurredAt: new Date().toISOString(),
        snapshotRef,
      });
      if (isCurrent()) setLastExportSnapshot(snapshotRef);
    } catch (err) {
      throw new Error(err instanceof Error
        ? `Download completed, but the export could not be added to the application timeline: ${err.message}`
        : "Download completed, but the export could not be added to the application timeline.");
    }
  };

  const handleConfirmSubmission = async () => {
    if (isConfirmingSubmission || isExporting || !isCurrent() || !lastExportSnapshot?.packageHash || checks.blocked || guardrailResult?.hasHardViolations) return;
    setIsConfirmingSubmission(true);
    setExportError(null);
    setSubmissionMessage(null);
    try {
      const snapshotRef = lastExportSnapshot;
      const snapshotIdentity = [snapshotRef.variantId, snapshotRef.packageHash, snapshotRef.revision]
        .filter((part): part is string => Boolean(part))
        .join(":");
      const snapshotFingerprint = (await computeSha256(snapshotIdentity)).slice(0, 24);
      if (!isCurrent()) return;
      submissionTime.current ??= new Date().toISOString();
      const result = await recordClientApplicationEvent(job.id, {
        eventType: "applied",
        occurredAt: submissionTime.current,
        snapshotRef,
        idempotencyKey: `applied-confirmation:${job.id}:${snapshotFingerprint}`.slice(0, 128),
      });
      if (!isCurrent()) return;
      onApplicationConfirmed?.(job.id, {
        status: "APPLIED",
        appliedAt: result.event.occurredAt,
        variantId: result.application?.variantId !== undefined ? result.application.variantId ?? null : selectedVariantId,
        updatedAt: result.application?.updatedAt ? new Date(result.application.updatedAt).toISOString() : new Date().toISOString(),
      });
      setSubmissionMessage(result.replayed
        ? "Submission was already recorded for this snapshot; the timeline was not duplicated."
        : `Submission recorded at ${new Date(result.event.occurredAt).toLocaleString()} with its snapshot reference.`);
    } catch (err) {
      if (isCurrent()) setExportError(err instanceof Error ? err.message : "Failed to confirm submission.");
    } finally {
      if (isCurrent()) setIsConfirmingSubmission(false);
    }
  };

  const handleDownload = async (format: "pdf" | "docx" | "zip") => {
    if (!isCurrent() || isExporting || isConfirmingSubmission) return;
    setIsExporting(true);
    setLastExportSnapshot(null);
    setSubmissionMessage(null);
    submissionTime.current = null;
    try {
      setExportError(null);
      assertCanExport(workingTypst, masterFacts);
      const measurement = checks.requireMeasurement();
      const bytes = format === "pdf" ? measurement.compiledPdf
        : format === "docx" ? await generateAtsDocx(workingTypst, { facts: masterFacts || undefined })
        : await generateApplicationPackageZip({
            ...measurement,
            coverLetter: checks.letter,
            postingText,
            citationReferences: appliedReferences,
            typstSource: workingTypst,
            exportName,
            versionLabel,
            masterFacts: masterFacts || undefined,
            job: {
              company: job.company,
              roleTitle: job.roleTitle,
              location: job.location,
              salarySnippet: job.salarySnippet,
              requirements: job.requirements,
            },
            atsScore: atsScore || undefined,
          });
      if (!isCurrent()) return;
      const type = {
        pdf: "application/pdf", zip: "application/zip",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }[format];
      saveExport(new Blob([new Uint8Array(bytes)], { type }), format);
      await recordExportEvent(bytes);
    } catch (err) {
      if (isCurrent()) setExportError(
        err instanceof Error
          ? err.message
          : "Package creation failed. You can try again or download individual PDF / DOCX files below."
      );
    } finally {
      if (isCurrent()) setIsExporting(false);
    }
  };

  const handleDownloadPdf = () => handleDownload("pdf");
  const handleDownloadDocx = () => handleDownload("docx");
  const handleDownloadZip = () => handleDownload("zip");

  const stepIndex = {
    load: 1,
    tailor: 2,
    guardrail: 3,
    score: 4,
    export: 5,
  }[currentStep];

  const hasHardViolations = Boolean(guardrailResult?.hasHardViolations);
  const downloadDisabled = hasHardViolations || checks.blocked || isExporting || isConfirmingSubmission;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {privacy.dialog}
      <SheetContent
        data-testid="apply-sheet"
        className="w-full sm:max-w-lg bg-panel border-hairline text-foreground p-6 flex flex-col justify-between overflow-y-auto"
      >
        <div className="space-y-5">
          <SheetHeader>
            <div className="flex items-center justify-between pr-8">
              <Badge variant="outline" className="border-status-warning/40 text-status-warning bg-status-warning/15 text-xs">
                One-Click Apply
              </Badge>
              <span className="text-xs text-muted-foreground font-mono">Step {stepIndex} of 5</span>
            </div>
            <SheetTitle className="text-lg font-bold text-foreground flex items-center gap-2 pt-1">
              <Briefcase className="size-4 text-primary" />
              {job.roleTitle}
            </SheetTitle>
            <SheetDescription className="text-xs text-text-secondary font-medium">
              {job.company} {job.location ? `• ${job.location}` : ""}
            </SheetDescription>
          </SheetHeader>
          {(job.variants?.length ?? 0) > 0 && (
            <label className="block text-xs text-muted-foreground">
              Sent variant
              <select
                id={`apply-sheet-variant-${job.id}`}
                name="sentVariantId"
                className="mt-1 w-full rounded border border-hairline bg-inset px-2 py-1.5 text-xs text-foreground"
                value={selectedVariantId ?? ""}
                disabled={isConfirmingSubmission}
                aria-label="Sent variant"
                data-testid="apply-sheet-variant-select"
                onChange={(e) => {
                  void handleVariantSelectChange(e.target.value || null);
                }}
              >
                <option value="">No variant recorded</option>
                {job.variants?.map((variant) => (
                  <option key={variant.id} value={variant.id}>{variant.variantTitle}</option>
                ))}
              </select>
              {variantError && (
                <span className="mt-1 block text-xs text-status-danger" role="alert">{variantError}</span>
              )}
            </label>
          )}

          {checks.checklist}
          <ApplicationTimeline jobId={job.id} compact />
          {job.rawDescription?.trim() && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input id="attach-posting" name="attach-posting" type="checkbox" checked={!!postingText}
                onChange={event => setIncludedPosting(event.target.checked ? job.rawDescription ?? null : null)} />
              Include job posting in ZIP
            </label>
          )}
          <p className="text-xs text-text-secondary">
            ZIP includes résumé files, a job summary, checksums and any letter entered here.
            {appliedReferences.length > 0 && " Accepted evidence references are included as hashes."}
            {" "}The previous ZIP stays in memory until you close this sheet or switch jobs.
          </p>

          {/* Progress Indicator */}
          <div className="space-y-1.5">
            <Progress value={(stepIndex / 5) * 100} className="h-1.5 bg-elevated" />
            <div className="flex justify-between text-xs text-muted-foreground font-mono">
              <span className={stepIndex >= 1 ? "text-primary" : ""}>1. Job</span>
              <span className={stepIndex >= 2 ? "text-primary" : ""}>2. Tailor</span>
              <span className={stepIndex >= 3 ? "text-primary" : ""}>3. Guardrail</span>
              <span className={stepIndex >= 4 ? "text-primary" : ""}>4. Score</span>
              <span className={stepIndex >= 5 ? "text-primary" : ""}>5. Apply</span>
            </div>
          </div>

          {/* Step 1: Job Details & Extracted Requirements */}
          <div className="space-y-3 p-3.5 bg-inset rounded-xl border border-hairline text-xs">
            <h4 className="font-semibold text-foreground flex items-center justify-between">
              <span>Target Role Profile</span>
              {job.salarySnippet && (
                <span className="text-status-success-soft text-xs font-mono">{job.salarySnippet}</span>
              )}
            </h4>

            {job.requirements?.requiredSkills && job.requirements.requiredSkills.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Required Skills:</span>
                <div className="flex flex-wrap gap-1">
                  {job.requirements.requiredSkills.map((s, i) => (
                    <Badge key={i} variant="secondary" className="text-xs bg-elevated text-text-secondary border border-hairline">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 2 & 3: Tailoring & Guardrail Results */}
          {(patchBatch || demoLocalPatches) && pendingPatches.length > 0 && (
            <div className="space-y-3" data-testid="apply-sheet-patch-review">
              <h4 className="text-xs font-semibold text-foreground">Review proposed changes</h4>
              {pendingPatches.map((patch) => (
                <ApplySheetPatchCard
                  key={patch.id}
                  patch={patch}
                  decision={patchDecisions[patch.id] ?? "pending"}
                  onAccept={() => setPatchDecisions((current) => ({ ...current, [patch.id]: "accepted" }))}
                  onReject={() => setPatchDecisions((current) => ({ ...current, [patch.id]: "rejected" }))}
                />
              ))}
            </div>
          )}
          {(patchBatch || demoLocalPatches) && skillsNeedingAck.length > 0 && (
            <div className="space-y-2 rounded-lg border border-status-warning/40 bg-status-warning/15 p-3 text-xs text-status-warning">
              <p className="text-sm">Confirm any unverified skills you have real experience with before applying:</p>
              {skillsNeedingAck.map((skill) => (
                <label key={skill} className="flex items-center gap-2">
                  <input
                    id={`apply-sheet-ack-${skill.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                    name="acknowledgedSkill"
                    type="checkbox"
                    checked={acknowledgedSkills.includes(skill)}
                    onChange={() => setAcknowledgedSkills((current) => current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill])}
                  />
                  I have real experience with {skill}
                </label>
              ))}
            </div>
          )}
          {patchGaps.length > 0 && (
            <div className="space-y-1 rounded-lg border border-status-warning/40 bg-status-warning/15 p-3 text-xs text-status-warning" data-testid="apply-sheet-gaps">
              <p className="font-semibold">Requirements not covered by verified evidence</p>
              {patchGaps.map((gap, index) => (
                <p key={`${gap.requirement}-${index}`} className="text-sm">{gap.requirement}: {gap.recommendation}</p>
              ))}
            </div>
          )}
          {tailoringNotice && <p className="rounded-lg border border-hairline bg-inset p-3 text-sm text-text-secondary" role="status">{tailoringNotice}</p>}
          {guardrailResult && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-text-secondary">Guardrail Audit</h4>
                {appliedPatchCount > 0 && (
                  <Badge variant="outline" className="border-status-success/40 text-status-success-soft bg-status-success/15 text-xs">
                    {appliedPatchCount} AI Patch{appliedPatchCount === 1 ? "" : "es"} Applied
                  </Badge>
                )}
              </div>
              <GuardrailFeedback result={guardrailResult} />
            </div>
          )}

          {/* Step 4: ATS Score */}
          {atsScore && (
            <div className="p-3.5 bg-inset rounded-xl border border-hairline space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <BarChart3 className="size-3.5 text-primary" />
                  ATS Match Score
                </span>
                <Badge
                  variant="outline"
                  className={
                    atsScore.overallScore >= 80
                      ? "tabular-nums border-status-success/50 text-status-success-soft bg-status-success/10"
                      : "tabular-nums border-status-warning/50 text-status-warning bg-status-warning/10"
                  }
                >
                  {atsScore.overallScore} / 100
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Matches {atsScore.requiredMatch.score}/{atsScore.requiredMatch.maxScore} required skills points.
              </p>
            </div>
          )}

          {exportError && (
            <div
              data-testid="apply-export-error-recovery"
              className="p-3 rounded-lg bg-status-danger/10 border border-status-danger/30 text-xs text-status-danger space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="size-4 text-status-danger shrink-0" />
                  <span>{exportError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setExportError(null)}
                  className="text-status-danger hover:text-status-danger/80 text-xs underline shrink-0 font-medium"
                >
                  Dismiss
                </button>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-status-danger/30 text-xs">
                <span className="text-status-danger">Fallback direct downloads:</span>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadDisabled}
                  data-testid="fallback-apply-pdf-btn"
                  className="px-2 py-0.5 rounded bg-status-danger/10 hover:bg-status-danger/20 text-status-danger border border-status-danger/30 font-medium"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDocx}
                  disabled={downloadDisabled}
                  data-testid="fallback-apply-docx-btn"
                  className="px-2 py-0.5 rounded bg-status-danger/10 hover:bg-status-danger/20 text-status-danger border border-status-danger/30 font-medium"
                >
                  DOCX
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Step 5: Downloads & Direct Application Link Footer */}
        <SheetFooter className="flex-col gap-2 pt-4 sm:flex-col">
          {!guardrailResult && !patchBatch && !demoLocalPatches && (
            <Button type="button" variant="outline" disabled={isProcessing || !workingTypst.trim()}
              onClick={() => void handleStartTailoring(true)}>
              Verify without AI
            </Button>
          )}
          {!guardrailResult ? (
            <Button
              type="button"
              onClick={() => void handleStartTailoring()}
              disabled={isProcessing}
              data-testid="start-tailor-btn"
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs gap-2 shadow-lg shadow-primary/20"
            >
              {isProcessing ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              {patchBatch || demoLocalPatches ? "Apply Verified Patches & Verify" : "Tailor & Verify Guardrail"}
            </Button>
          ) : (
            <div className="space-y-2 w-full">
              {nameFields}
              <div className="break-all text-xs text-text-secondary">
                <p>{filenames.pdf}</p>
                <p>{filenames.docx}</p>
                <p>{filenames.zip}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadPdf}
                  disabled={downloadDisabled}
                  data-testid="apply-download-pdf-btn"
                  className="w-full border-hairline bg-inset text-foreground hover:bg-elevated disabled:opacity-50 disabled:cursor-not-allowed text-xs gap-1.5"
                >
                  <Download className="size-3.5 text-signal" />
                  Download PDF
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadDocx}
                  disabled={downloadDisabled}
                  data-testid="apply-download-docx-btn"
                  className="w-full border-hairline bg-inset text-foreground hover:bg-elevated disabled:opacity-50 disabled:cursor-not-allowed text-xs gap-1.5"
                >
                  <FileText className="size-3.5 text-signal" />
                  Download DOCX
                </Button>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleDownloadZip}
                disabled={downloadDisabled}
                data-testid="apply-download-zip-btn"
                className="w-full border-hairline bg-inset text-foreground hover:bg-elevated disabled:opacity-50 disabled:cursor-not-allowed text-xs gap-1.5"
              >
                <Package className="size-3.5 text-primary" />
                Download Package (.zip)
              </Button>

              {job.jobUrl && isSafeHref(job.jobUrl) && (
                <a
                  href={job.jobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="direct-apply-link-btn"
                  className="w-full inline-flex items-center justify-center rounded-md bg-status-success hover:bg-status-success/90 text-contrast-ink font-semibold text-xs py-2 px-4 gap-2 shadow-lg shadow-status-success/20 transition-colors"
                >
                  <ExternalLink className="size-3.5" />
                  Open Employer Application
                </a>
              )}

              <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/10 p-3">
                <p className="text-xs leading-relaxed text-text-secondary">
                  {lastExportSnapshot
                    ? "Confirm only after you submit this download to the employer or recruiter."
                    : isExporting ? "Recording your export…" : "Download the current version before confirming submission."}
                </p>
                <Button
                  type="button"
                  onClick={() => void handleConfirmSubmission()}
                  disabled={downloadDisabled || !lastExportSnapshot?.packageHash}
                  data-testid="confirm-submission-btn"
                  className="w-full text-xs font-semibold"
                >
                  {isConfirmingSubmission ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                  Confirm submission as applied
                </Button>
                {submissionMessage && (
                  <p role="status" data-testid="submission-confirmation-message" className="text-xs text-text-secondary">
                    {submissionMessage}
                  </p>
                )}
              </div>
            </div>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
