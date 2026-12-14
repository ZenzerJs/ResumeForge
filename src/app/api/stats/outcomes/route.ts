import { NextResponse } from "next/server";
import {
  emptyOutcomeCohort,
  parseOutcomeDateBoundary,
  type OutcomeDateWindow,
} from "@/lib/applications/outcome-insights";
import { getOutcomeStats } from "@/lib/db/stats";
import { getRequestUserId } from "@/lib/security/auth-request";

function readOutcomeWindow(searchParams: URLSearchParams): { window?: OutcomeDateWindow; error?: string } {
  const fromRaw = searchParams.get("from")
    ?? searchParams.get("submittedAfter")
    ?? searchParams.get("submittedFrom")
    ?? searchParams.get("startDate")
    ?? searchParams.get("start");
  const toRaw = searchParams.get("to")
    ?? searchParams.get("submittedBefore")
    ?? searchParams.get("submittedTo")
    ?? searchParams.get("endDate")
    ?? searchParams.get("end");

  try {
    const from = fromRaw ? parseOutcomeDateBoundary(fromRaw, "start") : null;
    const to = toRaw ? parseOutcomeDateBoundary(toRaw, "end") : null;
    if (from && to && from.getTime() > to.getTime()) {
      return { error: "The outcome date window starts after it ends" };
    }
    return { window: { from, to } };
  } catch {
    return { error: "Invalid outcome date window. Use YYYY-MM-DD or an ISO datetime." };
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsedWindow = readOutcomeWindow(searchParams);
  if (parsedWindow.error) {
    return NextResponse.json({ success: false, error: parsedWindow.error }, { status: 400 });
  }
  const window = parsedWindow.window ?? {};

  const userId = await getRequestUserId(request);
  if (!userId) {
    return NextResponse.json({
      success: true,
      guest: true,
      data: {
        funnel: { SAVED: 0, APPLIED: 0, INTERVIEWING: 0, OFFER: 0, REJECTED: 0 },
        interviewRate: 0,
        medianResponseDays: null,
        variants: [],
        recentEvents: [],
        cohort: emptyOutcomeCohort(window),
      },
    });
  }
  const data = await getOutcomeStats(userId, window);
  return NextResponse.json({ success: true, guest: false, data });
}
