import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createVerifiedEvidenceRegistry,
  InvalidPatchCitationError,
  resolvePatchCitationReferences,
  type PatchCitationInput,
} from "@/lib/ai/patch-schema";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";
import { hasUnverifiedMarker } from "@/lib/matching/matcher";
import { prisma } from "@/lib/prisma";
import { getRequestUserId } from "@/lib/security/auth-request";

type Context = { params: Promise<{ id: string }> };
const restoreSchema = z.object({
  id: z.string().trim().min(1),
  updatedAt: z.string().datetime(),
}).strict();

function error(status: number, message = "This version is unavailable. Refresh and choose another version.") {
  return NextResponse.json({ error: message }, { status });
}

function owned(userId: string) {
  return { masterResume: { userId, isMaster: true }, job: sharedOrSelfJobWhere(userId) };
}

const scopeFields = { id: true, masterResumeId: true, jobId: true, createdAt: true } as const;
function priorVersions(
  current: Prisma.ResumeVariantGetPayload<{ select: typeof scopeFields }>,
  userId: string,
) {
  return {
    ...owned(userId),
    masterResumeId: current.masterResumeId,
    jobId: current.jobId,
    id: { not: current.id },
    createdAt: { lte: current.createdAt },
  };
}

function references(patch: {
  citations: { evidenceId: string | null; bulletId: string | null }[];
  evidenceCitations: string;
}): PatchCitationInput[] {
  if (patch.citations.length) {
    return patch.citations.map(({ evidenceId, bulletId }) => ({
      evidenceId: evidenceId ?? undefined,
      bulletId: bulletId ?? undefined,
    }));
  }
  try {
    return z.array(z.string()).parse(JSON.parse(patch.evidenceCitations));
  } catch {
    return [];
  }
}

async function acceptedCitations(tx: Prisma.TransactionClient, variantId: string, userId: string) {
  const patches = await tx.patch.findMany({
    where: { variantId, status: "ACCEPTED", variant: owned(userId) },
    select: {
      targetSection: true, afterContent: true, evidenceCitations: true,
      citations: { select: { evidenceId: true, bulletId: true } },
    },
  });
  const proposals = patches.map(patch => ({ patch, refs: references(patch) }));
  const ids = proposals.flatMap(({ refs }) => refs.flatMap(ref =>
    typeof ref === "string" ? [ref] : [ref.evidenceId, ref.bulletId].filter((id): id is string => !!id)
  ));
  if (!ids.length) return [];
  const items = await tx.evidenceItem.findMany({
    where: {
      userId, status: "verified",
      OR: [{ id: { in: ids } }, { bullets: { some: { id: { in: ids } } } }],
    },
    select: {
      id: true, userId: true, status: true, title: true, verifiedSummary: true,
      bullets: {
        where: { id: { in: ids }, verified: true },
        select: { id: true, evidenceId: true, verified: true, text: true },
      },
    },
  });
  const registry = createVerifiedEvidenceRegistry(items, userId);
  const byId = new Map(items.map(item => [item.id, item]));
  return proposals.flatMap(({ patch, refs }) => {
    try {
      // Resolve the entire patch before displaying any of its supporting excerpts.
      return resolvePatchCitationReferences(refs, registry).flatMap(({ evidenceId, bulletId }) => {
        const parentId = bulletId ? registry.bulletToEvidenceId.get(bulletId) : evidenceId;
        const item = parentId && byId.get(parentId);
        if (!item || hasUnverifiedMarker(item.title) || hasUnverifiedMarker(item.verifiedSummary)) return [];
        const text = bulletId ? item.bullets.find(b => b.id === bulletId)?.text : item.verifiedSummary;
        if (!text?.trim() || hasUnverifiedMarker(text)) return [];
        return [{ section: patch.targetSection, after: patch.afterContent, title: item.title, text }];
      });
    } catch (cause) {
      if (cause instanceof InvalidPatchCitationError) return [];
      throw cause;
    }
  });
}

export async function GET(request: Request, { params }: Context) {
  try {
    const userId = await getRequestUserId(request);
    const { id } = await params;
    if (!userId || !id.trim()) return error(404);
    return await prisma.$transaction(async tx => {
      const current = await tx.resumeVariant.findFirst({
        where: { id, ...owned(userId) },
        select: {
          ...scopeFields,
          masterResume: { select: { title: true, typstSource: true, updatedAt: true } },
        },
      });
      if (!current) return error(404);
      const versions = await tx.resumeVariant.findMany({
        where: priorVersions(current, userId),
        select: { id: true, variantTitle: true, typstContent: true, updatedAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
      const master = current.masterResume;
      const baselines = [
        { id: "master", title: master.title, source: master.typstSource, updatedAt: master.updatedAt },
        ...versions.map(v => ({ id: v.id, title: v.variantTitle, source: v.typstContent, updatedAt: v.updatedAt })),
      ].filter(v => v.source.trim());
      const citations = await acceptedCitations(tx, current.id, userId);
      return NextResponse.json({ baselines, citations }, { headers: { "Cache-Control": "private, no-store" } });
    }, { isolationLevel: "RepeatableRead" });
  } catch {
    return error(500, "Could not load versions. Try again.");
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const userId = await getRequestUserId(request);
    const { id } = await params;
    if (!userId || !id.trim()) return error(404);
    const parsed = restoreSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(400, "Choose a version to restore.");
    const { id: baselineId, updatedAt } = parsed.data;
    return await prisma.$transaction(async tx => {
      const current = await tx.resumeVariant.findFirst({
        where: { id, ...owned(userId) },
        select: scopeFields,
      });
      if (!current || current.id === baselineId) return error(404);
      const source = baselineId === "master"
        ? await tx.resume.findFirst({
            where: { id: current.masterResumeId, userId, isMaster: true },
            select: { title: true, typstSource: true, updatedAt: true, factSnapshot: true },
          })
        : await tx.resumeVariant.findFirst({
            where: { AND: [priorVersions(current, userId), { id: baselineId }] },
            select: { variantTitle: true, typstContent: true, updatedAt: true, factSnapshot: true },
          });
      if (!source) return error(404);
      const typstContent = "typstSource" in source ? source.typstSource : source.typstContent;
      if (!typstContent.trim()) return error(404);
      if (source.updatedAt.toISOString() !== updatedAt) {
        return error(409, "This version changed. Refresh and review it before restoring.");
      }
      const draft = await tx.resumeVariant.create({
        data: {
          masterResumeId: current.masterResumeId,
          jobId: current.jobId,
          variantTitle: `Restored · ${"title" in source ? source.title : source.variantTitle}`,
          typstContent,
          status: "DRAFT",
          factSnapshot: source.factSnapshot ?? undefined,
        },
        select: { id: true },
      });
      return NextResponse.json(draft, { status: 201 });
    }, { isolationLevel: "Serializable" });
  } catch {
    return error(500, "Could not restore this version. Refresh and try again.");
  }
}
