import { NextResponse } from "next/server";
import { z } from "zod";
import { createResume, getMasterResumeText, getResumes } from "@/lib/db/resumes";
import { getEvidenceItems } from "@/lib/db/evidence";
import { buildTailoringValidationContext } from "@/lib/facts/extract";
import type { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import { sanitizeError } from "@/lib/ai/redact";
import { getRequestUserId, requireUserId } from "@/lib/security/auth-request";

const CreateResumeSchema = z.object({
  title: z.string().max(200).optional(),
  typstSource: z.string().min(1, "typstSource is required").max(200_000),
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
      return NextResponse.json({ success: true, data: [], guest: true, validationContext: null });
    }
    const { searchParams } = new URL(request.url);
    const fields = searchParams.get("fields");
    if (fields === "master") {
      const master = await getMasterResumeText(userId);
      return NextResponse.json(
        { success: true, data: master ? [master] : [], validationContext: null },
        { headers: PRIVATE_CACHE_HEADERS }
      );
    }
    const summary = fields === "summary";
    const skipValidation = summary || searchParams.get("includeValidation") === "false";
    const limit = parseOptionalInt(searchParams.get("limit"), 1, 200);
    const offset = parseOptionalInt(searchParams.get("offset"), 0, 100_000);

    if (skipValidation) {
      const resumes = await getResumes(userId, { summary, limit, offset });
      return NextResponse.json(
        { success: true, data: resumes, validationContext: null },
        { headers: PRIVATE_CACHE_HEADERS }
      );
    }

    const [resumes, ownedEvidence] = await Promise.all([
      getResumes(userId, { limit, offset }),
      getEvidenceItems("active", userId),
    ]);
    const master = resumes.find((r) => r.isMaster);
    let validationContext: TailoringValidationContext | null = null;
    if (master && "factSnapshot" in master && master.factSnapshot) {
      validationContext = buildTailoringValidationContext(
        master.factSnapshot as unknown as ResumeFacts,
        ownedEvidence,
        { ownerId: userId, authoritativeEvidence: true }
      );
    }
    return NextResponse.json(
      { success: true, data: resumes, validationContext },
      { headers: PRIVATE_CACHE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch resumes", message: sanitizeError(err) },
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
    const validation = CreateResumeSchema.safeParse(body);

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

    const newResume = await createResume({
      ...validation.data,
      isMaster: false,
      userId,
    });
    return NextResponse.json({ success: true, data: newResume }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to create resume", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
