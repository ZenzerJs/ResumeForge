import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { generateDossier } from "@/lib/company-dossier";
import { normalizeCompany } from "@/lib/company";
import { requireUserId } from "@/lib/security/auth-request";
import { ProviderConfigSchema } from "@/lib/ai/types";
import { sanitizeError } from "@/lib/ai/redact";

const DOSSIER_REGEN_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const GenerateDossierBodySchema = z.object({
  companyName: z.string().trim().min(1).max(120).optional(),
  jobTitle: z.string().trim().min(1).max(160).optional(),
  referenceNotes: z.string().max(4000).optional(),
  processNotes: z.string().max(4000).optional(),
  providerConfig: ProviderConfigSchema.optional(),
});

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ slug: string }> }
) {
  let slug = "";
  try {
    const auth = await requireUserId(req);
    if (typeof auth !== "string") {
      return auth;
    }

    const params = await props.params;
    slug = params.slug;

    if (!slug) {
      return NextResponse.json({ found: false, error: "Company slug is required" }, { status: 400 });
    }

    let raw: unknown = {};
    try {
      raw = await req.json();
    } catch {
      raw = {};
    }

    const parsed = GenerateDossierBodySchema.safeParse(raw && typeof raw === "object" ? raw : {});
    if (!parsed.success) {
      return NextResponse.json(
        { found: false, error: "Invalid dossier request" },
        { status: 400 }
      );
    }

    const existing = await prisma.companyDossier.findUnique({
      where: { companySlug: slug },
    });

    if (existing && Date.now() - new Date(existing.lastUpdated).getTime() < DOSSIER_REGEN_COOLDOWN_MS) {
      return NextResponse.json({ found: true, dossier: existing, stale: false, cooldown: true });
    }

    const canonicalDisplayName = existing?.displayName || normalizeCompany(slug) || slug;
    const callerCompanyName = parsed.data.companyName?.trim();
    const hasCallerProviderConfig = Boolean(parsed.data.providerConfig);
    const hasCallerReferenceNotes = parsed.data.referenceNotes !== undefined;
    const hasCallerProcessNotes = parsed.data.processNotes !== undefined;
    const hasCallerNotes = hasCallerReferenceNotes || hasCallerProcessNotes;
    const hasOverridingCompanyName = Boolean(
      callerCompanyName &&
        callerCompanyName.toLowerCase() !== canonicalDisplayName.toLowerCase() &&
        callerCompanyName.toLowerCase() !== slug.toLowerCase()
    );
    // Every caller-controlled input to the generation prompt must be request-scoped.
    const hasCallerCustomization =
      hasCallerProviderConfig ||
      hasCallerNotes ||
      hasOverridingCompanyName ||
      parsed.data.jobTitle !== undefined;
    const trustedProcessNotes = !hasCallerProcessNotes && Boolean(existing?.processNotes);
    const effectiveReferenceNotes = parsed.data.referenceNotes ?? existing?.referenceNotes ?? undefined;
    const effectiveProcessNotes = parsed.data.processNotes ?? existing?.processNotes ?? undefined;

    const dossier = await generateDossier({
      companyName:
        hasCallerCustomization
          ? callerCompanyName || canonicalDisplayName
          : canonicalDisplayName,
      jobTitle: parsed.data.jobTitle,
      referenceNotes: effectiveReferenceNotes,
      processNotes: effectiveProcessNotes,
      ...(trustedProcessNotes ? { trustedProcessNotes: true } : {}),
      providerConfig: parsed.data.providerConfig,
    });

    const isLiveLlm = Boolean(dossier.llmUsed) && dossier.source === "llm";
    const hasNotes = Boolean(effectiveReferenceNotes || effectiveProcessNotes);
    const source = isLiveLlm ? (hasNotes ? "seed+llm" : "llm") : "seed";

    const shouldPersist = isLiveLlm && !hasCallerCustomization;

    const data = {
      displayName: shouldPersist ? canonicalDisplayName : dossier.companyName,
      interviewStyle: dossier.interviewStyle as unknown as Prisma.InputJsonValue,
      cultureMetrics: dossier.engineeringCulture as unknown as Prisma.InputJsonValue,
      recentSignals: dossier.recentSignals,
      source,
      lastUpdated: new Date(),
    };

    if (!shouldPersist) {
      // Do not persist offline fallbacks or caller-customized/BYOK results into the shared dossier cache.
      return NextResponse.json({
        found: true,
        dossier: { companySlug: slug, ...data },
        stale: false,
        persisted: false,
      });
    }

    // Upsert: two parallel generates for the same slug must not crash
    const saved = await prisma.companyDossier.upsert({
      where: { companySlug: slug },
      update: data,
      create: { companySlug: slug, ...data },
    });

    return NextResponse.json({ found: true, dossier: saved, stale: false });
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      // Lost race — another request wrote it first. Re-read and return
      const dossier = await prisma.companyDossier.findUnique({
        where: { companySlug: slug },
      });
      return NextResponse.json({ found: true, dossier, stale: false });
    }

    console.error("[API dossier/generate] Error:", sanitizeError(err));
    return NextResponse.json(
      { found: false, error: "Failed to synthesize company dossier" },
      { status: 500 }
    );
  }
}
