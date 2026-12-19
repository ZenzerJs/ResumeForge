import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  extractFullTextFromUrl,
  fetchAndCacheJobFullText,
  greenhouseApiUrlFromPosting,
  isTier1Placeholder,
  convertHtmlToCleanMarkdown,
} from "@/lib/ingestion/tier2-fetcher";
import { formatCanonicalJobDescription } from "@/lib/ingestion/jd-format";
import { extractSalaryFromNotes } from "@/lib/ingestion/helpers";
import { safeFetch, UnsafeUrlError } from "@/lib/security/safe-fetch";

describe("Task 8.4: Tier 2 On-Demand Full-Text Fetcher", () => {
  const testJobId = "test-tier2-job-uuid-12345";
  const applyUrl = "https://job-boards.eu.greenhouse.io/testco/jobs/123456";

  beforeEach(async () => {
    await prisma.job.deleteMany({ where: { id: testJobId } });

    await prisma.job.create({
      data: {
        id: testJobId,
        company: "TestCo",
        roleTitle: "Software Engineer Intern",
        rawDescription:
          "[Pending Import] Full job description text not yet fetched from posting page for TestCo — Software Engineer Intern. Navigate to the Tailor workspace to paste the complete job description text.",
        source: "simplify-jobs",
        notes: `Tier 1 Bulk Import | Location: Remote | Apply Link: ${applyUrl}`,
      },
    });
  });

  afterEach(async () => {
    await prisma.job.deleteMany({ where: { id: testJobId } });
    vi.restoreAllMocks();
  });

  it("identifies Tier 1 placeholder correctly", () => {
    expect(
      isTier1Placeholder(
        "[Pending Import] Full job description text not yet fetched from posting page..."
      )
    ).toBe(true);

    expect(
      isTier1Placeholder(
        "We are looking for a Software Engineering Intern with TypeScript and React experience."
      )
    ).toBe(false);
  });

  it("maps Greenhouse posting URLs to the boards JSON API", () => {
    expect(greenhouseApiUrlFromPosting(applyUrl)).toBe(
      "https://boards-api.greenhouse.io/v1/boards/testco/jobs/123456"
    );
    expect(
      greenhouseApiUrlFromPosting(
        "https://boards.greenhouse.io/embed/job_app?for=imc&token=4907430101"
      )
    ).toBe("https://boards-api.greenhouse.io/v1/boards/imc/jobs/4907430101");
  });

  it("wraps extracted text in a canonical markdown format", () => {
    const formatted = formatCanonicalJobDescription({
      title: "Software Engineer Intern",
      company: "TestCo",
      location: "Remote",
      description:
        "We are seeking a Software Engineer Intern to work on TypeScript services. Requirements include experience with SQL.",
    });
    expect(formatted).toContain("# Software Engineer Intern");
    expect(formatted).toContain("Company: TestCo");
    expect(formatted).toContain("## Job description");
    expect(formatted).toContain("TypeScript");
  });

  it("converts encoded Greenhouse HTML into markdown lists without leftover tags", () => {
    const encoded = [
      "&lt;p&gt;Our Machine Learning Internship is designed for curious researchers who want to apply machine learning to real-world trading problems on the engineering team.&lt;/p&gt;",
      "&lt;p&gt;&lt;strong&gt;YOUR CORE RESPONSIBILITIES:&lt;/strong&gt;&lt;/p&gt;",
      "&lt;ul&gt;&lt;li&gt;Conduct hands-on research to design original machine learning algorithms.&lt;/li&gt;",
      "&lt;li&gt;Analyze large-scale datasets and develop predictive models.&lt;/li&gt;&lt;/ul&gt;",
      "&lt;p&gt;Base Salary: $300,000&lt;/p&gt;",
    ].join("");

    const markdown = convertHtmlToCleanMarkdown(encoded);
    expect(markdown).not.toMatch(/<\/?[a-z][\s\S]*?>/i);
    expect(markdown).toContain("YOUR CORE RESPONSIBILITIES:");
    expect(markdown).toContain("- Conduct hands-on research");
    expect(markdown).toContain("- Analyze large-scale datasets");
    expect(extractSalaryFromNotes(null, markdown)).toBe("$300,000");
  });

  it("successfully extracts full text from Greenhouse JSON API", async () => {
    const apiJson = {
      title: "Software Engineer Intern",
      location: { name: "Remote" },
      content:
        "&lt;p&gt;We are seeking a Software Engineer Intern to work on Next.js, TypeScript, and Node.js backend microservices. Qualifications include experience with SQL databases and Git. You will join the engineering team to ship production software.&lt;/p&gt;&lt;p&gt;Base Salary: $300,000&lt;/p&gt;",
    };

    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("boards-api.greenhouse.io")) {
        return new Response(JSON.stringify(apiJson), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not used", { status: 404 });
    });

    const result = await extractFullTextFromUrl(applyUrl, {
      company: "TestCo",
      roleTitle: "Software Engineer Intern",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.rawDescription).toContain("# Software Engineer Intern");
      expect(result.rawDescription).toContain("Company: TestCo");
      expect(result.rawDescription).toContain("## Job description");
      expect(result.rawDescription).toContain("TypeScript");
      expect(result.rawDescription).not.toMatch(/<\/?p>/i);
      expect(result.rawDescription).toContain("Salary: $300,000");
      expect(result.rawDescription.length).toBeGreaterThan(150);
    }
  });

  it("extracts JobPosting JSON-LD from @graph when ATS APIs are unavailable", async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "JobPosting",
                  "title": "Software Engineer Intern",
                  "hiringOrganization": { "name": "DirectCo" },
                  "description": "<p>We are seeking a Software Engineer Intern to work on Next.js, TypeScript, and Node.js backend microservices. Qualifications include experience with SQL databases and Git. Join the engineering team.</p>"
                }
              ]
            }
          </script>
        </head>
        <body><div id="content">ignored</div></body>
      </html>
    `;

    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(mockHtml, { status: 200, headers: { "Content-Type": "text/html" } })
    );

    const result = await extractFullTextFromUrl("https://careers.directco.example/jobs/intern-1");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.rawDescription).toContain("Software Engineer Intern");
      expect(result.rawDescription).toContain("TypeScript");
    }
  });

  it("follows HTTPS redirects before parsing HTML", async () => {
    const mockHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "JobPosting",
              "title": "Software Engineer Intern",
              "description": "<p>We are seeking a Software Engineer Intern to work on Next.js, TypeScript, and Node.js backend microservices. Qualifications include experience with SQL databases and Git. Join the engineering team.</p>"
            }
          </script>
        </head>
        <body></body>
      </html>
    `;

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://careers.example.com/job/redirect") {
        return new Response(null, {
          status: 302,
          headers: { Location: "https://careers.example.com/job/final" },
        });
      }
      return new Response(mockHtml, { status: 200, headers: { "Content-Type": "text/html" } });
    });

    const result = await extractFullTextFromUrl("https://careers.example.com/job/redirect");
    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("handles Workday JS SPA shells gracefully by failing and returning fallback", async () => {
    const mockWorkdayHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <title></title>
          <script type="application/ld+json">
            {
              "jobLocation": { "@type": "Place" },
              "hiringOrganization": { "name": "WorkdayCo" }
            }
          </script>
        </head>
        <body>
          <div id="workday-app">JavaScript is required to view this job posting. Please enable JavaScript in your browser.</div>
        </body>
      </html>
    `;

    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response(mockWorkdayHtml, {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })
    );

    const result = await extractFullTextFromUrl("https://workdayco.wd5.myworkdayjobs.com/job/123");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.message).toContain("Could not extract");
    }
  });

  it("caches successful extraction in database and hits cache on second request", async () => {
    const apiJson = {
      title: "Software Engineer Intern",
      content:
        "<p>Full job description text with Python, Docker, and Linux requirement details for candidates. We are seeking a passionate software engineering intern to join our engineering team to build scalable microservices and backend systems in a collaborative environment.</p>",
    };

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("boards-api.greenhouse.io")) {
        return new Response(JSON.stringify(apiJson), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not used", { status: 404 });
    });

    const unauthRes = await fetchAndCacheJobFullText(testJobId);
    expect(unauthRes.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    const res1 = await fetchAndCacheJobFullText(testJobId, { allowSharedCacheWrite: true });
    expect(res1.success).toBe(true);
    expect(res1.cached).toBe(false);
    expect(res1.data?.rawDescription).toContain("Python");
    expect(res1.data?.rawDescription).toContain("## Job description");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const res2 = await fetchAndCacheJobFullText(testJobId, { allowSharedCacheWrite: true });
    expect(res2.success).toBe(true);
    expect(res2.cached).toBe(true);
    expect(res2.data?.rawDescription).toContain("Python");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("gates fetchAndCacheJobFullText writes by ownership without mutating shared listings", async () => {
    const apiJson = {
      title: "Software Engineer Intern",
      content:
        "<p>Full job description text with Python, Docker, and Linux requirement details for candidates. Join our engineering team to ship backend systems, distributed databases, and resilient cloud pipelines at scale.</p>",
    };

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify(apiJson), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const sharedRes = await fetchAndCacheJobFullText(testJobId, { viewerUserId: "viewer-1" });
    expect(sharedRes.success).toBe(true);
    expect(sharedRes.cached).toBe(false);
    expect(sharedRes.data?.rawDescription).toContain("Python");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Shared DB row stays untouched on user request paths.
    const dbShared = await prisma.job.findUnique({ where: { id: testJobId } });
    expect(isTier1Placeholder(dbShared?.rawDescription || "")).toBe(true);
    expect(dbShared?.extractFailure ?? null).toBeNull();

    const foreignJob = await prisma.job.create({
      data: {
        userId: "owner-1",
        company: "PrivateCo",
        roleTitle: "Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });

    try {
      const foreignRes = await fetchAndCacheJobFullText(foreignJob.id, { viewerUserId: "viewer-1" });
      expect(foreignRes.success).toBe(false);
      expect(foreignRes.data).toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const ownerRes = await fetchAndCacheJobFullText(foreignJob.id, { viewerUserId: "owner-1" });
      expect(ownerRes.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const dbOwned = await prisma.job.findUnique({ where: { id: foreignJob.id } });
      expect(isTier1Placeholder(dbOwned?.rawDescription || "")).toBe(false);
    } finally {
      await prisma.job.deleteMany({ where: { id: foreignJob.id } });
    }
  });

  it("parses cached full descriptions with unparsed or stale requirements without refetching and never overwrites manual edits", async () => {
    const { updateJob, parseRequirementsState } = await import("@/lib/db/jobs");
    const fetchSpy = vi.spyOn(global, "fetch");

    const unparsedOwned = await prisma.job.create({
      data: {
        userId: "owner-reqs-1",
        company: "CacheParseCo",
        roleTitle: "Backend Engineer",
        rawDescription:
          "Requirements:\n- Python, PostgreSQL, and Docker experience.\nPreferred:\n- Redis and GraphQL.",
        extractedRequirements: "{}",
        notes: `Apply Link: ${applyUrl}`,
      },
    });

    const manualOwned = await prisma.job.create({
      data: {
        userId: "owner-reqs-1",
        company: "ManualEditCo",
        roleTitle: "Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        extractedRequirements: "{}",
        notes: `Apply Link: ${applyUrl}`,
      },
    });

    try {
      // 1. Unparsed cached full description parses locally without any outbound fetch.
      const resUnparsed = await fetchAndCacheJobFullText(unparsedOwned.id, {
        viewerUserId: "owner-reqs-1",
      });
      expect(resUnparsed.success).toBe(true);
      expect(resUnparsed.cached).toBe(true);
      expect(resUnparsed.requirementsUpdated).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();

      const updatedRow = await prisma.job.findUniqueOrThrow({ where: { id: unparsedOwned.id } });
      const parsedState = parseRequirementsState(
        updatedRow.extractedRequirements,
        updatedRow.rawDescription,
        updatedRow.extractFailure
      );
      expect(parsedState.requirementsStatus).toBe("ready");
      expect(parsedState.extractedRequirements.requiredSkills).toEqual(
        expect.arrayContaining(["Python", "PostgreSQL", "Docker"])
      );
      expect(parsedState.extractedRequirements.preferredSkills).toEqual(
        expect.arrayContaining(["Redis", "GraphQL"])
      );

      // 2. Stale parser version (version: 0) re-parses without refetching.
      await prisma.job.update({
        where: { id: unparsedOwned.id },
        data: {
          extractedRequirements: JSON.stringify({
            requiredSkills: ["Python"],
            preferredSkills: [],
            domainTerms: [],
            _meta: { source: "auto", version: 0 },
          }),
        },
      });
      const resStale = await fetchAndCacheJobFullText(unparsedOwned.id, {
        viewerUserId: "owner-reqs-1",
      });
      expect(resStale.success).toBe(true);
      expect(resStale.requirementsUpdated).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 3. Manually edited requirements via updateJob are never overwritten by hydration/fetch.
      await updateJob(
        manualOwned.id,
        {
          extractedRequirements: {
            requiredSkills: ["Rust"],
            preferredSkills: ["Kubernetes"],
            domainTerms: ["Fintech"],
          },
        },
        "owner-reqs-1"
      );

      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            title: "Engineer",
            content:
              "<p>Full description requiring TypeScript, React, Python, and PostgreSQL for our platform engineering team building reliable systems.</p>",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      const resManual = await fetchAndCacheJobFullText(manualOwned.id, {
        viewerUserId: "owner-reqs-1",
      });
      expect(resManual.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const manualRow = await prisma.job.findUniqueOrThrow({ where: { id: manualOwned.id } });
      const manualState = parseRequirementsState(
        manualRow.extractedRequirements,
        manualRow.rawDescription,
        manualRow.extractFailure
      );
      expect(manualState.requirementsSource).toBe("manual");
      expect(manualState.extractedRequirements.requiredSkills).toEqual(["Rust"]);
      expect(manualState.extractedRequirements.preferredSkills).toEqual(["Kubernetes"]);
      expect(manualState.extractedRequirements.domainTerms).toEqual(["Fintech"]);
    } finally {
      await prisma.job.deleteMany({ where: { id: { in: [unparsedOwned.id, manualOwned.id] } } });
    }
  });

  it("reuses prefetchedJob, falls back to findUnique when omitted or mismatched, and skips post-write findFirst", async () => {
    const ownerId = "owner-prefetch-1";
    const cachedJob = await prisma.job.create({
      data: {
        userId: ownerId,
        company: "PrefetchCachedCo",
        roleTitle: "Backend Engineer",
        rawDescription:
          "Requirements:\n- TypeScript, Node.js, and PostgreSQL experience for backend services.",
        extractedRequirements: "{}",
        notes: `Apply Link: ${applyUrl}`,
      },
    });
    const placeholderJob = await prisma.job.create({
      data: {
        userId: ownerId,
        company: "PrefetchFulltextCo",
        roleTitle: "Software Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });

    const findUniqueSpy = vi.spyOn(prisma.job, "findUnique");
    const findFirstSpy = vi.spyOn(prisma.job, "findFirst");
    const updateManyAndReturnSpy = vi.spyOn(prisma.job, "updateManyAndReturn");
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          title: "Software Engineer",
          content:
            "<p>Full job description requiring TypeScript, React, PostgreSQL, and Docker for building distributed production services with our engineering team.</p>",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    try {
      // 1. Matching prefetchedJob on owned reparse skips findUnique and uses updateManyAndReturn without post-write findFirst.
      const reparseRes = await fetchAndCacheJobFullText(cachedJob.id, {
        viewerUserId: ownerId,
        prefetchedJob: cachedJob,
      });
      expect(reparseRes.success).toBe(true);
      expect(reparseRes.cached).toBe(true);
      expect(reparseRes.requirementsUpdated).toBe(true);
      expect(findUniqueSpy).not.toHaveBeenCalled();
      expect(findFirstSpy).not.toHaveBeenCalled();
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(1);

      // 2. Omitting prefetchedJob falls back to findUnique.
      findUniqueSpy.mockClear();
      findFirstSpy.mockClear();
      updateManyAndReturnSpy.mockClear();
      const omittedRes = await fetchAndCacheJobFullText(cachedJob.id, {
        viewerUserId: ownerId,
      });
      expect(omittedRes.success).toBe(true);
      expect(omittedRes.cached).toBe(true);
      expect(omittedRes.requirementsUpdated).toBe(false);
      expect(findUniqueSpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).not.toHaveBeenCalled();

      // 3. Mismatched prefetchedJob.id is ignored and falls back to findUnique for jobId.
      findUniqueSpy.mockClear();
      const mismatchedRes = await fetchAndCacheJobFullText(cachedJob.id, {
        viewerUserId: ownerId,
        prefetchedJob: placeholderJob,
      });
      expect(mismatchedRes.success).toBe(true);
      expect(mismatchedRes.data?.id).toBe(cachedJob.id);
      expect(findUniqueSpy).toHaveBeenCalledTimes(1);
      expect(findUniqueSpy).toHaveBeenCalledWith({ where: { id: cachedJob.id } });

      // 4. Matching prefetchedJob on owned full-text write uses updateManyAndReturn with 0 findUnique / 0 findFirst.
      findUniqueSpy.mockClear();
      findFirstSpy.mockClear();
      updateManyAndReturnSpy.mockClear();
      const fulltextRes = await fetchAndCacheJobFullText(placeholderJob.id, {
        viewerUserId: ownerId,
        prefetchedJob: placeholderJob,
      });
      expect(fulltextRes.success).toBe(true);
      expect(fulltextRes.cached).toBe(false);
      expect(fulltextRes.data?.rawDescription).toContain("TypeScript");
      expect(findUniqueSpy).not.toHaveBeenCalled();
      expect(findFirstSpy).not.toHaveBeenCalled();
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // 5. Concurrent deletion before write: updateManyAndReturn returns [] and falls back to in-memory merge without throwing.
      await prisma.job.delete({ where: { id: cachedJob.id } });
      await prisma.job.delete({ where: { id: placeholderJob.id } });

      findFirstSpy.mockClear();
      updateManyAndReturnSpy.mockClear();
      const concurrentReparseRes = await fetchAndCacheJobFullText(cachedJob.id, {
        viewerUserId: ownerId,
        prefetchedJob: cachedJob,
      });
      expect(concurrentReparseRes.success).toBe(true);
      expect(concurrentReparseRes.requirementsUpdated).toBe(true);
      expect(concurrentReparseRes.data?.extractedRequirements).toContain("TypeScript");
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).not.toHaveBeenCalled();

      updateManyAndReturnSpy.mockClear();
      const concurrentFulltextRes = await fetchAndCacheJobFullText(placeholderJob.id, {
        viewerUserId: ownerId,
        prefetchedJob: placeholderJob,
      });
      expect(concurrentFulltextRes.success).toBe(true);
      expect(concurrentFulltextRes.cached).toBe(false);
      expect(concurrentFulltextRes.data?.rawDescription).toContain("TypeScript");
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).not.toHaveBeenCalled();
    } finally {
      await prisma.job.deleteMany({ where: { id: { in: [cachedJob.id, placeholderJob.id] } } });
    }
  });
});

describe("safeFetch redirect SSRF guard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not follow redirects onto private hosts", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: "https://127.0.0.1/secret" },
      })
    );

    await expect(
      safeFetch(
        "https://boards.greenhouse.io/example",
        {},
        { followRedirects: true, allowLocalhost: false }
      )
    ).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it("rejects blocked job URLs before ATS discovery or reader fallback with zero outbound requests", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");

    for (const blockedUrl of [
      "http://127.0.0.1/myworkdayjobs.com/site/job/123",
      "https://localhost/boards/jobs/1",
      "https://169.254.169.254/latest/meta-data",
      "http://careers.example.com/jobs/1",
    ]) {
      const result = await extractFullTextFromUrl(blockedUrl);
      expect(result.success).toBe(false);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not proxy arbitrary non-ATS hosts through Jina Reader on failure", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response("Forbidden", { status: 403 }));

    const result = await extractFullTextFromUrl("https://arbitrary-company.example/careers/123");
    expect(result.success).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe("https://arbitrary-company.example/careers/123");
  });
});
