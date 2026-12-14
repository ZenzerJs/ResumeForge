import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sanitizeError } from "@/lib/ai/redact";
import { isSafeHref } from "@/lib/security/safe-fetch";
import { requireUserId } from "@/lib/security/auth-request";
import { computeJobDerivedColumns } from "@/lib/db/jobs";

export async function POST(req: Request) {
  try {
    const gated = await requireUserId(req);
    if (gated instanceof NextResponse) return gated;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const discoveredJobId =
      body && typeof body === "object" && "discoveredJobId" in body
        ? (body as { discoveredJobId?: unknown }).discoveredJobId
        : undefined;

    if (typeof discoveredJobId !== "string" || !discoveredJobId.trim()) {
      return NextResponse.json({ error: "discoveredJobId is required" }, { status: 400 });
    }

    const discovered = await prisma.discoveredJob.findUnique({
      where: { id: discoveredJobId },
    });

    if (!discovered) {
      return NextResponse.json({ error: "Discovered job not found" }, { status: 404 });
    }

    const rawDescription = `${discovered.roleTitle} at ${discovered.company} (${discovered.location}).${isSafeHref(discovered.applyUrl) ? ` Application Link: ${discovered.applyUrl}` : ""}`;
    const derived = computeJobDerivedColumns({
      company: discovered.company,
      roleTitle: discovered.roleTitle,
      rawDescription,
      notes: discovered.location ? `Location: ${discovered.location}` : null,
    });

    // Create active job record for tailoring & tracking
    const activeJob = await prisma.job.create({
      data: {
        userId: gated,
        company: discovered.company,
        roleTitle: discovered.roleTitle,
        rawDescription,
        source: "pittcsc_auto",
        status: "SAVED",
        ...derived,
      },
    });

    return NextResponse.json({ success: true, jobId: activeJob.id, data: activeJob });
  } catch (err) {
    console.error("Promote discovered job error:", sanitizeError(err));
    return NextResponse.json(
      { success: false, error: "Failed to promote job", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
