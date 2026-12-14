import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getRequestUserId } from "@/lib/security/auth-request";

const headers = { "Cache-Control": "private, no-store" };
const searchInput = z.object({
  query: z.string().trim().max(100).refine((value) => !value.includes("\0")),
});
const perKind = 3;
const jobLabel = { id: true, roleTitle: true, company: true } as const;

export async function POST(request: Request) {
  try {
    const userId = await getRequestUserId(request);
    if (!userId) return NextResponse.json({ items: [] }, { headers });

    const input = searchInput.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return NextResponse.json({ error: "Invalid search query" }, { status: 400, headers });
    }
    const { query } = input.data;
    if (!query) return NextResponse.json({ items: [] }, { headers });

    // PostgreSQL ILIKE treats %, _ and backslash specially. Search for literal text.
    const match = { contains: query.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
    const active = { not: "ARCHIVED" };
    const visibleJob = {
      status: active,
      OR: [
        { userId, applications: { none: { userId, status: "ARCHIVED" } } },
        { userId: null, applications: { some: { userId, status: active } } },
      ],
    };
    const [jobs, variants, evidence, resumes] = await Promise.all([
      prisma.job.findMany({
        where: { AND: [visibleJob, { OR: [{ roleTitle: match }, { company: match }] }] },
        select: jobLabel,
        orderBy: { createdAt: "desc" },
        take: perKind,
      }),
      prisma.resumeVariant.findMany({
        where: { masterResume: { userId }, job: visibleJob, status: active, variantTitle: match },
        select: { id: true, variantTitle: true, job: { select: { roleTitle: true, company: true } } },
        orderBy: { updatedAt: "desc" },
        take: perKind,
      }),
      prisma.evidenceItem.findMany({
        where: { userId, status: { not: "archived" }, title: match },
        select: { id: true, title: true, organization: true },
        orderBy: { updatedAt: "desc" },
        take: perKind,
      }),
      prisma.resume.findMany({
        where: { userId, title: match },
        select: { id: true, title: true },
        orderBy: { updatedAt: "desc" },
        take: perKind,
      }),
    ]);

    const items = [
      ...jobs.map(({ id, roleTitle, company }) => ({
        kind: "job", id,
        title: roleTitle?.trim() || company?.trim() || "Untitled job",
        context: roleTitle?.trim() ? company?.trim() || undefined : undefined,
      })),
      ...variants.map(({ id, variantTitle, job }) => ({
        kind: "variant", id,
        title: variantTitle.trim() || "Untitled variant",
        context: [job.roleTitle?.trim(), job.company?.trim()].filter(Boolean).join(" · ") || undefined,
      })),
      ...evidence.map(({ id, title, organization }) => ({
        kind: "evidence", id, title: title.trim(), context: organization?.trim() || undefined,
      })),
      ...resumes.map(({ id, title }) => ({ kind: "resume", id, title: title.trim() })),
    ];
    return NextResponse.json({ items }, { headers });
  } catch {
    return NextResponse.json({ error: "Could not search records" }, { status: 500, headers });
  }
}
