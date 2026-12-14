import { withTokenUsage } from "@/lib/ai/token-usage";
import { NextResponse } from "next/server";
import { GenerateCoverLetterInputSchema } from "@/lib/ai/cover-letter-schema";
import { generateCoverLetter, resolveServerProviderConfig } from "@/lib/ai/gateway";
import {
  buildCoverLetterEvidenceContext,
  parseAndVerifyCoverLetterOutput,
} from "@/lib/ai/cover-letter-verifier";
import { getEvidenceItems } from "@/lib/db/evidence";
import { getMasterResume } from "@/lib/db/resumes";
import { coverLetterFailure, letterGatewayError } from "@/lib/ai/cover-letter-failure";
import { requireUserId } from "@/lib/security/auth-request";
import { parseWritingPreferences } from "@/lib/ai/writing-preferences";

export const POST = withTokenUsage(handlePost);

async function handlePost(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, failureKind: "validation", error: "Invalid JSON payload" }, { status: 400 });
    }

    const parseResult = GenerateCoverLetterInputSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        coverLetterFailure(parseResult.error.issues.some(issue => issue.path[0] === "providerConfig") ? "configuration" : "validation"),
        { status: 400 }
      );
    }

    const input = parseResult.data;
    const providerConfig = input.providerConfig;

    if (!providerConfig?.provider) {
      return NextResponse.json(
        coverLetterFailure("configuration"),
        { status: 400 }
      );
    }

    const resolvedConfig = resolveServerProviderConfig(providerConfig);
    if (!resolvedConfig.apiKey?.trim() && resolvedConfig.provider !== "custom" && resolvedConfig.provider !== "ollama") {
      return NextResponse.json(
        coverLetterFailure("configuration"),
        { status: 400 }
      );
    }

    // Fetch active evidence items and master resume in parallel
    const [evidenceItems, master] = await Promise.all([
      getEvidenceItems("verified", userId),
      getMasterResume(userId),
    ]);
    const { activeEvidenceItems, activeEvidenceIds, resolvedCandidateName } =
      buildCoverLetterEvidenceContext(evidenceItems, master?.typstSource, input.candidateName);
    if (!activeEvidenceItems.length) {
      return NextResponse.json(
        coverLetterFailure("evidence"),
        { status: 422 }
      );
    }

    // Invoke BYOK AI Gateway
    const gatewayResult = await generateCoverLetter(
      resolvedConfig,
      {
        ...input,
        candidateName: resolvedCandidateName,
        ...(input.writingPreferences !== undefined
          ? { writingPreferences: parseWritingPreferences(input.writingPreferences) }
          : {}),
      },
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

    return NextResponse.json({
      success: true,
      data: validated.data,
    });
  } catch {
    return NextResponse.json(coverLetterFailure("service"), { status: 500 });
  }
}
