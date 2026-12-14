import { z } from "zod";
import { PatchProposalSchema } from "@/lib/ai/patch-schema";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";
import { prisma } from "@/lib/prisma";

const jobSelect = { id: true, company: true, roleTitle: true } as const;
type Job = { id: string; company: string | null; roleTitle: string | null };
type Version = { id: string; title: string; date: string };
export type EvidenceUsage = {
  accepted: (Job & { versions: Version[] })[];
  suggested: Job[];
};

function legacyIds(raw: string): string[] {
  try {
    return z.array(z.string()).parse(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function getEvidenceUsage(userId: string) {
  const owner = { masterResume: { userId }, job: sharedOrSelfJobWhere(userId) };
  const [items, patches, batches] = await Promise.all([
    prisma.evidenceItem.findMany({
      where: { userId },
      select: { id: true, status: true, bullets: { select: { id: true, verified: true } } },
    }),
    prisma.patch.findMany({
      where: { status: "ACCEPTED", operation: { not: "REPORT_GAP" }, variant: owner },
      select: {
        evidenceCitations: true,
        citations: { select: { evidenceId: true, bulletId: true } },
        variant: { select: { id: true, variantTitle: true, createdAt: true, job: { select: jobSelect } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.patchProposalBatch.findMany({
      where: { ...owner, userId, status: "OPEN", expiresAt: { gt: new Date() } },
      select: { proposals: true, job: { select: jobSelect } },
    }),
  ]);

  // Preserve citations through archive. Only verified sources qualify for new suggestions.
  const byId = new Map(items.map(item => [item.id, item]));
  const bullets = new Map(items.flatMap(item => item.bullets.map(b =>
    [b.id, { parent: item.id, verified: b.verified }] as const
  )));
  function evidenceIds(
    citations: { evidenceId?: string | null; bulletId?: string | null }[],
    legacy: string[],
    suggested = false,
  ) {
    const ids = new Set<string>();
    const refs = citations.length ? citations :
      legacy.map(id => byId.has(id) ? { evidenceId: id } : { bulletId: id });
    for (const ref of refs) {
      const bullet = ref.bulletId ? bullets.get(ref.bulletId) : undefined;
      const id = ref.evidenceId ?? bullet?.parent;
      if (!id || !byId.has(id)) continue;
      if (ref.bulletId && (!bullet || bullet.parent !== id)) continue;
      if (suggested && (byId.get(id)?.status !== "verified" || bullet?.verified === false)) continue;
      ids.add(id);
    }
    return ids;
  }

  const rows = new Map<string, { accepted: Map<string, Job & { versions: Map<string, Version> }>; suggested: Map<string, Job> }>();
  function row(id: string) {
    let entry = rows.get(id);
    if (!entry) {
      entry = { accepted: new Map(), suggested: new Map() };
      rows.set(id, entry);
    }
    return entry;
  }
  for (const patch of patches) {
    const { job, id, variantTitle, createdAt } = patch.variant;
    for (const itemId of evidenceIds(patch.citations, patch.citations.length ? [] : legacyIds(patch.evidenceCitations))) {
      const { accepted } = row(itemId);
      const role = accepted.get(job.id) ?? { ...job, versions: new Map<string, Version>() };
      role.versions.set(id, { id, title: variantTitle, date: createdAt.toISOString() });
      accepted.set(job.id, role);
    }
  }
  for (const batch of batches) {
    if (!Array.isArray(batch.proposals)) continue;
    for (const raw of batch.proposals) {
      const proposal = PatchProposalSchema.safeParse(raw);
      if (!proposal.success || proposal.data.operation === "REPORT_GAP") continue;
      for (const id of evidenceIds(proposal.data.citations ?? [], proposal.data.evidenceIds, true)) {
        row(id).suggested.set(batch.job.id, batch.job);
      }
    }
  }
  return Array.from(rows, ([id, entry]) => ({
    id,
    accepted: Array.from(entry.accepted.values(), role => ({ ...role, versions: [...role.versions.values()] })),
    suggested: [...entry.suggested.values()],
  }));
}
