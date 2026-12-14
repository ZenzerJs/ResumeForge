import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { resetMockStore } from "@/lib/db-mock";
import {
  computeJobDedupeKey,
  computeJobDerivedColumns,
  createJob,
  inferJobWorkplaceType,
} from "@/lib/db/jobs";
import {
  invalidateSessionVersionCache,
  sessionIsCurrent,
} from "@/lib/security/auth-request";
import { createSessionToken, readSessionToken } from "@/lib/security/session";
import { tokenizeHighlightedJd } from "@/lib/jd/highlight-keywords";
import { GET as getResumesRoute } from "@/app/api/resumes/route";
import { GET as getVariantsRoute } from "@/app/api/variants/route";
import { GET as getCoverLettersRoute } from "@/app/api/cover-letters/route";
import { GET as getEvidenceRoute } from "@/app/api/evidence/route";
import { GET as getStatsRoute } from "@/app/api/stats/route";

describe("DB & API performance optimizations (items 1, 2, 12, 13, 16, 23)", () => {
  beforeEach(() => {
    resetMockStore();
    invalidateSessionVersionCache();
    process.env.APP_ACCESS_SECRET = "test-perf-secret-1234567890";
  });

  it("computes promoted Job derived columns at write time", async () => {
    expect(inferJobWorkplaceType("Location: Remote (US)")).toBe("REMOTE");
    expect(inferJobWorkplaceType("Location: Austin, TX (Hybrid)")).toBe("HYBRID");
    expect(inferJobWorkplaceType("Location: New York, NY")).toBe("ON_SITE");
    expect(inferJobWorkplaceType("No location metadata")).toBe("UNSPECIFIED");

    const derived = computeJobDerivedColumns({
      company: "Acme Corp",
      roleTitle: "Senior Backend Engineer",
      rawDescription: "Build distributed PostgreSQL and TypeScript services.",
      notes: "Location: Remote (US)\nSalary: $180k - $210k\nPosted: 2d ago\nApply URL: https://boards.greenhouse.io/acme/jobs/12345",
      createdAt: new Date("2026-12-14T12:00:00Z"),
      now: new Date("2026-12-14T12:00:00Z"),
    });

    expect(derived.workplaceType).toBe("REMOTE");
    expect(derived.isPlaceholder).toBe(false);
    expect(derived.salaryLabel).toContain("180");
    expect(derived.postedAt).toBeInstanceOf(Date);
    expect(derived.dedupeKey).toBe(
      computeJobDedupeKey(
        "Acme Corp",
        "Senior Backend Engineer",
        "Location: Remote (US)\nSalary: $180k - $210k\nPosted: 2d ago\nApply URL: https://boards.greenhouse.io/acme/jobs/12345"
      )
    );

    const created = await createJob({
      company: "Acme Corp",
      roleTitle: "Senior Backend Engineer",
      rawDescription: "Build distributed PostgreSQL and TypeScript services.",
      notes: "Location: Remote (US)\nSalary: $180k - $210k",
    });
    expect(created.workplaceType).toBe("REMOTE");
    expect(created.isPlaceholder).toBe(false);
  });

  it("caches sessionVersion lookups for 20s and respects explicit invalidation", async () => {
    const user = await prisma.user.create({
      data: {
        email: "cache-test@example.com",
        username: "cache_test",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });

    const token = await createSessionToken(user.id, Date.now(), 0);
    expect(token).toBeTruthy();
    const payload = await readSessionToken(token);
    expect(payload).not.toBeNull();

    const spy = vi.spyOn(prisma.user, "findUnique");
    expect(await sessionIsCurrent(payload)).not.toBeNull();
    expect(await sessionIsCurrent(payload)).not.toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);

    await prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
    });
    invalidateSessionVersionCache(user.id);

    expect(await sessionIsCurrent(payload)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it("supports fields=summary, pagination, and private Cache-Control headers on list & stats endpoints", async () => {
    const user = await prisma.user.create({
      data: {
        email: "list-opt@example.com",
        username: "list_opt",
        passwordHash: "hash",
        sessionVersion: 0,
      },
    });
    const token = await createSessionToken(user.id, Date.now(), 0);
    const headers = { cookie: `rf_session=${token}` };

    const master = await prisma.resume.create({
      data: {
        title: "Master",
        typstSource: "= Master Resume\nBody text",
        isMaster: true,
        isProtected: true,
        userId: user.id,
      },
    });
    const job = await prisma.job.create({
      data: {
        company: "Beta",
        roleTitle: "Engineer",
        rawDescription: "Role description",
        userId: user.id,
      },
    });
    await prisma.resumeVariant.create({
      data: {
        masterResumeId: master.id,
        jobId: job.id,
        variantTitle: "Beta Variant",
        typstContent: "= Tailored Typst Source",
      },
    });
    await prisma.coverLetter.create({
      data: {
        userId: user.id,
        jobId: job.id,
        title: "Beta Cover Letter",
        openingParagraph: "Opening",
        bodyParagraphs: JSON.stringify(["Body"]),
        closingParagraph: "Closing",
        fullMarkdown: "# Full markdown",
      },
    });
    await prisma.evidenceItem.create({
      data: {
        userId: user.id,
        type: "experience",
        title: "Built search",
        verifiedSummary: "Built search engine",
        status: "verified",
      },
    });

    const resumesRes = await getResumesRoute(
      new Request("http://localhost/api/resumes?fields=summary&limit=10", { headers })
    );
    expect(resumesRes.headers.get("cache-control")).toContain("private");
    const resumesJson = await resumesRes.json();
    expect(resumesJson.success).toBe(true);
    expect(resumesJson.validationContext).toBeNull();
    expect(resumesJson.data).toHaveLength(1);
    expect("typstSource" in resumesJson.data[0]).toBe(false);

    const variantsRes = await getVariantsRoute(
      new Request("http://localhost/api/variants?fields=summary&limit=10", { headers })
    );
    expect(variantsRes.headers.get("cache-control")).toContain("private");
    const variantsJson = await variantsRes.json();
    expect(variantsJson.data).toHaveLength(1);
    expect("typstContent" in variantsJson.data[0]).toBe(false);

    const lettersRes = await getCoverLettersRoute(
      new Request("http://localhost/api/cover-letters?fields=summary&limit=10", { headers })
    );
    expect(lettersRes.headers.get("cache-control")).toContain("private");
    const lettersJson = await lettersRes.json();
    expect(lettersJson.data).toHaveLength(1);
    expect("fullMarkdown" in lettersJson.data[0]).toBe(false);

    const evidenceRes = await getEvidenceRoute(
      new Request("http://localhost/api/evidence?fields=summary&limit=1", { headers })
    );
    expect(evidenceRes.headers.get("cache-control")).toContain("private");
    const evidenceJson = await evidenceRes.json();
    expect(evidenceJson.data).toHaveLength(1);

    const statsRes = await getStatsRoute(
      new Request("http://localhost/api/stats", { headers })
    );
    expect(statsRes.headers.get("cache-control")).toContain("private");
  });

  it("tokenizes JD keywords identically across cached calls", () => {
    const first = tokenizeHighlightedJd("Experience with C++ and Node.js required.", [
      "Node.js",
      "C++",
    ]);
    const second = tokenizeHighlightedJd("Experience with C++ and Node.js required.", [
      "C++",
      "Node.js",
    ]);
    expect(first).toEqual(second);
    expect(first.filter((t) => t.isMatch).map((t) => t.text)).toEqual(["C++", "Node.js"]);
  });
});
