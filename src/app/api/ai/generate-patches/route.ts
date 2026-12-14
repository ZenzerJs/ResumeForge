import { withTokenUsage } from "@/lib/ai/token-usage";
import { shareAiResponse } from "@/lib/ai/share-ai-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ProviderConfigSchema, type EvidenceItemForPrompt } from "@/lib/ai/types";
import { generatePatchProposals } from "@/lib/ai/gateway";
import {
  PatchResponseSchema,
  createVerifiedEvidenceRegistry,
  verifyEvidenceCitations,
  getPatchRecoveryAction,
} from "@/lib/ai/patch-schema";
import { getMasterResume } from "@/lib/db/resumes";
import { getEvidenceItems } from "@/lib/db/evidence";
import { preparePatchRequest } from "@/lib/ai/patch-review";
import { reviewVerifiedClaims } from "@/lib/ai/claim-review";
import { readReviewBody } from "@/lib/ai/review-response";
import {
  parseWritingPreferences,
  writingPreferencesVersion,
} from "@/lib/ai/writing-preferences";
import { providerFailure } from "@/lib/ai/providers/response-error";
import { requireUserId } from "@/lib/security/auth-request";
import {
  captureProposalContext,
  classifyPatchApplicationError,
  createProposalBatch,
  PatchBatchError,
} from "@/lib/ai/patch-batches";
import { buildTailoringValidationContext } from "@/lib/facts/extract";
import type { ResumeFacts } from "@/lib/facts/types";

