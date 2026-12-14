import { NextResponse } from "next/server";
import { getEvidenceUsage } from "@/lib/db/evidence-usage";
import { requireUserId } from "@/lib/security/auth-request";

export async function GET(request: Request) {
  const userId = await requireUserId(request);
  if (userId instanceof NextResponse) return userId;
  try {
    return NextResponse.json({ userId, data: await getEvidenceUsage(userId) }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not load accepted edits." }, { status: 500 });
  }
}
