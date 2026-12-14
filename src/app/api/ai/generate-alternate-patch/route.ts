import { NextResponse } from "next/server";
import { z } from "zod";
import { withTokenUsage } from "@/lib/ai/token-usage";
import { shareAiResponse } from "@/lib/ai/share-ai-response";
import { generateAlternatePatchProposal } from "@/lib/ai/gateway";
import { ProviderConfigSchema, type EvidenceItemForPrompt } from "@/lib/ai/types";
import {
  createVerifiedEvidenceRegistry,
  getPatchRecoveryAction,
  PatchProposalSchema,
  verifyEvidenceCitations,
} from "@/lib/ai/patch-schema";
import { reviewVerifiedClaims } from "@/lib/ai/claim-review";
import {
  appendAlternateProposalToBatch,
  captureProposalContext,
  classifyPatchApplicationError,
  PatchBatchError,
} from "@/lib/ai/patch-batches";
import {
  parseWritingPreferences,
  writingPreferencesVersion,
} from "@/lib/ai/writing-preferences";
import { providerFailure } from "@/lib/ai/providers/response-error";
import { getEvidenceItems } from "@/lib/db/evidence";
import { getMasterResume } from "@/lib/db/resumes";
import { requireUserId } from "@/lib/security/auth-request";

function parseJsonStringArray(value: string | string[]): string[] {
  if (Array.isArray(value)) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

const SourcePatchSchema = z.object({
  id: z.string().min(1).max(160),
  operation: z.enum(["MODIFY_BULLET", "ADD_SKILL", "REORDER_BULLETS", "TWEAK_SUMMARY"]),
  targetSection: z.string().min(1).max(120),
  targetId: z.string().max(160).optional(),
  before: z.string().min(1).max(8000),
  after: z.string().min(1).max(8000),
  evidenceIds: z.array(z.string().min(1).max(160)).max(40),
});

const AlternatePatchRequestSchema = z.object({
  providerConfig: ProviderConfigSchema,
  jobId: z.string().min(1).optional(),
  batchId: z.string().uuid().optional(),
  revisionToken: z.string().length(64).optional(),
  jobRequirements: z.object({
    requiredSkills: z.array(z.string().max(80)).max(40),
    preferredSkills: z.array(z.string().max(80)).max(40),
    domainTerms: z.array(z.string().max(80)).max(40),
    roleTitle: z.string().max(160).optional(),
    company: z.string().max(120).optional(),
  }),
  patch: SourcePatchSchema,
  writingPreferences: z.unknown().optional(),
});

const AlternatePatchResponseSchema = z.object({
  patch: PatchProposalSchema,
});

export const POST = withTokenUsage(handlePost);

async function handlePost(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parseResult = AlternatePatchRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { success: false, error: "Invalid alternate rewrite payload." },
        { status: 400 }
      );
    }

    const {
      providerConfig,
      jobId,
      batchId,
      revisionToken,
      jobRequirements,
      patch: sourcePatch,
      writingPreferences: rawPreferences,
    } = parseResult.data;

    const resolvedPreferences =
      rawPreferences !== undefined ? parseWritingPreferences(rawPreferences) : undefined;
    const preferencesVersion = writingPreferencesVersion(
      parseWritingPreferences(rawPreferences)
    );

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
        {
          success: false,
          error: "Master resume not found. Save a master resume before requesting an alternate.",
          errorCategory: "stale_resume_or_job",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        },
        { status: 404 }
      );
    }

    if (contextOutcome && !contextOutcome.ok) {
      throw contextOutcome.error;
    }
    const context = contextOutcome ? contextOutcome.value : null;
    const currentMasterSource = context?.master.typstSource ?? masterResume.typstSource;

    const firstAnchor = currentMasterSource.indexOf(sourcePatch.before);
    if (
      firstAnchor < 0 ||
      currentMasterSource.indexOf(sourcePatch.before, firstAnchor + 1) >= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "The original bullet changed or is no longer unique. Generate suggestions again.",
          errorCategory: "stale_resume_or_job",
          recoveryAction: getPatchRecoveryAction("stale_resume_or_job"),
        },
        { status: 409 }
      );
    }

    const activeEvidence: Array<
      EvidenceItemForPrompt & {
        userId?: string | null;
        status: string;
        bullets: Array<{
          id: string;
          evidenceId?: string;
          text: string;
          technologies: string[];
          verified: boolean;
        }>;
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
          error: "Add verified evidence first",
          errorCategory: "evidence_unavailable",
          recoveryAction: getPatchRecoveryAction("evidence_unavailable"),
        },
        { status: 422 }
      );
    }

    const registry = createVerifiedEvidenceRegistry(activeEvidence, userId);

    const revisions = {
      batchId: batchId ?? null,
      revisionToken: revisionToken ?? null,
      sourcePatchId: sourcePatch.id,
      before: sourcePatch.before,
      after: sourcePatch.after,
      jobId: jobId ?? null,
      jobRequirements,
      writingPreferencesVersion: preferencesVersion,
      master: context?.masterFingerprint ?? currentMasterSource,
      job: context?.jobFingerprint ?? null,
      evidence: context?.evidenceFingerprint ?? activeEvidence,
    };

    return await shareAiResponse(
      request,
      userId,
      "generate-alternate-patch:v1",
      providerConfig,
      revisions,
      async () => {
        const result = await generateAlternatePatchProposal({
          providerConfig,
          masterTypst: currentMasterSource,
          jobRequirements,
          evidenceItems: activeEvidence,
          sourcePatch,
          writingPreferences: resolvedPreferences,
        });

        if (!result.success || !result.rawJson) {
          return NextResponse.json(providerFailure(result.providerStatus), {
            status: 502,
          });
        }

        let parsedCandidate;
        try {
          const stripped = result.rawJson
            .trim()
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/i, "")
            .trim();
          const rawParsed = JSON.parse(stripped);
          parsedCandidate = AlternatePatchResponseSchema.parse(rawParsed).patch;
        } catch {
          return NextResponse.json(
            {
              success: false,
              error:
                "AI output did not match the required alternate rewrite schema.",
            },
            { status: 422 }
          );
        }

        if (parsedCandidate.before !== sourcePatch.before) {
          return NextResponse.json(
            {
              success: false,
              error: "Alternate rewrite altered the original bullet text.",
              errorCategory: "missing_patch_anchor",
              recoveryAction: getPatchRecoveryAction("missing_patch_anchor"),
            },
            { status: 422 }
          );
        }

        if (parsedCandidate.after.trim() === sourcePatch.after.trim()) {
          return NextResponse.json(
            {
              success: false,
              error: "Alternate rewrite matched the existing suggestion.",
            },
            { status: 422 }
          );
        }

        const normalizedPatch = {
          ...parsedCandidate,
          operation: sourcePatch.operation,
          targetSection: sourcePatch.targetSection,
          targetId: sourcePatch.targetId,
          alternateOf: sourcePatch.id,
        };

        const citationCheck = verifyEvidenceCitations(
          { patches: [normalizedPatch], gaps: [] },
          registry
        );
        if (citationCheck.rejected.length > 0 || citationCheck.verified.length === 0) {
          return NextResponse.json(
            {
              success: false,
              error:
                citationCheck.rejected[0]?.reason ??
                "Alternate rewrite failed evidence citation validation.",
              errorCategory: "evidence_unavailable",
              recoveryAction: getPatchRecoveryAction("evidence_unavailable"),
            },
            { status: 422 }
          );
        }

        const claimCheck = reviewVerifiedClaims(
          citationCheck,
          activeEvidence,
          jobRequirements.requiredSkills
        );
        const verifiedAlternate = claimCheck.verified[0];
        if (!verifiedAlternate) {
          return NextResponse.json(
            {
              success: false,
              error:
                claimCheck.rejected[0]?.reason ??
                "Alternate rewrite failed claim verification.",
              errorCategory: "evidence_unavailable",
              recoveryAction: getPatchRecoveryAction("evidence_unavailable"),
            },
            { status: 422 }
          );
        }

        if (batchId && revisionToken) {
          const appended = await appendAlternateProposalToBatch({
            userId,
            batchId,
            revisionToken,
            sourcePatchId: sourcePatch.id,
            alternate: verifiedAlternate,
            expectedMasterFingerprint: context?.masterFingerprint,
            expectedJobFingerprint: context?.jobFingerprint,
            expectedCitationFingerprint: context?.evidenceFingerprint,
          });
          return NextResponse.json({
            success: true,
            data: {
              alternate: appended.alternate,
              batch: appended.batch,
              validationContext: appended.validationContext,
            },
          });
        }

        return NextResponse.json({
          success: true,
          data: {
            alternate: verifiedAlternate,
          },
        });
      }
    );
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
        error: "Failed to generate alternate rewrite.",
      },
      { status: 500 }
    );
  }
}