function parseJsonStringArray(value: string | string[]): string[] {
  if (Array.isArray(value)) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const GeneratePatchesRequestSchema = z.object({
  providerConfig: ProviderConfigSchema,
  jobId: z.string().optional(),
  jobRequirements: z.object({
    requiredSkills: z.array(z.string().max(80)).max(40),
    preferredSkills: z.array(z.string().max(80)).max(40),
    domainTerms: z.array(z.string().max(80)).max(40),
    roleTitle: z.string().max(160).optional(),
    company: z.string().max(120).optional(),
  }),
  tailorFeedback: z
    .object({
      overviewCommentary: z.string().max(4000),
      nextStepsAdvice: z.array(z.string().max(500)).max(12).optional(),
    })
    .optional(),
  writingPreferences: z.unknown().optional(),
});

/**
 * POST /api/ai/generate-patches
 *
 * Generates structured AI patch proposals for tailoring the master resume
 * to a target job posting's requirements.
 *
 * Amendment 1: Applies strict whole-patch rejection for invalid evidence citations.
 * Amendment 3: Master resume is read-only input; no writes to Resume records.
 */
export const POST = withTokenUsage(handlePost);

async function handlePost(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    let body: unknown;
    try {
      body = readReviewBody(await request.json());
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const parseResult = GeneratePatchesRequestSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { success: false, error: "Invalid tailoring payload." },
        { status: 400 }
      );
    }

    const { providerConfig, jobRequirements, tailorFeedback, jobId, writingPreferences: rawPreferences } = parseResult.data;
    const resolvedPreferences =
      rawPreferences !== undefined ? parseWritingPreferences(rawPreferences) : undefined;
    const preferencesVersion = writingPreferencesVersion(parseWritingPreferences(rawPreferences));

    const contextPromise = jobId
      ? captureProposalContext(userId, jobId).then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, error })
        )
      : Promise.resolve(null);

    const [masterResume, contextOutcome, fallbackEvidence] = await Promise.all([
      getMasterResume(userId),
      contextPromise,
      jobId ? Promise.resolve(null) : getEvidenceItems(undefined, userId),
    ]);
    if (!masterResume) {
      return NextResponse.json(
        { success: false, error: "Master resume not found. Save a master resume before generating patches." },
        { status: 404 }
      );
    }

    if (contextOutcome && !contextOutcome.ok) {
      throw contextOutcome.error;
    }
    const context = contextOutcome ? contextOutcome.value : null;

    const activeEvidence: Array<
      EvidenceItemForPrompt & {
        userId?: string | null;
        status: string;
        bullets: Array<{ id: string; evidenceId?: string; text: string; technologies: string[]; verified: boolean }>;
      }
    > = context
      ? context.evidence
          .filter((e) => e.status === "verified")
          .map((e) => ({
            id: e.id,
            userId: e.userId,
            type: e.type,
            title: e.title,
            organization: e.organization,
            dates: e.dates,
            verifiedSummary: e.verifiedSummary,
            tags: parseJsonStringArray(e.tags),
            status: e.status,
            bullets: e.bullets
              .filter((bullet) => bullet.verified)
              .map((bullet) => ({
                id: bullet.id,
                evidenceId: bullet.evidenceId ?? e.id,
                text: bullet.text,
                technologies: parseJsonStringArray(bullet.technologies),
                verified: bullet.verified,
              })),
          }))
      : (fallbackEvidence ?? [])
          .filter((e) => e.status === "verified")
          .map((e) => ({
            ...e,
            bullets: e.bullets.filter((bullet) => bullet.verified),
          }));

    if (activeEvidence.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Add evidence first",
          errorCategory: "evidence_unavailable",
          recoveryAction: getPatchRecoveryAction("evidence_unavailable"),
        },
        { status: 422 }
      );
    }

    // Build unified verified evidence + bullet registry for citation verification
    const registry = createVerifiedEvidenceRegistry(activeEvidence, userId);

    const input = preparePatchRequest(body, {
      providerConfig,
      masterTypst: context?.master.typstSource ?? masterResume.typstSource,
      jobRequirements,
      evidenceItems: activeEvidence,
      tailorFeedback,
      writingPreferences: resolvedPreferences,
    }, userId);
    if (input instanceof Response) return input;
    const { providerConfig: destination, ...fields } = input;
    const review = body && typeof body === "object" && "review" in body ? body.review : null;
    const revisions = {
      fields, jobId, jobRequirements, tailorFeedback,
      writingPreferencesVersion: preferencesVersion,
      masterId: masterResume.id,
      master: context?.masterFingerprint ?? masterResume.typstSource,
      job: context?.jobFingerprint,
      evidence: context?.evidenceFingerprint ?? activeEvidence,
      approval: review && typeof review === "object" && "digest" in review ? review.digest : null,
    };
    return await shareAiResponse(request, userId, "generate-patches:v1", destination, revisions, async () => {
      const result = await generatePatchProposals(input);

      if (!result.success || !result.rawJson) {
        return NextResponse.json(providerFailure(result.providerStatus), { status: 502 });
      }

      // Parse and validate AI response against PatchResponseSchema.
      // Strip markdown fences that some models wrap around JSON output (e.g. ```json ... ```)
      let parsedResponse;
      try {
        const stripped = result.rawJson
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        const rawParsed = JSON.parse(stripped);
        parsedResponse = PatchResponseSchema.parse(rawParsed);
      } catch {
        return NextResponse.json(
          {
            success: false,
            error: "AI output did not match the required patch schema. Try a different model or provider.",
          },
          { status: 422 }
        );
      }

      // Apply evidence citation verification (Amendment 1: whole-patch rejection)
      const verificationResult = reviewVerifiedClaims(
        verifyEvidenceCitations(parsedResponse, registry), activeEvidence, jobRequirements.requiredSkills
      );

      const batchResult = context && verificationResult.verified.length > 0 ? await createProposalBatch({
        userId,
        masterResumeId: masterResume.id,
        jobId: context.job.id,
        proposals: verificationResult.verified,
        gaps: verificationResult.gaps,
        expectedMasterFingerprint: context.masterFingerprint,
        expectedJobFingerprint: context.jobFingerprint,
        expectedCitationFingerprint: context.evidenceFingerprint,
      }) : undefined;

      const validationContext =
        batchResult?.validationContext ??
        context?.validationContext ??
        (masterResume.factSnapshot
          ? buildTailoringValidationContext(
              masterResume.factSnapshot as unknown as ResumeFacts,
              activeEvidence,
              { ownerId: userId, authoritativeEvidence: true }
            )
          : undefined);

      return NextResponse.json({
        success: true,
        data: {
          verified: batchResult?.verified ?? verificationResult.verified,
          rejected: verificationResult.rejected,
          gaps: batchResult?.gaps ?? verificationResult.gaps,
          masterResumeId: masterResume.id,
          ...(batchResult ? { batch: batchResult.batch } : {}),
          ...(validationContext ? { validationContext } : {}),
        },
      });
    });
  } catch (err) {
    if (err instanceof PatchBatchError) {
      const classified = classifyPatchApplicationError(err);
      return NextResponse.json(
        {
          success: false,
          error: classified.message,
          errorCategory: classified.category,
          recoveryAction: classified.recoveryAction,
        },
        { status: classified.httpStatus }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: "Patch generation failed. Verify selected job and try again.",
        errorCategory: "save_failed",
        recoveryAction: getPatchRecoveryAction("save_failed"),
      },
      { status: 500 }
    );
  }
}
