import { withTokenUsage } from "@/lib/ai/token-usage";
import { NextResponse } from "next/server";
import { z } from "zod";
import { GenerateCoverLetterInputSchema } from "@/lib/ai/cover-letter-schema";
import { ProviderConfigSchema } from "@/lib/ai/types";
import { generateCoverLetter } from "@/lib/ai/gateway";
import { buildCoverLetterEvidenceContext, parseAndVerifyCoverLetterOutput } from "@/lib/ai/cover-letter-verifier";
import { coverLetterFailure, letterGatewayError } from "@/lib/ai/cover-letter-failure";
import { isDemoMode } from "@/lib/demo-mode";
import { originAllowed } from "@/lib/security/session";
import { parseWritingPreferences } from "@/lib/ai/writing-preferences";

const EvidenceSchema = z.object({
  id: z.string().min(1).max(120), type: z.string().max(40), title: z.string().min(1).max(200),
  organization: z.string().max(200).nullable(), dates: z.string().max(100).nullable(),
  verifiedSummary: z.string().min(1).max(4000), tags: z.array(z.string().max(80)).max(50),
  status: z.literal("verified"),
  bullets: z.array(z.object({ id: z.string().min(1).max(120), text: z.string().min(1).max(2000), technologies: z.array(z.string().max(80)), verified: z.literal(true) })).max(100),
});

const RequestSchema = GenerateCoverLetterInputSchema.extend({
  providerConfig: ProviderConfigSchema.safeExtend({ apiKey: z.string().trim().min(1).max(500) }),
  evidenceItems: z.array(EvidenceSchema).max(100),
  masterTypst: z.string().max(50_000).optional(),
});

export const POST = withTokenUsage(handlePost);

async function handlePost(request: Request) {
  if (!isDemoMode()) return NextResponse.json({ success: false, failureKind: "validation", error: "Demo mode is disabled." }, { status: 404 });
  if (!request.headers.get("origin") || !originAllowed(request)) {
    return NextResponse.json({ success: false, failureKind: "validation", error: "Same-origin Origin header is required." }, { status: 403 });
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > 512 * 1024) {
    return NextResponse.json({ success: false, failureKind: "validation", error: "Demo request is too large." }, { status: 413 });
  }
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 512 * 1024) {
      return NextResponse.json({ success: false, failureKind: "validation", error: "Demo request is too large." }, { status: 413 });
    }
    let body: unknown;
    try { body = JSON.parse(raw); } catch {
      return NextResponse.json({ success: false, failureKind: "validation", error: "Invalid JSON payload." }, { status: 400 });
    }
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json(coverLetterFailure(parsed.error.issues.some(issue => issue.path[0] === "providerConfig") ? "configuration" : "validation"), { status: 400 });
    const { evidenceItems: items, masterTypst, providerConfig, ...input } = parsed.data;
    const { activeEvidenceItems: evidenceItems, activeEvidenceIds } = buildCoverLetterEvidenceContext(items);
    if (evidenceItems.length === 0) {
      return NextResponse.json(coverLetterFailure("evidence"), { status: 422 });
    }
    const result = await generateCoverLetter(
      providerConfig,
      {
        ...input,
        ...(input.writingPreferences !== undefined
          ? { writingPreferences: parseWritingPreferences(input.writingPreferences) }
          : {}),
      },
      evidenceItems,
      masterTypst
    );
    if (!result.success || !result.rawJson) {
      const failure = letterGatewayError(result);
      return NextResponse.json(failure.body, { status: failure.status });
    }
    const validated = parseAndVerifyCoverLetterOutput(result.rawJson, input.candidateName, activeEvidenceIds);
    if (!validated.ok) return NextResponse.json(validated.body, { status: validated.status });
    return NextResponse.json({ success: true, data: validated.data, demo: true, sampleData: evidenceItems.some((item) => item.id.startsWith("demo-sample-")) });
  } catch {
    return NextResponse.json(coverLetterFailure("service"), { status: 500 });
  }
}
