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
    // Fold by external ID before doing any writes: repeated rows in one feed can
    // describe the same listing with different locations or open/closed states.
    type Snapshot = (typeof existingRows)[number];
    const desiredById = new Map<string, Snapshot>();
    for (const job of parsedJobs) {
      const prior = desiredById.get(job.externalId) ?? existingByExternalId.get(job.externalId);
      const createdAt = prior?.createdAt ?? capturedAt;
      const datePosted = prior
        ? stablePostingDate(prior.datePosted, job.datePosted, createdAt, capturedAt)
        : initialPostingDate(job.datePosted, capturedAt);
      const postedAt = postingTime(datePosted, createdAt, capturedAt);
      desiredById.set(job.externalId, {
        externalId: job.externalId,
        company: job.company,
        roleTitle: job.roleTitle,
        location: job.location,
        applyUrl: isSafeHref(job.applyUrl) ? job.applyUrl : "",
        datePosted,
        datePostedAt: Number.isFinite(postedAt.getTime()) ? postedAt : null,
        isClosed: job.isClosed,
        createdAt,
      });
    }

    const toCreate = [];
    const toUpdate: Array<ReturnType<typeof prisma.discoveredJob.update>> = [];
    for (const { externalId, createdAt, ...fields } of desiredById.values()) {
      const existing = existingByExternalId.get(externalId);
      if (!existing) {
        toCreate.push({ externalId, createdAt, ...fields, jobType });
      } else if (
        existing.company !== fields.company ||
        existing.roleTitle !== fields.roleTitle ||
        existing.location !== fields.location ||
        existing.applyUrl !== fields.applyUrl ||
        existing.datePosted !== fields.datePosted ||
        (existing.datePostedAt ? new Date(existing.datePostedAt).getTime() : null) !==
          (fields.datePostedAt?.getTime() ?? null) ||
        existing.isClosed !== fields.isClosed
      ) {
        toUpdate.push(prisma.discoveredJob.update({
          where: { externalId },
          data: { ...fields, updatedAt: capturedAt },
        }));
      }
    }

    if (toCreate.length > 0) {
      await prisma.discoveredJob.createMany({ data: toCreate, skipDuplicates: true });
    }
    const BATCH_SIZE = 50;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      await prisma.$transaction(toUpdate.slice(i, i + BATCH_SIZE));
    }

    return NextResponse.json({
      success: true,
      processed: parsedJobs.length,
    });
  } catch (err) {
    console.error("Pitt CSC Sync error:", sanitizeError(err));
    return NextResponse.json(
      { success: false, error: "Failed to sync Pitt CSC jobs", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
