import { describe, it, expect, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as jobsGET, POST as jobsPOST } from "@/app/api/jobs/route";
import { GET as jobByIdGET, PATCH as jobByIdPATCH, DELETE as jobByIdDELETE } from "@/app/api/jobs/[id]/route";
import { POST as fetchFulltextPOST } from "@/app/api/jobs/[id]/fetch-fulltext/route";
import { POST as hydratePOST } from "@/app/api/jobs/hydrate/route";
import { GET as evidenceGET, POST as evidencePOST } from "@/app/api/evidence/route";
import { authedNextRequest, authedRequest, createTestUser } from "./helpers/auth";
import { isTier1Placeholder } from "@/lib/ingestion/tier2-fetcher";
import { prisma } from "@/lib/prisma";

describe("shared job catalog and private evidence", () => {
  const createdJobIds: string[] = [];
  const createdEvidenceIds: string[] = [];

  afterAll(async () => {
    if (createdEvidenceIds.length > 0) {
      await prisma.evidenceItem.deleteMany({ where: { id: { in: createdEvidenceIds } } });
    }
    if (createdJobIds.length > 0) {
      await prisma.job.deleteMany({ where: { id: { in: createdJobIds } } });
    }
  });

  it("lets guests and other users read a job another user saved, but not their evidence", async () => {
    const userA = await createTestUser();
    const userB = await createTestUser();
    const marker = `SharedJob ${crypto.randomUUID()}`;
    const evidenceTitle = `${marker} private evidence`;

    const sharedJob = await prisma.job.create({
      data: {
        userId: null,
        company: marker,
        roleTitle: "Engineer",
        rawDescription: `${marker} full description TypeScript.`,
      },
    });
    const jobId = sharedJob.id;
    createdJobIds.push(jobId);

    const createRes = await jobsPOST(
      authedRequest(
        "http://localhost:3000/api/jobs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            company: `${marker}-UserSaved`,
            roleTitle: "Engineer",
            rawDescription: `${marker} user-saved description TypeScript.`,
          }),
        },
        userA.cookie
      )
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const userSavedId = created.data.id as string;
    createdJobIds.push(userSavedId);
    expect(created.data.userId).toBe(userA.user.id);

    const evidenceRes = await evidencePOST(
      authedRequest(
        "http://localhost:3000/api/evidence",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "experience",
            title: evidenceTitle,
            verifiedSummary: "Built something privately.",
          }),
        },
        userA.cookie
      )
    );
    expect(evidenceRes.status).toBe(201);
    const evidenceJson = await evidenceRes.json();
    createdEvidenceIds.push(evidenceJson.data.id);

    const guestList = await jobsGET(
      new Request(`http://localhost:3000/api/jobs?q=${encodeURIComponent(marker)}`)
    );
    const guestListJson = await guestList.json();
    expect(guestListJson.success).toBe(true);
    expect(guestListJson.guest).toBe(true);
    expect(guestListJson.data.some((job: { id: string }) => job.id === jobId)).toBe(true);
    expect(guestListJson.data.some((job: { id: string }) => job.id === userSavedId)).toBe(false);

    const userBScopedList = await jobsGET(
      authedRequest(
        `http://localhost:3000/api/jobs?q=${encodeURIComponent(marker)}`,
        { method: "GET" },
        userB.cookie
      )
    );
    const userBScopedListJson = await userBScopedList.json();
    expect(userBScopedListJson.success).toBe(true);
    expect(userBScopedListJson.data.some((job: { id: string }) => job.id === jobId)).toBe(true);
    expect(userBScopedListJson.data.some((job: { id: string }) => job.id === userSavedId)).toBe(
      false
    );

    const guestDetail = await jobByIdGET(new Request(`http://localhost:3000/api/jobs/${jobId}`), {
      params: Promise.resolve({ id: jobId }),
    });
    expect(guestDetail.status).toBe(200);
    const guestDetailJson = await guestDetail.json();
    expect(guestDetailJson.data.rawDescription).toContain("full description");

    const userBList = await jobsGET(
      authedRequest(
        `http://localhost:3000/api/jobs?q=${encodeURIComponent(marker)}`,
        { method: "GET" },
        userB.cookie
      )
    );
    const userBListJson = await userBList.json();
    expect(userBListJson.data.some((job: { id: string }) => job.id === jobId)).toBe(true);

    const userBEvidence = await evidenceGET(
      authedRequest("http://localhost:3000/api/evidence", { method: "GET" }, userB.cookie)
    );
    const userBEvidenceJson = await userBEvidence.json();
    expect(userBEvidenceJson.data.some((item: { title: string }) => item.title === evidenceTitle)).toBe(
      false
    );

    const userAEvidence = await evidenceGET(
      authedRequest("http://localhost:3000/api/evidence", { method: "GET" }, userA.cookie)
    );
    const userAEvidenceJson = await userAEvidence.json();
    expect(userAEvidenceJson.data.some((item: { title: string }) => item.title === evidenceTitle)).toBe(
      true
    );

    const guestEvidence = await evidenceGET(new Request("http://localhost:3000/api/evidence"));
    const guestEvidenceJson = await guestEvidence.json();
    expect(guestEvidenceJson.data).toEqual([]);
    expect(guestEvidenceJson.guest).toBe(true);

    // User B can track their own application status on the shared job, but cannot edit catalog fields or delete it.
    const userBAppPatch = await jobByIdPATCH(
      authedRequest(
        `http://localhost:3000/api/jobs/${jobId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "APPLIED" }),
        },
        userB.cookie
      ),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(userBAppPatch.status).toBe(200);

    const userBCatalogPatch = await jobByIdPATCH(
      authedRequest(
        `http://localhost:3000/api/jobs/${jobId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: "Attempted shared overwrite" }),
        },
        userB.cookie
      ),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(userBCatalogPatch.status).toBe(404);

    const userBDeleteShared = await jobByIdDELETE(
      authedRequest(`http://localhost:3000/api/jobs/${jobId}`, { method: "DELETE" }, userB.cookie),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(userBDeleteShared.status).toBe(404);
  });

  it("gates fetch-fulltext and hydrate endpoints by session and job ownership without mutating shared catalog rows", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const applyUrl = "https://job-boards.eu.greenhouse.io/hydrationco/jobs/987654";

    const sharedPlaceholder = await prisma.job.create({
      data: {
        company: "SharedHydrateCo",
        roleTitle: "Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });
    const privatePlaceholder = await prisma.job.create({
      data: {
        userId: owner.user.id,
        company: "PrivateHydrateCo",
        roleTitle: "Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });
    createdJobIds.push(sharedPlaceholder.id, privatePlaceholder.id);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          title: "Engineer",
          content:
            "<p>Full hydrated description requiring TypeScript, React, Node.js, and PostgreSQL experience for production services across distributed engineering teams building reliable cloud infrastructure.</p>",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    try {
      const guestSingle = await fetchFulltextPOST(
        new NextRequest(`http://localhost:3000/api/jobs/${sharedPlaceholder.id}/fetch-fulltext`, {
          method: "POST",
        }),
        { params: Promise.resolve({ id: sharedPlaceholder.id }) }
      );
      expect(guestSingle.status).toBe(401);

      const guestBulk = await hydratePOST(
        new NextRequest("http://localhost:3000/api/jobs/hydrate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [sharedPlaceholder.id] }),
        })
      );
      expect(guestBulk.status).toBe(401);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Foreign user cannot fetch or hydrate owner's personal draft.
      const foreignSingle = await fetchFulltextPOST(
        authedNextRequest(
          `http://localhost:3000/api/jobs/${privatePlaceholder.id}/fetch-fulltext`,
          { method: "POST" },
          other.cookie
        ),
        { params: Promise.resolve({ id: privatePlaceholder.id }) }
      );
      expect(foreignSingle.status).toBe(404);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Bulk hydrate caps at 8 IDs and skips foreign private jobs without fetching them.
      const oversizedIds = [
        privatePlaceholder.id,
        sharedPlaceholder.id,
        "missing-1",
        "missing-2",
        "missing-3",
        "missing-4",
        "missing-5",
        "missing-6",
        "missing-7",
        "missing-8",
      ];
      const otherHydrate = await hydratePOST(
        authedNextRequest(
          "http://localhost:3000/api/jobs/hydrate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: oversizedIds }),
          },
          other.cookie
        )
      );
      expect(otherHydrate.status).toBe(200);
      const otherHydrateJson = await otherHydrate.json();
      expect(otherHydrateJson.results.length).toBeLessThanOrEqual(8);
      const privateResult = otherHydrateJson.results.find((r: { id: string }) => r.id === privatePlaceholder.id);
      expect(privateResult.status).toBe("skipped");
      const sharedResult = otherHydrateJson.results.find((r: { id: string }) => r.id === sharedPlaceholder.id);
      expect(sharedResult.status).toBe("ok");
      expect(sharedResult.rawDescription).toContain("TypeScript");

      // Shared catalog DB row must stay untouched when hydrated by a user request.
      const sharedRow = await prisma.job.findUnique({ where: { id: sharedPlaceholder.id } });
      expect(isTier1Placeholder(sharedRow?.rawDescription || "")).toBe(true);

      // Canonical Zod-validated payload includes extractedRequirements + ready status.
      const { HydratedJobDetailSchema } = await import("@/lib/jd-parser/types");
      const parsedDetail = HydratedJobDetailSchema.safeParse(sharedResult.job);
      expect(parsedDetail.success).toBe(true);
      if (parsedDetail.success) {
        expect(parsedDetail.data.requirementsStatus).toBe("ready");
        expect(parsedDetail.data.hasFullDescription).toBe(true);
        expect(parsedDetail.data.extractedRequirements.requiredSkills).toEqual(
          expect.arrayContaining(["TypeScript", "React", "Node.js", "PostgreSQL"])
        );
      }

      // Full description already cached with unparsed "{}" requirements hydrates requirements without refetching.
      const cachedFullUnparsed = await prisma.job.create({
        data: {
          userId: owner.user.id,
          company: "CachedDescCo",
          roleTitle: "Platform Engineer",
          rawDescription: "Required:\n- Go, Kubernetes, and Docker experience.\nPreferred:\n- Terraform.",
          extractedRequirements: "{}",
        },
      });
      createdJobIds.push(cachedFullUnparsed.id);

      const callsBeforeCachedHydrate = fetchSpy.mock.calls.length;
      const cachedHydrateRes = await hydratePOST(
        authedNextRequest(
          "http://localhost:3000/api/jobs/hydrate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [cachedFullUnparsed.id] }),
          },
          owner.cookie
        )
      );
      expect(cachedHydrateRes.status).toBe(200);
      expect(fetchSpy.mock.calls.length).toBe(callsBeforeCachedHydrate);
      const cachedHydrateJson = await cachedHydrateRes.json();
      const cachedItem = cachedHydrateJson.results[0];
      expect(cachedItem.status).toBe("ok");
      expect(cachedItem.job.requirementsStatus).toBe("ready");
      expect(cachedItem.job.extractedRequirements.requiredSkills).toEqual(
        expect.arrayContaining(["Go", "Kubernetes", "Docker"])
      );
      expect(cachedItem.job.extractedRequirements.preferredSkills).toEqual(
        expect.arrayContaining(["Terraform"])
      );
    } finally {
      fetchSpy.mockRestore();
      await prisma.user.deleteMany({ where: { id: { in: [owner.user.id, other.user.id] } } });
    }
  });

  it("batches hydrate lookups into one findMany with zero duplicate reads and atomic owned writes", async () => {
    const owner = await createTestUser();
    const applyUrl = "https://job-boards.eu.greenhouse.io/batchco/jobs/555111";
    const { serializeRequirementsWithMeta } = await import("@/lib/db/jobs");
    const readyRequirements = serializeRequirementsWithMeta(
      {
        requiredSkills: ["TypeScript"],
        preferredSkills: ["PostgreSQL"],
        domainTerms: ["Backend"],
      },
      "auto"
    );

    const cachedJobs = await Promise.all(
      [1, 2, 3].map((idx) =>
        prisma.job.create({
          data: {
            userId: owner.user.id,
            company: `CachedBatchCo-${idx}`,
            roleTitle: "Engineer",
            rawDescription: `Full cached description ${idx} requiring TypeScript and PostgreSQL for backend services.`,
            extractedRequirements: readyRequirements,
          },
        })
      )
    );
    const ownedReparseJob = await prisma.job.create({
      data: {
        userId: owner.user.id,
        company: "OwnedReparseBatchCo",
        roleTitle: "Backend Engineer",
        rawDescription: "Requirements:\n- Python, Docker, and PostgreSQL experience.",
        extractedRequirements: "{}",
      },
    });
    const ownedPlaceholderJob = await prisma.job.create({
      data: {
        userId: owner.user.id,
        company: "OwnedFetchBatchCo",
        roleTitle: "Software Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });
    const singleFetchJob = await prisma.job.create({
      data: {
        userId: owner.user.id,
        company: "SingleFetchCo",
        roleTitle: "Platform Engineer",
        rawDescription: "[Pending Import] Full job description text not yet fetched...",
        notes: `Apply Link: ${applyUrl}`,
      },
    });
    createdJobIds.push(
      ...cachedJobs.map((j) => j.id),
      ownedReparseJob.id,
      ownedPlaceholderJob.id,
      singleFetchJob.id
    );

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          title: "Software Engineer",
          content:
            "<p>Full hydrated job description requiring TypeScript, React, Node.js, and PostgreSQL across distributed engineering teams building reliable services.</p>",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const findManySpy = vi.spyOn(prisma.job, "findMany");
    const findFirstSpy = vi.spyOn(prisma.job, "findFirst");
    const findUniqueSpy = vi.spyOn(prisma.job, "findUnique");
    const updateManyAndReturnSpy = vi.spyOn(prisma.job, "updateManyAndReturn");

    try {
      // 1. Cached batch: 1 findMany, 0 findFirst, 0 findUnique, 0 writes.
      const cachedRes = await hydratePOST(
        authedNextRequest(
          "http://localhost:3000/api/jobs/hydrate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: cachedJobs.map((j) => j.id) }),
          },
          owner.cookie
        )
      );
      expect(cachedRes.status).toBe(200);
      const cachedJson = await cachedRes.json();
      expect(cachedJson.results).toHaveLength(3);
      expect(cachedJson.results.every((r: { status: string }) => r.status === "cached")).toBe(true);
      expect(findManySpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).not.toHaveBeenCalled();
      expect(findUniqueSpy).not.toHaveBeenCalled();
      expect(updateManyAndReturnSpy).not.toHaveBeenCalled();

      // 2. Owned updates batch (N = 2): 1 findMany, 0 findFirst, 0 findUnique, N updateManyAndReturn.
      findManySpy.mockClear();
      findFirstSpy.mockClear();
      findUniqueSpy.mockClear();
      updateManyAndReturnSpy.mockClear();

      const ownedBatchRes = await hydratePOST(
        authedNextRequest(
          "http://localhost:3000/api/jobs/hydrate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [ownedReparseJob.id, ownedPlaceholderJob.id] }),
          },
          owner.cookie
        )
      );
      expect(ownedBatchRes.status).toBe(200);
      const ownedBatchJson = await ownedBatchRes.json();
      expect(ownedBatchJson.results).toHaveLength(2);
      expect(ownedBatchJson.results.every((r: { status: string }) => r.status === "ok")).toBe(true);
      expect(findManySpy).toHaveBeenCalledTimes(1);
      expect(findFirstSpy).not.toHaveBeenCalled();
      expect(findUniqueSpy).not.toHaveBeenCalled();
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(2);

      // 3. Single-job fetch-fulltext: 1 findFirst, 0 findUnique, 1 updateManyAndReturn (no post-write findFirst).
      findManySpy.mockClear();
      findFirstSpy.mockClear();
      findUniqueSpy.mockClear();
      updateManyAndReturnSpy.mockClear();

      const singleRes = await fetchFulltextPOST(
        authedNextRequest(
          `http://localhost:3000/api/jobs/${singleFetchJob.id}/fetch-fulltext`,
          { method: "POST" },
          owner.cookie
        ),
        { params: Promise.resolve({ id: singleFetchJob.id }) }
      );
      expect(singleRes.status).toBe(200);
      const singleJson = await singleRes.json();
      expect(singleJson.success).toBe(true);
      expect(singleJson.data.rawDescription).toContain("TypeScript");
      expect(findFirstSpy).toHaveBeenCalledTimes(1);
      expect(findUniqueSpy).not.toHaveBeenCalled();
      expect(updateManyAndReturnSpy).toHaveBeenCalledTimes(1);
    } finally {
      findManySpy.mockRestore();
      findFirstSpy.mockRestore();
      findUniqueSpy.mockRestore();
      updateManyAndReturnSpy.mockRestore();
      fetchSpy.mockRestore();
      await prisma.user.deleteMany({ where: { id: owner.user.id } });
    }
  });
});
