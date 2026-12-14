import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sanitizeError } from "@/lib/ai/redact";
import { getJobById } from "@/lib/db/jobs";
import { extractApplyUrlFromNotes, extractSalaryFromNotes } from "@/lib/ingestion/helpers";
import { extractFullTextFromUrl } from "@/lib/ingestion/tier2-fetcher";
import {
  buildPostingWorkingCopySnapshot,
  classifyPostingAvailability,
  detectPostingChanges,
  fingerprintPostingText,
} from "@/lib/jobs/posting-changes";
import { requireUserId } from "@/lib/security/auth-request";

const CheckBodySchema = z.object({
  previousLastSuccessfulCheckAt: z.string().datetime().nullish(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await requireUserId(req);
    if (userId instanceof NextResponse) return userId;

    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Job ID is required" },
        { status: 400 }
      );
    }

    let body: unknown = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const parsedBody = CheckBodySchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json(
        { success: false, error: "Invalid request payload" },
        { status: 400 }
      );
    }

    const job = await getJobById(id, userId);
    if (!job) {
      return NextResponse.json(
        { success: false, error: "Job posting not found" },
        { status: 404 }
      );
    }

    const checkedAt = new Date().toISOString();
    const baseline = {
      rawDescription: job.rawDescription,
      notes: job.notes,
      extractedRequirements: job.extractedRequirements,
      salaryLabel: extractSalaryFromNotes(job.notes, job.rawDescription),
      contentFingerprint: fingerprintPostingText(job.rawDescription),
    };
    const previousLastSuccessfulCheckAt =
      parsedBody.data.previousLastSuccessfulCheckAt ?? null;
    const applyUrl = extractApplyUrlFromNotes(job.notes);

    if (!applyUrl) {
      const detection = detectPostingChanges(
        baseline,
        {},
        {
          availabilityState: "unavailable",
          checkedAt,
          previousLastSuccessfulCheckAt,
        }
      );
      return NextResponse.json({
        success: true,
        data: {
          ...detection,
          checkedAt,
          baseline,
          candidate: null,
          fetchError: "No valid apply URL found for this job posting.",
        },
      });
    }

    const extractRes = await extractFullTextFromUrl(applyUrl, {
      company: job.company ?? undefined,
      roleTitle: job.roleTitle ?? undefined,
    });

    const statusCode = !extractRes.success
      ? extractRes.diagnostics?.statusCode ?? null
      : null;
    const failureCode = !extractRes.success ? extractRes.failureCode : null;
    const availabilityState = classifyPostingAvailability({
      statusCode,
      failureCode,
      rawDescription: extractRes.success ? extractRes.rawDescription : null,
      closedEvidence: !extractRes.success && extractRes.closedListing === true,
    });

    const candidate = extractRes.success && availabilityState !== "closed"
      ? buildPostingWorkingCopySnapshot({
          rawDescription: extractRes.rawDescription,
          existingNotes: job.notes,
        })
      : null;

    const detection = detectPostingChanges(
      baseline,
      candidate ?? {},
      {
        availabilityState,
        checkedAt,
        previousLastSuccessfulCheckAt,
      }
    );

    return NextResponse.json({
      success: true,
      data: {
        ...detection,
        checkedAt,
        baseline,
        candidate,
        fetchError: !extractRes.success ? extractRes.message : null,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeError(error) || "Failed to check posting changes" },
      { status: 500 }
    );
  }
}
