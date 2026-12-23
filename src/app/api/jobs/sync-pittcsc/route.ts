import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import { parsePittCSCMarkdown } from "@/lib/ingestion/pittcsc-parser";
import { sanitizeError } from "@/lib/ai/redact";
import { isSafeHref } from "@/lib/security/safe-fetch";
import { initialPostingDate, postingTime, stablePostingDate } from "@/lib/jobs/expiry";

export async function POST(req: Request) {
  try {
    const requiredSecret = process.env.JOB_SYNC_SECRET?.trim();
    if (!requiredSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const authHeader = req.headers.get("Authorization");
    const expectedHeader = `Bearer ${requiredSecret}`;
    const authBuf = Buffer.from(authHeader || "");
    const expBuf = Buffer.from(expectedHeader);

    if (
      !authHeader ||
      authBuf.length !== expBuf.length ||
      !timingSafeEqual(authBuf, expBuf)
    ) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsedBody = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const rawMarkdown = parsedBody.rawMarkdown;
    const jobType = typeof parsedBody.jobType === "string" && parsedBody.jobType ? parsedBody.jobType : "Internship";
    if (!rawMarkdown || typeof rawMarkdown !== "string") {
      return NextResponse.json({ error: "rawMarkdown is required" }, { status: 400 });
    }

    const parsedJobs = parsePittCSCMarkdown(rawMarkdown);
    const externalIds = Array.from(new Set(parsedJobs.map((j) => j.externalId)));
    const existingRows =
      externalIds.length > 0
        ? await prisma.discoveredJob.findMany({
            where: { externalId: { in: externalIds } },
            select: {
              externalId: true,
              company: true,
              roleTitle: true,
              location: true,
              applyUrl: true,
              datePosted: true,
              datePostedAt: true,
              isClosed: true,
              createdAt: true,
            },
          })
        : [];
    const existingByExternalId = new Map(existingRows.map((row) => [row.externalId, row]));

    const capturedAt = new Date();
    const toCreate: Array<{
      externalId: string;
      company: string;
      roleTitle: string;
      location: string;
      applyUrl: string;
      datePosted: string | null;
      datePostedAt: Date | null;
      jobType: string;
      isClosed: boolean;
      createdAt: Date;
    }> = [];
    const toUpdate: Array<ReturnType<typeof prisma.discoveredJob.update>> = [];

    for (const job of parsedJobs) {
      const applyUrl = isSafeHref(job.applyUrl) ? job.applyUrl : "";
      const existing = existingByExternalId.get(job.externalId);
      if (existing) {
        const nextDatePosted = stablePostingDate(
          existing.datePosted,
          job.datePosted,
          existing.createdAt,
          capturedAt,
        );
        const postedAt = postingTime(nextDatePosted, existing.createdAt, capturedAt);
        const nextDatePostedAt = Number.isFinite(postedAt.getTime()) ? postedAt : null;
        const datePostedAtChanged =
          (nextDatePostedAt ? nextDatePostedAt.getTime() : null) !==
          (existing.datePostedAt ? new Date(existing.datePostedAt).getTime() : null);

        const hasChanged =
          existing.company !== job.company ||
          existing.roleTitle !== job.roleTitle ||
          existing.location !== job.location ||
          existing.applyUrl !== applyUrl ||
          existing.datePosted !== nextDatePosted ||
          datePostedAtChanged ||
          existing.isClosed !== job.isClosed;

        if (!hasChanged) {
          continue;
        }

        toUpdate.push(
          prisma.discoveredJob.update({
            where: { externalId: job.externalId },
            data: {
              company: job.company,
              roleTitle: job.roleTitle,
              location: job.location,
              applyUrl,
              datePosted: nextDatePosted,
              datePostedAt: nextDatePostedAt,
              isClosed: job.isClosed,
              updatedAt: capturedAt,
            },
          }),
        );
        existingByExternalId.set(job.externalId, {
          ...existing,
          company: job.company,
          roleTitle: job.roleTitle,
          location: job.location,
          applyUrl,
          datePosted: nextDatePosted,
          datePostedAt: nextDatePostedAt,
          isClosed: job.isClosed,
        });
      } else {
        const nextDatePosted = initialPostingDate(job.datePosted, capturedAt);
        const postedAt = postingTime(nextDatePosted, capturedAt, capturedAt);
        toCreate.push({
          externalId: job.externalId,
          company: job.company,
          roleTitle: job.roleTitle,
          location: job.location,
          applyUrl,
          datePosted: nextDatePosted,
          datePostedAt: Number.isFinite(postedAt.getTime()) ? postedAt : null,
          jobType,
          isClosed: job.isClosed,
          createdAt: capturedAt,
        });
      }
    }

    if (toCreate.length > 0) {
      await prisma.discoveredJob.createMany({ data: toCreate, skipDuplicates: true });
    }
    const BATCH_SIZE = 50;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      await prisma.$transaction(toUpdate.slice(i, i + BATCH_SIZE));
    }

    const upsertCount = parsedJobs.length;


    return NextResponse.json({
      success: true,
      processed: upsertCount,
    });
  } catch (err) {
    console.error("Pitt CSC Sync error:", sanitizeError(err));
    return NextResponse.json(
      { success: false, error: "Failed to sync Pitt CSC jobs", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
