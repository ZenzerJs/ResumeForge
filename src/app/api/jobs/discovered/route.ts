import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  matchesPostedWithin,
  isPostedWithinParam,
  type PostedWithin,
} from "@/lib/jobs/posted-within";
import { isBoardEligible, jobMaxAgeDays } from "@/lib/jobs/expiry";
import { sanitizeError } from "@/lib/ai/redact";

const WITHIN_DAYS: Record<Exclude<PostedWithin, "all">, number> = {
  "1d": 1,
  "3d": 3,
  "7d": 7,
  "30d": 30,
};

const RESULT_LIMIT = 200;
const DISCOVERED_JOB_SELECT = {
  id: true,
  externalId: true,
  company: true,
  roleTitle: true,
  location: true,
  applyUrl: true,
  datePosted: true,
  datePostedAt: true,
  jobType: true,
  extractedKeywords: true,
  isClosed: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DiscoveredJobSelect;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") || "").trim();
    const filter = searchParams.get("filter") || "all"; // all | open | closed
    const postedRaw = searchParams.get("postedWithin") || "all";
    const postedWithin: PostedWithin = isPostedWithinParam(postedRaw) ? postedRaw : "all";

    const where: Prisma.DiscoveredJobWhereInput = {};
    const andFilters: Prisma.DiscoveredJobWhereInput[] = [];

    if (filter === "open") {
      where.isClosed = false;
    } else if (filter === "closed") {
      where.isClosed = true;
    }

    if (search) {
      andFilters.push({
        OR: [
          { company: { contains: search, mode: "insensitive" } },
          { roleTitle: { contains: search, mode: "insensitive" } },
          { location: { contains: search, mode: "insensitive" } },
        ],
      });
    }

    const now = new Date();
    const boardCutoff = new Date(now.getTime() - jobMaxAgeDays() * 86_400_000);
    const postedCutoff =
      postedWithin !== "all"
        ? new Date(now.getTime() - WITHIN_DAYS[postedWithin] * 86_400_000)
        : null;
    const effectiveCutoff =
      postedCutoff && postedCutoff.getTime() > boardCutoff.getTime()
        ? postedCutoff
        : boardCutoff;

    andFilters.push({
      OR: [
        { datePostedAt: { gte: effectiveCutoff } },
        // Legacy rows can have a newer absolute posting date than their capture.
        { datePostedAt: null },
      ],
    });
    where.AND = andFilters;

    type Row = Prisma.DiscoveredJobGetPayload<{ select: typeof DISCOVERED_JOB_SELECT }>;
    const filtered: Row[] = [];
    // Dated rows are already eligible. Only legacy rows can require another page.
    let after: Prisma.DiscoveredJobWhereInput | undefined;
    while (filtered.length < RESULT_LIMIT) {
      const rows: Row[] = await prisma.discoveredJob.findMany({
        where: after ? { AND: [where, after] } : where,
        select: DISCOVERED_JOB_SELECT,
        orderBy: [
          { datePostedAt: { sort: "desc", nulls: "last" } },
          { createdAt: "desc" },
          { id: "desc" },
        ],
        take: RESULT_LIMIT,
      });
      for (const row of rows) {
        if (row.datePostedAt == null && (
          !isBoardEligible(row.datePosted, row.createdAt, now) ||
          !matchesPostedWithin(row.datePosted, postedWithin, now, row.createdAt)
        )) continue;
        filtered.push(row);
        if (filtered.length === RESULT_LIMIT) break;
      }
      if (rows.length < RESULT_LIMIT || filtered.length === RESULT_LIMIT) break;
      const last = rows[rows.length - 1];
      after = {
        datePostedAt: null,
        OR: [
          { createdAt: { lt: last.createdAt } },
          { createdAt: last.createdAt, id: { lt: last.id } },
        ],
      };
    }

    return NextResponse.json(
      {
        success: true,
        data: filtered,
        meta: { postedWithin, filter, count: filtered.length },
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch discovered jobs", message: sanitizeError(err) },
      { status: 500 },
    );
  }
}
