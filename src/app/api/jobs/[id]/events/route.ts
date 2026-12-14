import { NextResponse } from "next/server";
import {
  ApplicationEventInputSchema,
  normalizeApplicationEvent,
} from "@/lib/applications/event-history";
import {
  ApplicationInputError,
  listApplicationEvents,
  recordJobApplicationEvent,
} from "@/lib/db/applications";
import { sanitizeError } from "@/lib/ai/redact";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/security/auth-request";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;
    const { id } = await params;
    const events = await listApplicationEvents(userId, id);
    if (!events) {
      return NextResponse.json({ success: false, error: "Job posting not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: { events } });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch application events", message: sanitizeError(err) },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;
    const { id } = await params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const canonicalBody = body && typeof body === "object" && !Array.isArray(body) && (body as { eventType?: unknown }).eventType === "rejected"
      ? { ...(body as Record<string, unknown>), eventType: "rejection" }
      : body;
    const validation = ApplicationEventInputSchema.safeParse(canonicalBody);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid application event payload",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction((tx) => recordJobApplicationEvent(userId, id, validation.data, tx));
    if (!result) {
      return NextResponse.json({ success: false, error: "Job posting not found" }, { status: 404 });
    }
    const event = normalizeApplicationEvent(result.applicationEvent, id);
    return NextResponse.json({
      success: true,
      data: {
        event,
        replayed: result.eventReplayed,
        application: {
          id: result.id,
          status: result.status,
          appliedAt: result.appliedAt,
          variantId: result.variantId,
          updatedAt: result.updatedAt,
        },
      },
    });
  } catch (err) {
    if (err instanceof ApplicationInputError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { success: false, error: "Failed to record application event", message: sanitizeError(err) },
      { status: 500 },
    );
  }
}
