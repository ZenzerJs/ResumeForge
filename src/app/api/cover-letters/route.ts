import { NextResponse } from "next/server";
import {
  getCoverLetters,
  getCoverLettersSummary,
  createCoverLetter,
  getCoverLettersByJobId,
  getCoverLettersSummaryByJobId,
} from "@/lib/db/cover-letters";
import { getJobById } from "@/lib/db/jobs";
import { sanitizeError } from "@/lib/ai/redact";
import { z } from "zod";
import { getRequestUserId, requireUserId } from "@/lib/security/auth-request";

const CreateCoverLetterSchema = z.object({
  jobId: z.string().min(1),
  variantId: z.string().optional(),
  title: z.string().min(1),
  salutation: z.string().optional(),
  openingParagraph: z.string().min(1),
  bodyParagraphs: z.array(z.string()).min(1),
  closingParagraph: z.string().min(1),
  fullMarkdown: z.string().min(1),
  evidenceCitations: z.array(z.string()).optional(),
  status: z.enum(["DRAFT", "FINAL"]).optional(),
});

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
  Vary: "Cookie",
};

function parseOptionalInt(raw: string | null, min: number, max: number): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export async function GET(request: Request) {
  try {
    const userId = await getRequestUserId(request);
    if (!userId) {
      return NextResponse.json({ success: true, data: [], guest: true });
    }

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId");
    const summary = searchParams.get("fields") === "summary";
    const limit = parseOptionalInt(searchParams.get("limit"), 1, 200);
    const offset = parseOptionalInt(searchParams.get("offset"), 0, 100_000);
    const paginationOptions = { limit, offset };

    if (jobId) {
      const job = await getJobById(jobId, userId);
      if (!job) {
        return NextResponse.json({ success: true, data: [] }, { headers: PRIVATE_CACHE_HEADERS });
      }
      const letters = summary
        ? await getCoverLettersSummaryByJobId(jobId, userId, paginationOptions)
        : await getCoverLettersByJobId(jobId, userId, paginationOptions);
      return NextResponse.json({ success: true, data: letters }, { headers: PRIVATE_CACHE_HEADERS });
    }

    const letters = summary
      ? await getCoverLettersSummary(userId, paginationOptions)
      : await getCoverLetters(userId, paginationOptions);
    return NextResponse.json({ success: true, data: letters }, { headers: PRIVATE_CACHE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch cover letters",
        message: sanitizeError(String(err)),
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const parseResult = CreateCoverLetterSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid cover letter creation payload",
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const coverLetter = await createCoverLetter({ ...parseResult.data, userId });
    return NextResponse.json({ success: true, data: coverLetter }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) {
      return NextResponse.json(
        {
          success: false,
          error: err.message,
        },
        { status: 404 }
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: "Failed to save cover letter",
        message: sanitizeError(String(err)),
      },
      { status: 500 }
    );
  }
}
