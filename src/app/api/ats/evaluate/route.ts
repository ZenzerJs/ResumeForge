import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateAtsScore } from "@/lib/ats-evaluator/evaluator";
import { inferRoleProfile } from "@/lib/ats-evaluator/profile-inference";
import { augmentTypstWithEvidenceBank } from "@/lib/ats-evaluator/evidence-augment";
import { AtsEvaluateInputSchema, RoleProfile } from "@/lib/ats-evaluator/types";
import { JobRequirements } from "@/lib/jd-parser/types";
import { getMasterResume } from "@/lib/db/resumes";
import { getEvidenceItems } from "@/lib/db/evidence";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";
import { sanitizeError } from "@/lib/ai/redact";
import { getRequestUserId } from "@/lib/security/auth-request";

export async function POST(req: NextRequest) {
  try {
    const userId = await getRequestUserId(req);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const parseResult = AtsEvaluateInputSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid input: ${parseResult.error.issues.map((i) => i.message).join(", ")}`,
        },
        { status: 400 }
      );
    }

    const input = parseResult.data;

    let typstContent = input.typstContent || "";
    let requirements: JobRequirements = input.extractedRequirements || {
      requiredSkills: [],
      preferredSkills: [],
      domainTerms: [],
    };
    let roleTitle = input.roleTitle;
    let rawDescription = "";

    const shouldFetchVariant = Boolean(input.variantId);
    const shouldFetchJob =
      Boolean(input.jobId) &&
      !input.extractedRequirements?.requiredSkills.length &&
      !input.extractedRequirements?.preferredSkills.length;
    const shouldFetchMaster = Boolean(input.useMasterResume && userId);
    const shouldFetchEvidence = Boolean(input.includeEvidenceBank && userId);

    const [variant, job, master, evidenceItems] = await Promise.all([
      shouldFetchVariant
        ? prisma.resumeVariant.findFirst({
            where: {
              id: input.variantId!,
              ...(userId ? { masterResume: { userId } } : { id: "__guest__" }),
            },
            include: { job: true },
          })
        : Promise.resolve(null),
      shouldFetchJob
        ? prisma.job.findFirst({
            where: { id: input.jobId!, ...sharedOrSelfJobWhere(userId) },
          })
        : Promise.resolve(null),
      shouldFetchMaster ? getMasterResume(userId!) : Promise.resolve(null),
      shouldFetchEvidence ? getEvidenceItems("verified", userId!) : Promise.resolve([]),
    ]);

    if (shouldFetchVariant) {
      if (!variant) {
        return NextResponse.json(
          { success: false, error: `ResumeVariant not found: ${input.variantId}` },
          { status: 404 }
        );
      }

      if (!typstContent.trim()) {
        typstContent = variant.typstContent;
      }

      if (variant.job) {
        if (!roleTitle) roleTitle = variant.job.roleTitle || undefined;
        rawDescription = variant.job.rawDescription || "";
        if (!input.extractedRequirements && variant.job.extractedRequirements) {
          try {
            requirements = JSON.parse(variant.job.extractedRequirements);
          } catch {
            // keep defaults
          }
        }
      }
    }

    if (job && !requirements.requiredSkills.length && !requirements.preferredSkills.length) {
      if (!roleTitle) roleTitle = job.roleTitle || undefined;
      rawDescription = job.rawDescription || "";
      if (job.extractedRequirements) {
        try {
          requirements = JSON.parse(job.extractedRequirements);
        } catch {
          // keep defaults
        }
      }
    }

    // Prefer the saved master resume when explicitly requested.
    if (input.useMasterResume && master?.typstSource?.trim()) {
      typstContent = master.typstSource;
    }

    if (!typstContent.trim()) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing typstContent, master resume, or valid variantId containing resume markup.",
        },
        { status: 400 }
      );
    }

    if (input.includeEvidenceBank) {
      typstContent = augmentTypstWithEvidenceBank(typstContent, evidenceItems);
    }

    const selectedProfile: RoleProfile =
      input.roleProfile || inferRoleProfile(roleTitle, rawDescription);

    const evaluationResult = evaluateAtsScore(typstContent, requirements, selectedProfile, {
      measuredPages: input.measuredPages,
    });

    return NextResponse.json({
      success: true,
      data: evaluationResult,
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeError(
          `Server error during ATS evaluation: ${err instanceof Error ? err.message : String(err)}`
        ),
      },
      { status: 500 }
    );
  }
}
