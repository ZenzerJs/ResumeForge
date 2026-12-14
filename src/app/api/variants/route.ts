import { NextResponse } from "next/server";
import { getVariants } from "@/lib/db/variants";
import { sanitizeError } from "@/lib/ai/redact";
import { getRequestUserId } from "@/lib/security/auth-request";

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
    const summary = searchParams.get("fields") === "summary";
    const limit = parseOptionalInt(searchParams.get("limit"), 1, 200);
    const offset = parseOptionalInt(searchParams.get("offset"), 0, 100_000);

    const variants = await getVariants(userId, { summary, limit, offset });
    return NextResponse.json({ success: true, data: variants }, { headers: PRIVATE_CACHE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch variants",
        message: sanitizeError(String(err)),
      },
      { status: 500 }
    );
  }
}
