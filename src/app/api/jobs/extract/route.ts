import { withTokenUsage } from "@/lib/ai/token-usage";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import { sanitizeError } from "@/lib/ai/redact";
import { normalizeJob } from "@/lib/ingestion/normalize-job";
import { extractFullTextFromUrl } from "@/lib/ingestion/tier2-fetcher";
import { ProviderConfigSchema } from "@/lib/ai/types";
import { formatJobDescriptionWithAi } from "@/lib/ai/gateway";
import { parseJobDescriptionDocument } from "@/lib/jd/document-pipeline";
import { requireUserId } from "@/lib/security/auth-request";
import { isDemoMode } from "@/lib/demo-mode";
import { originAllowed } from "@/lib/security/session";

const ExtractRequestSchema = z
  .object({
    rawDescription: z.string().min(1, "Job description text is required").max(200_000).optional(),
    url: z.string().url("Invalid URL format").optional(),
    company: z.string().optional(),
    roleTitle: z.string().optional(),
    formatWithAi: z.boolean().optional().default(false),
    providerConfig: ProviderConfigSchema.optional(),
  })
  .refine((data) => Boolean(data.rawDescription || data.url), {
    message: "Either rawDescription or url is required",
    path: ["rawDescription"],
  });

export const POST = withTokenUsage(handlePost);

async function handlePost(req: Request) {
  if (isDemoMode()) {
    const hasOrigin = Boolean(req.headers.get("origin") || req.headers.get("referer"));
    if (!hasOrigin || !originAllowed(req)) {
      return NextResponse.json({ success: false, error: "Invalid request origin" }, { status: 403 });
    }
  } else {
    const auth = await requireUserId(req);
    if (auth instanceof Response) return auth;
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const validation = ExtractRequestSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request payload",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { rawDescription, url, company, roleTitle, formatWithAi, providerConfig } = validation.data;

    let targetDescription = rawDescription?.trim() || "";
    let sourceUrl = url || null;

    if (!targetDescription && url) {
      const fetchResult = await extractFullTextFromUrl(url, { company, roleTitle });
      if (!fetchResult.success) {
        return NextResponse.json(
          {
            success: false,
            error: fetchResult.message,
            reason: fetchResult.reason,
            failureCode: fetchResult.failureCode,
            diagnostics: fetchResult.diagnostics,
          },
          { status: 422 }
        );
      }
      targetDescription = fetchResult.rawDescription;
      sourceUrl = fetchResult.sourceUrl;
    }

    if (!targetDescription) {
      return NextResponse.json(
        {
          success: false,
          error: "Job description text or valid URL is required.",
        },
        { status: 400 }
      );
    }

    const extracted = parseJobDescription(targetDescription);
    const normalized = normalizeJob({
      descriptionText: targetDescription,
      sourceUrl,
      title: roleTitle || extracted.roleTitle,
      company: company || extracted.company,
      locationRaw: extracted.location,
      requirements: extracted.requiredSkills,
      niceToHaves: extracted.preferredSkills,
    });

    let formattedJd = null;
    if (formatWithAi && providerConfig) {
      const aiFormatResult = await formatJobDescriptionWithAi(providerConfig, {
        rawDescription: targetDescription,
        roleTitle: normalized.title,
        company: normalized.company,
      });
      if (aiFormatResult.success) {
        formattedJd = aiFormatResult.data;
      }
    }

    const document = parseJobDescriptionDocument({
      text: targetDescription,
      sourceUrl: sourceUrl || undefined,
    });

    return NextResponse.json({
      success: true,
      data: extracted,
      normalized,
      formattedJd,
      document,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to extract requirements", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
