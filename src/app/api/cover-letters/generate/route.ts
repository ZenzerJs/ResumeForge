import { withTokenUsage } from "@/lib/ai/token-usage";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateCoverLetter, resolveServerProviderConfig } from "@/lib/ai/gateway";
import {
  buildCoverLetterEvidenceContext,
  parseAndVerifyCoverLetterOutput,
} from "@/lib/ai/cover-letter-verifier";
import { getEvidenceItems } from "@/lib/db/evidence";
import { createCoverLetter } from "@/lib/db/cover-letters";
import { getMasterResume } from "@/lib/db/resumes";
import { coverLetterFailure, letterGatewayError } from "@/lib/ai/cover-letter-failure";
import { ProviderConfigSchema } from "@/lib/ai/types";
import { requireUserId } from "@/lib/security/auth-request";
import { parseWritingPreferences } from "@/lib/ai/writing-preferences";

export const POST = withTokenUsage(handlePost);

async function handlePost(req: NextRequest) {
  try {
    const userId = await requireUserId(req);
    if (userId instanceof NextResponse) return userId;

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ success: false, failureKind: "validation", error: "Invalid JSON payload" }, { status: 400 });
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json({ success: false, failureKind: "validation", error: "Invalid request payload" }, { status: 400 });
    }
    const body = rawBody as Record<string, unknown>;

    const { jobId, variantId, providerConfig: rawProviderConfig } = body;

    if (!jobId || typeof jobId !== "string") {
      return NextResponse.json(
        { success: false, failureKind: "validation", error: "Missing or invalid required parameter: jobId" },
        { status: 400 }
      );
    }

    // Verify job and optional variant in parallel
    const hasVariantId = Boolean(variantId && typeof variantId === "string");
    const [job, variant] = await Promise.all([
      prisma.job.findFirst({
        where: { id: jobId, OR: [{ userId }, { userId: null }] },
      }),
      hasVariantId
        ? prisma.resumeVariant.findFirst({
            where: { id: variantId as string, jobId, masterResume: { userId } },
          })
        : Promise.resolve(null),
    ]);

    if (!job) {
      return NextResponse.json(
        { success: false, failureKind: "validation", error: "Job record not found." },
        { status: 404 }
      );
    }

    if (hasVariantId && !variant) {
      return NextResponse.json(
        { success: false, failureKind: "validation", error: "Resume variant not found." },
        { status: 404 }
      );
    }

    const parsedConfig = ProviderConfigSchema.safeParse(rawProviderConfig || body.provider);
    if (!parsedConfig.success || !parsedConfig.data.provider) {
      return NextResponse.json(
        coverLetterFailure("configuration"),
        { status: 400 }
      );
    }
    const resolvedConfig = resolveServerProviderConfig(parsedConfig.data);
    if (
      !resolvedConfig.apiKey?.trim() &&
      resolvedConfig.provider !== "custom" &&
      resolvedConfig.provider !== "ollama"
    ) {
      return NextResponse.json(
        { ...coverLetterFailure("configuration"), error: "No AI provider configured. Please configure your API key in Settings." },
        { status: 400 }
      );
    }
    const providerConfig = resolvedConfig;

    // Gather active evidence items and master resume in parallel
    const [evidenceItems, master] = await Promise.all([
      getEvidenceItems(undefined, userId),
      getMasterResume(userId),
    ]);
    const { activeEvidenceItems, activeEvidenceIds, resolvedCandidateName } =
      buildCoverLetterEvidenceContext(evidenceItems, master?.typstSource, body.candidateName);

    if (!activeEvidenceItems.length) {
      return NextResponse.json(
        coverLetterFailure("evidence"),
        { status: 400 }
      );
    }

    // Extract requirements object if available
    let extractedReqs = {};
    try {
      extractedReqs = JSON.parse(job.extractedRequirements || "{}");
    } catch {
      // Non-fatal
    }

    const inputPayload = {
      jobId: job.id,
      variantId: typeof variantId === "string" ? variantId : undefined,
      company: job.company || "Hiring Organization",
      roleTitle: job.roleTitle || "Target Position",
      rawDescription: job.rawDescription,
      extractedRequirements: extractedReqs,
      candidateName: resolvedCandidateName,
      activeRoleProfile: typeof body.activeRoleProfile === "string" && body.activeRoleProfile ? body.activeRoleProfile : "Full-stack",
      ...(body.writingPreferences !== undefined
        ? { writingPreferences: parseWritingPreferences(body.writingPreferences) }
        : {}),
    };

    // Call BYOK AI Gateway
    const gatewayResult = await generateCoverLetter(
      providerConfig,
      inputPayload,
      activeEvidenceItems,
      master?.typstSource
    );

    if (!gatewayResult.success || !gatewayResult.rawJson) {
      const failure = letterGatewayError(gatewayResult);
      return NextResponse.json(failure.body, { status: failure.status });
    }

    const validated = parseAndVerifyCoverLetterOutput(
      gatewayResult.rawJson,
      resolvedCandidateName,
      activeEvidenceIds
    );
    if (!validated.ok) {
      return NextResponse.json(validated.body, { status: validated.status });
    }

    const coverLetterData = validated.data;

    // Persist draft in database
    const persisted = await createCoverLetter({
      jobId: job.id,
      variantId: typeof variantId === "string" ? variantId : undefined,
      title: coverLetterData.title || `Cover Letter — ${job.company || "Company"} ${job.roleTitle || "Role"}`,
      salutation: coverLetterData.salutation,
      openingParagraph: coverLetterData.openingParagraph,
      bodyParagraphs: coverLetterData.bodyParagraphs,
      closingParagraph: coverLetterData.closingParagraph,
      fullMarkdown: coverLetterData.fullMarkdown,
      evidenceCitations: coverLetterData.evidenceCitations,
      status: "DRAFT",
      userId,
    });

    return NextResponse.json({
      success: true,
      data: persisted,
    });
  } catch {
    return NextResponse.json(coverLetterFailure("service"), { status: 500 });
  }
}
