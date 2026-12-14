import { NextResponse } from "next/server";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";
import { prisma } from "@/lib/prisma";
import { getRequestUserId } from "@/lib/security/auth-request";
import { isValidContextId } from "@/lib/tailor/application-context";

const headers = { "Cache-Control": "private, no-store" };
const MAX_RECENT = 6;

export async function GET(request: Request) {
  try {
    const userId = await getRequestUserId(request);
    if (!userId) return NextResponse.json({ items: [] }, { headers });

    const refs: { kind: "job" | "variant"; id: string }[] = [];
    for (const [kind, id] of new URL(request.url).searchParams) {
      if ((kind !== "job" && kind !== "variant") || !isValidContextId(id)) continue;
      if (refs.some((ref) => ref.kind === kind && ref.id === id)) continue;
      refs.push({ kind, id });
      if (refs.length === MAX_RECENT) break;
    }

    const jobIds = refs.filter((ref) => ref.kind === "job").map((ref) => ref.id);
    const variantIds = refs.filter((ref) => ref.kind === "variant").map((ref) => ref.id);
    const visibleJob = {
      ...sharedOrSelfJobWhere(userId),
      status: { not: "ARCHIVED" },
      applications: { none: { userId, status: "ARCHIVED" } },
    };
    const [jobs, variants] = await Promise.all([
      jobIds.length
        ? prisma.job.findMany({
            where: { id: { in: jobIds }, ...visibleJob },
            select: { id: true, roleTitle: true, company: true },
          })
        : [],
      variantIds.length
        ? prisma.resumeVariant.findMany({
            where: { id: { in: variantIds }, masterResume: { userId }, job: visibleJob },
            select: { id: true, variantTitle: true },
          })
        : [],
    ]);

    const items = refs.flatMap((ref) => {
      if (ref.kind === "variant") {
        const variant = variants.find(({ id }) => id === ref.id);
        return variant ? [{ ...ref, title: variant.variantTitle.trim() || "Untitled variant" }] : [];
      }
      const job = jobs.find(({ id }) => id === ref.id);
      if (!job) return [];
      const role = job.roleTitle?.trim();
      const company = job.company?.trim();
      const title = role && company ? `${role} (${company})` : role || company || "Untitled job";
      return [{ ...ref, title }];
    });
    return NextResponse.json({ items }, { headers });
  } catch {
    return NextResponse.json({ error: "Could not load recent items" }, { status: 500, headers });
  }
}
