import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  filterByPostedWithin,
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
        {
          AND: [
            { datePostedAt: null },
            { createdAt: { gte: effectiveCutoff } },
          ],
        },
      ],
    });

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const rows = await prisma.discoveredJob.findMany({
      where,
      select: DISCOVERED_JOB_SELECT,
      orderBy: [
        { datePostedAt: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      take: 200,
    });

    const datedRows = rows.filter((j) => j.datePostedAt != null);
    const legacyRows = rows.filter((j) => j.datePostedAt == null);
    const eligibleLegacyRows =
      legacyRows.length > 0
        ? filterByPostedWithin(
            legacyRows.filter((j) => isBoardEligible(j.datePosted, j.createdAt, now)),
            postedWithin,
            (j) => j.datePosted,
            (j) => j.createdAt,
            now,
          )
        : [];
    const filtered = [...datedRows, ...eligibleLegacyRows];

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
