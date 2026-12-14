import { NextResponse } from "next/server";
import { z } from "zod";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/security/auth-request";

const activeStatus = z.enum(["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED"]);
const identifier = z.string().trim().min(1).max(128);
const itemSchema = z.object({
  id: identifier,
  status: z.enum([...activeStatus.options, "ARCHIVED"]),
  applicationUpdatedAt: z.iso.datetime().nullable(),
  eventId: identifier.optional(),
});
const batchSchema = z.object({
  action: z.enum(["archive", "undo"]),
  items: z.array(itemSchema).min(1).max(40),
});

async function changeStatus(
  userId: string,
  action: "archive" | "undo",
  item: z.infer<typeof itemSchema>
) {
  const { id: jobId, status, eventId } = item;
  const expected = item.applicationUpdatedAt ? new Date(item.applicationUpdatedAt) : null;
  if (action === "archive" && (status === "ARCHIVED" || (!expected && status !== "SAVED"))) return null;

  return prisma.$transaction(async (tx) => {
    const scope = { userId, jobId, job: sharedOrSelfJobWhere(userId) };
    let nextStatus = "ARCHIVED";
    let applicationId: string | undefined;
    if (action === "undo") {
      if (status !== "ARCHIVED" || !expected) return null;
      const archive = await tx.applicationEvent.findFirst({
        where: {
          ...(eventId ? { id: eventId } : {}),
          application: scope,
          toStatus: "ARCHIVED",
          at: expected,
        },
        select: { applicationId: true, fromStatus: true },
      });
      if (!archive) return null;
      const previous = activeStatus.safeParse(archive.fromStatus);
      if (!previous.success) return null;
      nextStatus = previous.data;
      applicationId = archive.applicationId;
    }

    // Tie the event to this precise revision, even for changes in the same millisecond.
    const updatedAt = new Date(Math.max(Date.now(), (expected?.getTime() ?? 0) + 1));
    const data = { status: nextStatus, updatedAt };
    let saved;
    if (expected) {
      [saved] = await tx.jobApplication.updateManyAndReturn({
        where: { ...scope, id: applicationId, status, updatedAt: expected },
        data,
        select: { id: true },
      });
    } else {
      const owned = await tx.job.findFirst({
        where: { id: jobId, userId },
        select: { id: true },
      });
      if (!owned) return null;
      // A concurrent first save wins the unique (userId, jobId) constraint.
      [saved] = await tx.jobApplication.createManyAndReturn({
        data: [{ userId, jobId, ...data }],
        skipDuplicates: true,
        select: { id: true },
      });
    }
    if (!saved) return null;
    const event = await tx.applicationEvent.create({
      data: { applicationId: saved.id, fromStatus: status, toStatus: nextStatus, at: updatedAt },
      select: { id: true },
    });
    return { status: nextStatus, applicationUpdatedAt: updatedAt.toISOString(), eventId: event.id };
  });
}

export async function POST(request: Request) {
  const userId = await requireUserId(request);
  if (userId instanceof NextResponse) return userId;

  const parsed = batchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid bulk archive request" }, { status: 400 });
  }

  const { action, items } = parsed.data;
  const seen = new Set<string>();
  const results = [];
  for (const item of items) {
    const { id } = item;
    if (seen.has(id)) continue;
    seen.add(id);
    try {
      const change = await changeStatus(userId, action, item);
      results.push(change ? { id, ok: true, ...change } : { id, ok: false, reason: "unavailable" });
    } catch {
      results.push({ id, ok: false, reason: "failed" });
    }
  }
  return NextResponse.json({ results });
}
