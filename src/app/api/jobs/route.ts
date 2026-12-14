import { NextResponse } from "next/server";
import { CreateJobSchema } from "@/lib/jd-parser/types";
import { createJob, getJobsList, type JobStatus } from "@/lib/db/jobs";
import { sanitizeError } from "@/lib/ai/redact";
import { isPostedWithinParam } from "@/lib/jobs/posted-within";
import { isCalendarDate } from "@/lib/jobs/application-dates";
import { isWorkplaceFilter } from "@/lib/ingestion/helpers";
import { getRequestUserId, requireUserId } from "@/lib/security/auth-request";

const JOB_STATUSES: JobStatus[] = [
  "SAVED",
  "APPLIED",
  "INTERVIEWING",
  "OFFER",
  "REJECTED",
  "ARCHIVED",
];

function parseStatusParam(raw: string | null): JobStatus | JobStatus[] | "ALL" | undefined {
  if (!raw || raw === "ALL") return "ALL";
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const valid = parts.filter((s): s is JobStatus => JOB_STATUSES.includes(s as JobStatus));
  if (valid.length === 0) return "ALL";
  return valid.length === 1 ? valid[0] : valid;
}

export async function GET(request: Request) {
  try {
    const viewerUserId = await getRequestUserId(request);
    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") || "1");
    const limit = Number(url.searchParams.get("limit") || "40");
    const q = url.searchParams.get("q") || undefined;
    const location = url.searchParams.get("location") || undefined;
    const postedRaw = url.searchParams.get("postedWithin");
    const workplaceRaw = url.searchParams.get("workplace");
    const scopeRaw = url.searchParams.get("scope");
    const due = url.searchParams.get("due") ?? "all";
    const today = url.searchParams.get("today");
    if (url.searchParams.get("summary") === "schedule") {
      if (!viewerUserId || !isCalendarDate(today)) {
        return NextResponse.json({ success: false }, { status: viewerUserId ? 400 : 401 });
      }
      const result = await getJobsList({ scope: "tracked", userId: viewerUserId, scheduleDay: today });
      return NextResponse.json({ success: true, data: result.meta.schedule }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    const filterDates = due !== "all";
    if (filterDates && (!["today", "overdue", "upcoming", "undated"].includes(due) || !isCalendarDate(today))) {
      return NextResponse.json({ success: false, error: "Invalid due filter or local date." }, { status: 400 });
    }
    const result = await getJobsList({
      ...(filterDates && today ? { due, today } : {}),
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 40,
      q,
      location,
      workplace: isWorkplaceFilter(workplaceRaw) ? workplaceRaw : "all",
      status: parseStatusParam(url.searchParams.get("status")),
      postedWithin: isPostedWithinParam(postedRaw) ? postedRaw : "all",
      scope: scopeRaw === "tracked" ? "tracked" : undefined,
      userId: viewerUserId,
    });
    return NextResponse.json({
      success: true,
      data: result.data,
      meta: result.meta,
      guest: !viewerUserId,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch jobs", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const gated = await requireUserId(request);
    if (gated instanceof NextResponse) return gated;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    const validation = CreateJobSchema.safeParse(body);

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

    const { personal: _personal, ...jobInput } = validation.data;
    const job = await createJob({
      ...jobInput,
      userId: gated,
    });
    return NextResponse.json({ success: true, data: job }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to create job", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
