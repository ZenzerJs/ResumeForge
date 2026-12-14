import { describe, it, expect, beforeEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  syncSingleConnector,
  promoteIngestedJobToTrackedJob,
} from "@/lib/connectors/orchestrator";
import { ConnectorClient, RawJobListing } from "@/lib/connectors/types";

describe("Phase 12 Orchestrator & Promotion Pipeline", () => {
  const mockExternalIds = ["mock_gh_1", "mock_lever_1", "mock_ashby_1"];

  beforeEach(async () => {
    const seeded = await prisma.ingestedJob.findMany({
      where: { externalId: { in: mockExternalIds } },
      select: { id: true, trackedJobId: true },
    });
    const trackedIds = seeded.map((row) => row.trackedJobId).filter((id): id is string => Boolean(id));
    await prisma.ingestedJob.deleteMany({ where: { externalId: { in: mockExternalIds } } });
    if (trackedIds.length > 0) {
      await prisma.job.deleteMany({ where: { id: { in: trackedIds } } });
    }
  });

  it("1. syncSingleConnector parses and upserts listings, creating IngestedJob and ConnectorSyncLog", async () => {
    const mockClient: ConnectorClient = {
      id: "greenhouse",
      name: "Mock Greenhouse",
      fetchJobs: async (): Promise<RawJobListing[]> => [
        {
          externalId: "mock_gh_1",
          source: "greenhouse",
          companyName: "Shopify",
          title: "Senior Backend Engineer",
          location: "Toronto, ON (Remote)",
          isCanadianEligible: true,
          workplaceType: "remote",
          descriptionHtml: "<p>Scale distributed systems</p>",
          descriptionPlain: "Scale distributed systems",
          applyUrl: "https://boards.greenhouse.io/shopify/jobs/101",
          postedAt: new Date("2026-08-10T12:00:00Z"),
          metadata: { boardSlug: "shopify" },
        },
      ],
      healthCheck: async () => true,
    };

    const result = await syncSingleConnector(mockClient);
    expect(result.success).toBe(true);
    expect(result.jobsFound).toBe(1);
    expect(result.jobsInserted).toBe(1);

    const jobs = await prisma.ingestedJob.findMany({ where: { externalId: "mock_gh_1" } });
    expect(jobs.length).toBe(1);
    expect(jobs[0].companyName).toBe("Shopify");
    expect(jobs[0].isCanadianEligible).toBe(true);
    expect(jobs[0].fingerprint).toHaveLength(64);
    expect(jobs[0].cityNorm).toBe("toronto");
    expect(jobs[0].lat).toBeCloseTo(43.6532, 2);
    expect(jobs[0].lng).toBeCloseTo(-79.3832, 2);
    expect(jobs[0].parsedRequirements).toMatchObject({
      geoRemote: true,
      requirements: {
        requiredSkills: expect.any(Array),
        preferredSkills: expect.any(Array),
        domainTerms: expect.any(Array),
      },
    });

    const logs = await prisma.connectorSyncLog.findMany({
      where: { source: "GREENHOUSE" },
      orderBy: { executedAt: "desc" },
      take: 1,
    });
    expect(logs.length).toBe(1);
    expect(logs[0].status).toBe("SUCCESS");
    expect(logs[0].jobsInserted).toBe(1);
  });

  it("2. syncSingleConnector is idempotent on duplicate syncs", async () => {
    const mockClient: ConnectorClient = {
      id: "lever",
      name: "Mock Lever",
      fetchJobs: async (): Promise<RawJobListing[]> => [
        {
          externalId: "mock_lever_1",
          source: "lever",
          companyName: "Certn",
          title: "Full Stack Engineer",
          location: "Victoria, BC",
          isCanadianEligible: true,
          workplaceType: "hybrid",
          descriptionHtml: "<p>Build verification services</p>",
          descriptionPlain: "Build verification services",
          applyUrl: "https://jobs.lever.co/certn/999",
          postedAt: new Date("2026-08-11T12:00:00Z"),
          metadata: {},
        },
      ],
      healthCheck: async () => true,
    };

    // First sync
    const res1 = await syncSingleConnector(mockClient);
    expect(res1.jobsInserted).toBe(1);

    // Second sync (same item -> updated, not inserted again)
    const res2 = await syncSingleConnector(mockClient);
    expect(res2.jobsFound).toBe(1);
    expect(res2.jobsInserted).toBe(0);

    const count = await prisma.ingestedJob.count({ where: { externalId: "mock_lever_1" } });
    expect(count).toBe(1);

    // Re-sync with unknown city and new skills clears obsolete coordinates and updates parsedRequirements
    const updatedClient: ConnectorClient = {
      ...mockClient,
      fetchJobs: async (): Promise<RawJobListing[]> => [
        {
          externalId: "mock_lever_1",
          source: "lever",
          companyName: "Certn",
          title: "Full Stack Engineer",
          location: "Atlantis, Unknown",
          isCanadianEligible: true,
          workplaceType: "on_site",
          descriptionHtml: "<p>Required: TypeScript and PostgreSQL</p>",
          descriptionPlain: "Required: TypeScript and PostgreSQL",
          applyUrl: "https://jobs.lever.co/certn/999",
          postedAt: new Date("2026-08-11T12:00:00Z"),
          metadata: {},
        },
      ],
    };
    await syncSingleConnector(updatedClient);
    const updatedRow = await prisma.ingestedJob.findFirstOrThrow({
      where: { externalId: "mock_lever_1" },
    });
    expect(updatedRow.lat).toBeNull();
    expect(updatedRow.lng).toBeNull();
    expect(updatedRow.cityNorm).toBeNull();
    expect(updatedRow.workplaceType).toBe("ON_SITE");
    expect(updatedRow.parsedRequirements).toMatchObject({
      geoRemote: false,
      requirements: {
        requiredSkills: expect.arrayContaining(["TypeScript", "PostgreSQL"]),
      },
    });
  });

  it("writes repeated page results once, keeps the newest date, and counts only committed inserts", async () => {
    const listing: RawJobListing = {
      externalId: "mock_lever_1", source: "lever", companyName: "Test", title: "Engineer",
      location: "Remote", isCanadianEligible: true, workplaceType: "remote",
      descriptionPlain: "Required: Go", descriptionHtml: "<p>Required: Go</p>",
      applyUrl: "https://jobs.lever.co/test/123", metadata: {},
      postedAt: new Date(Date.now() - 60_000),
    };
    const older = { ...listing, title: "ENGINEER", postedAt: new Date(Date.now() - 120_000) };
    const client: ConnectorClient = {
      id: "lever", name: "Mock Lever", healthCheck: async () => true,
      fetchJobs: async () => [older, listing, older],
    };
    const insert = vi.spyOn(prisma.ingestedJob, "createMany").mockResolvedValueOnce({ count: 0 });
    const update = vi.spyOn(prisma.ingestedJob, "updateMany");
    try {
      expect(await syncSingleConnector(client)).toMatchObject({ success: true, jobsFound: 3, jobsInserted: 0 });
      expect(await syncSingleConnector(client)).toMatchObject({ success: true, jobsFound: 3, jobsInserted: 1 });
      expect(await syncSingleConnector(client)).toMatchObject({ success: true, jobsFound: 3, jobsInserted: 0 });
      expect(update).toHaveBeenCalledTimes(1);
      const row = await prisma.ingestedJob.findFirstOrThrow({ where: { externalId: listing.externalId } });
      expect(row.title).toBe(listing.title);
      expect(new Date(row.postedAt!)).toEqual(listing.postedAt);
    } finally {
      insert.mockRestore();
      update.mockRestore();
    }
  });

  it("3. promoteIngestedJobToTrackedJob promotes IngestedJob to Job and links trackedJobId", async () => {
    const mockClient: ConnectorClient = {
      id: "ashby",
      name: "Mock Ashby",
      fetchJobs: async (): Promise<RawJobListing[]> => [
        {
          externalId: "mock_ashby_1",
          source: "ashby",
          companyName: "Cohere",
          title: "AI Infrastructure Engineer",
          location: "Toronto, ON",
          isCanadianEligible: true,
          workplaceType: "remote",
          descriptionHtml: "<p>Train foundation models</p>",
          descriptionPlain: "Train foundation models",
          applyUrl: "https://jobs.ashbyhq.com/cohere/123",
          postedAt: new Date("2026-08-12T12:00:00Z"),
          metadata: {},
        },
      ],
      healthCheck: async () => true,
    };

    await syncSingleConnector(mockClient);
    const ingested = await prisma.ingestedJob.findFirstOrThrow({
      where: { externalId: "mock_ashby_1" },
    });

    const tracked = await promoteIngestedJobToTrackedJob(ingested.id);
    expect(tracked.id).toBeDefined();
    expect(tracked.company).toBe("Cohere");
    expect(tracked.roleTitle).toBe("AI Infrastructure Engineer");
    expect(tracked.status).toBe("SAVED");
    expect(tracked.notes).toContain("Location: Toronto, ON");
    expect(tracked.notes).toContain("Workplace: remote");
    expect(tracked.notes).toContain("Apply Link: https://jobs.ashbyhq.com/cohere/123");

    // Reuses IngestedJob.parsedRequirements on promote/save.
    const { parseRequirementsState } = await import("@/lib/db/jobs");
    const reqState = parseRequirementsState(
      tracked.extractedRequirements,
      tracked.rawDescription,
      tracked.extractFailure
    );
    expect(reqState.requirementsSource).toBe("ingested");
    expect(reqState.requirementsStatus).toBe("ready");

    // Check linked relation
    const updatedIngested = await prisma.ingestedJob.findUnique({
      where: { id: ingested.id },
    });
    expect(updatedIngested?.trackedJobId).toBe(tracked.id);
  });
});
