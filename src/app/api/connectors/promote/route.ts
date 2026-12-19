import { NextRequest, NextResponse } from "next/server";
import { promoteIngestedJobToTrackedJob } from "@/lib/connectors/orchestrator";
import { requireUserId } from "@/lib/security/auth-request";
import { redactError } from "@/lib/ai/redact";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUserId(req);
    if (auth instanceof Response) return auth;
    const userId = auth;

    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await req.json();
      body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const { ingestedJobId } = body || {};

    if (!ingestedJobId || typeof ingestedJobId !== "string") {
      return NextResponse.json(
        { success: false, error: "Missing or invalid ingestedJobId" },
        { status: 400 }
      );
    }

    const job = await promoteIngestedJobToTrackedJob(ingestedJobId, userId);

    return NextResponse.json({
      success: true,
      data: job,
    });
  } catch (err: unknown) {
    console.error("[API connectors/promote] Error:", redactError(err));
    const message = err instanceof Error ? err.message : "";
    if (message.includes("not found")) {
      return NextResponse.json(
        { success: false, error: message },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { success: false, error: "Failed to promote job" },
      { status: 500 }
    );
  }
}
