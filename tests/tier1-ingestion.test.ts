import { describe, it, expect, vi, afterEach } from "vitest";
import { parseMarkdownTable, importTier1Jobs } from "@/lib/ingestion/tier1-importer";
import { prisma } from "@/lib/prisma";
import { activeStore } from "@/lib/db-mock";

const SAMPLE_SIMPLIFY_MARKDOWN_TABLE = `
| Company | Role | Location | Application Link | Age |
|---|---|---|---|---|
| [Acme Corp](https://acme.com) | Senior Software Engineer Intern | Vancouver, BC | [Apply](https://acme.com/jobs/123) | 2d |
| **Shopify** | Frontend Engineer Intern | Toronto, ON / Remote | [Apply](https://shopify.com/careers/456) | 1d |
| Invalid Row Missing Company Column |
| Google | Software Engineering Intern | | [Apply](https://google.com/jobs/789) | 3d |
`;

describe("Task 8.2: Tier 1 Bulk Job Ingestion", () => {
  it("1. parses realistic markdown table into valid job objects", () => {
    const parsed = parseMarkdownTable(SAMPLE_SIMPLIFY_MARKDOWN_TABLE);
    expect(parsed.length).toBe(3);

    expect(parsed[0].company).toBe("Acme Corp");
    expect(parsed[0].roleTitle).toBe("Senior Software Engineer Intern");
    expect(parsed[0].location).toBe("Vancouver, BC");

    expect(parsed[1].company).toBe("Shopify");
    expect(parsed[1].roleTitle).toBe("Frontend Engineer Intern");
    expect(parsed[1].location).toBe("Toronto, ON / Remote");
  });

  it("2. skips malformed rows safely without crashing", () => {
    const malformedMarkdown = `
| Header 1 | Header 2 |
|---|---|
| Not a valid table row structure
|   |   |   |
    `;
    const parsed = parseMarkdownTable(malformedMarkdown);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBe(0);
  });

  it("3. handles missing optional fields (missing location) safely", () => {
    const parsed = parseMarkdownTable(SAMPLE_SIMPLIFY_MARKDOWN_TABLE);
    const googleJob = parsed.find((j) => j.company === "Google");
    expect(googleJob).toBeDefined();
    expect(googleJob?.location).toBe("");
  });

  it("4. importTier1Jobs runs bulk ingestion with deduplication", async () => {
    const UNIQUE_TEST_TABLE = `
| Company | Role | Location | Application Link | Age |
|---|---|---|---|---|
| [Unique Test Importer Co ${Date.now()}](https://test.com) | Unique Systems Engineer | Remote | [Apply](https://test.com/1) | 1d |
`;
    const result1 = await importTier1Jobs({ tableMarkdown: UNIQUE_TEST_TABLE });
    expect(result1.success).toBe(true);
    expect(result1.createdCount).toBe(1);

    // Re-run second time to test deduplication
    const result2 = await importTier1Jobs({ tableMarkdown: UNIQUE_TEST_TABLE });
    expect(result2.success).toBe(true);
    expect(result2.createdCount).toBe(0);
    expect(result2.skippedCount).toBe(1);
  });
});

describe("Tier 1 Bulk Import: Indexed Duplicate Checking & Query Bounding", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeMarkdownTable(
    rows: Array<{ company: string; roleTitle: string; location: string; url?: string; age?: string }>
  ): string {
    const header = [
      "| Company | Role | Location | Application Link | Age |",
      "|---|---|---|---|---|",
    ];
    const body = rows.map(
      (r, idx) =>
        `| ${r.company} | ${r.roleTitle} | ${r.location} | [Apply](${r.url ?? `https://example.com/jobs/${idx}`}) | ${r.age ?? "1d"} |`
    );
    return [...header, ...body].join("\n");
  }

  it("matches (company, roleTitle) case-sensitively", async () => {
    const suffix = `case-${Date.now()}`;
    const existingCompany = `CaseOrg-${suffix}`;
    const existingRole = `Backend Engineer-${suffix}`;

    activeStore.job.push({
      id: `job-${suffix}`,
      userId: null,
      company: existingCompany,
      roleTitle: existingRole,
      rawDescription: "placeholder",
      notes: "Tier 1 Bulk Import | Location: Remote",
      createdAt: new Date(),
    });

    const tableMarkdown = makeMarkdownTable([
      { company: existingCompany, roleTitle: existingRole, location: "Remote" },
      { company: existingCompany.toLowerCase(), roleTitle: existingRole, location: "Remote" },
      { company: existingCompany, roleTitle: existingRole.toLowerCase(), location: "Remote" },
    ]);

    const result = await importTier1Jobs({ tableMarkdown });
    expect(result.success).toBe(true);
    expect(result.skippedCount).toBe(1);
    expect(result.createdCount).toBe(2);
  });

  it("treats empty location as duplicate when (company, roleTitle) exists regardless of notes", async () => {
    const suffix = `emptyloc-${Date.now()}`;
    const company = `EmptyLocOrg-${suffix}`;
    const roleTitle = `Data Engineer-${suffix}`;

    activeStore.job.push({
      id: `job-${suffix}`,
      userId: null,
      company,
      roleTitle,
      rawDescription: "placeholder",
      notes: "Tier 1 Bulk Import | Location: Seattle, WA",
      createdAt: new Date(),
    });

    const tableMarkdown = makeMarkdownTable([{ company, roleTitle, location: "" }]);
    const result = await importTier1Jobs({ tableMarkdown });
    expect(result.success).toBe(true);
    expect(result.skippedCount).toBe(1);
    expect(result.createdCount).toBe(0);
  });

  it("treats null and empty string notes as duplicate matches even when location is provided", async () => {
    const suffix = `nullnotes-${Date.now()}`;
    const companyNull = `NullNotesOrg-${suffix}`;
    const companyEmpty = `EmptyNotesOrg-${suffix}`;
    const roleTitle = `Platform Engineer-${suffix}`;

    activeStore.job.push(
      {
        id: `job-null-${suffix}`,
        userId: null,
        company: companyNull,
        roleTitle,
        rawDescription: "placeholder",
        notes: null,
        createdAt: new Date(),
      },
      {
        id: `job-empty-${suffix}`,
        userId: null,
        company: companyEmpty,
        roleTitle,
        rawDescription: "placeholder",
        notes: "",
        createdAt: new Date(),
      }
    );

    const tableMarkdown = makeMarkdownTable([
      { company: companyNull, roleTitle, location: "Vancouver, BC" },
      { company: companyEmpty, roleTitle, location: "Toronto, ON" },
    ]);

    const result = await importTier1Jobs({ tableMarkdown });
    expect(result.success).toBe(true);
    expect(result.skippedCount).toBe(2);
    expect(result.createdCount).toBe(0);
  });

  it("allows import on location mismatch when existing notes specify a different location", async () => {
    const suffix = `locmismatch-${Date.now()}`;
    const company = `LocMismatchOrg-${suffix}`;
    const roleTitle = `Infra Engineer-${suffix}`;

    activeStore.job.push({
      id: `job-${suffix}`,
      userId: null,
      company,
      roleTitle,
      rawDescription: "placeholder",
      notes: "Tier 1 Bulk Import | Location: Austin, TX",
      createdAt: new Date(),
    });

    const tableMarkdown = makeMarkdownTable([
      { company, roleTitle, location: "Austin, TX" },
      { company, roleTitle, location: "New York, NY" },
    ]);

    const result = await importTier1Jobs({ tableMarkdown });
    expect(result.success).toBe(true);
    expect(result.skippedCount).toBe(1);
    expect(result.createdCount).toBe(1);
  });

  it("does not collide when company or role names contain :: delimiter characters", async () => {
    const suffix = `delim-${Date.now()}`;

    activeStore.job.push({
      id: `job-${suffix}`,
      userId: null,
      company: `Alpha::Beta-${suffix}`,
      roleTitle: `Gamma-${suffix}`,
      rawDescription: "placeholder",
      notes: "Tier 1 Bulk Import | Location: Remote",
      createdAt: new Date(),
    });

    const tableMarkdown = makeMarkdownTable([
      { company: `Alpha`, roleTitle: `Beta-${suffix}::Gamma-${suffix}`, location: "Remote" },
      { company: `Alpha::Beta-${suffix}`, roleTitle: `Gamma-${suffix}`, location: "Remote" },
    ]);

    const result = await importTier1Jobs({ tableMarkdown });
    expect(result.success).toBe(true);
    expect(result.skippedCount).toBe(1);
    expect(result.createdCount).toBe(1);
  });

  it("skips existing rows with null company or roleTitle without throwing", async () => {
    const suffix = `nullfields-${Date.now()}`;
    const company = `NullFieldsOrg-${suffix}`;
    const roleTitle = `Security Engineer-${suffix}`;

    const findManySpy = vi.spyOn(prisma.job, "findMany").mockImplementation(((args?: { select?: unknown }) => {
      if (args?.select) {
        return Promise.resolve([
          { company: null, roleTitle, notes: null },
          { company, roleTitle: null, notes: null },
        ]);
      }
      return Promise.resolve([]);
    }) as unknown as typeof prisma.job.findMany);
    vi.spyOn(prisma.job, "createMany").mockResolvedValue({ count: 1 } as Awaited<
      ReturnType<typeof prisma.job.createMany>
    >);

    const tableMarkdown = makeMarkdownTable([{ company, roleTitle, location: "Remote" }]);
    const result = await importTier1Jobs({ tableMarkdown });

    expect(findManySpy).toHaveBeenCalled();
    expect(result.success).toBe(true);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(0);
  });

  it("filters existing jobs by imported companies with userId visibility and chunks batches of 1,000", async () => {
    const totalCompanies = 2250;
    const rows = Array.from({ length: totalCompanies }, (_, i) => ({
      company: `BatchOrg-${i}`,
      roleTitle: `Engineer-${i}`,
      location: "Remote",
    }));

    type FindManyArgs = {
      select?: unknown;
      where?: {
        OR?: Array<{ userId: string | null }>;
        company?: { in?: string[] };
      };
    };
    const preFetchCalls: FindManyArgs[] = [];
    vi.spyOn(prisma.job, "findMany").mockImplementation(((args?: FindManyArgs) => {
      if (args?.select) {
        preFetchCalls.push(args);
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    }) as unknown as typeof prisma.job.findMany);
    vi.spyOn(prisma.job, "createMany").mockResolvedValue({ count: totalCompanies } as Awaited<
      ReturnType<typeof prisma.job.createMany>
    >);

    const result = await importTier1Jobs({
      tableMarkdown: makeMarkdownTable(rows),
      userId: "user-batch-test",
    });

    expect(result.success).toBe(true);
    expect(result.createdCount).toBe(totalCompanies);
    expect(result.skippedCount).toBe(0);

    // 2250 unique companies -> 3 chunks: 1000, 1000, 250
    expect(preFetchCalls).toHaveLength(3);
    expect(preFetchCalls.map((c) => c.where?.company?.in?.length)).toEqual([1000, 1000, 250]);
    for (const call of preFetchCalls) {
      expect(call.where?.OR).toEqual([{ userId: "user-batch-test" }, { userId: null }]);
    }
  });

  it("matches reference quadratic duplicate counts across N=M=500, 2000, and 5000 at 0% and 50% overlap", async () => {
    const sizes = [500, 2000, 5000];
    const overlaps = [0, 0.5];

    for (const overlap of overlaps) {
      for (const size of sizes) {
        const overlapCount = Math.floor(size * overlap);
        const rows: Array<{ company: string; roleTitle: string; location: string }> = [];
        const existingJobs: Array<{ company: string | null; roleTitle: string | null; notes: string | null }> = [];

        for (let i = 0; i < size; i++) {
          const company = `ScaleOrg-${i}`;
          const roleTitle = `Software Engineer-${i}`;
          const location = i % 2 === 0 ? "Remote" : "Toronto, ON";
          rows.push({ company, roleTitle, location });

          if (i < overlapCount) {
            existingJobs.push({
              company,
              roleTitle,
              notes: `Tier 1 Bulk Import | Location: ${location}`,
            });
          } else {
            existingJobs.push({
              company: `OtherOrg-${i}`,
              roleTitle: `OtherPosition-${i}`,
              notes: "Tier 1 Bulk Import | Location: New York, NY",
            });
          }
        }

        // Reference quadratic count on a single pass (only computed for 500 to keep test fast;
        // exact counts are analytically overlapCount / size - overlapCount for all sizes)
        if (size === 500) {
          let refSkipped = 0;
          let refCreated = 0;
          for (const row of rows) {
            const isDup = existingJobs.some((job) => {
              if (job.company !== row.company || job.roleTitle !== row.roleTitle) return false;
              if (!row.location) return true;
              return !job.notes || job.notes.includes(`Location: ${row.location}`);
            });
            if (isDup) refSkipped++;
            else refCreated++;
          }
          expect(refSkipped).toBe(overlapCount);
          expect(refCreated).toBe(size - overlapCount);
        }

        vi.spyOn(prisma.job, "findMany").mockImplementation(((args?: {
          select?: unknown;
          where?: { company?: { in?: string[] } };
        }) => {
          if (args?.select) {
            const companySet = new Set<string>(args.where?.company?.in ?? []);
            return Promise.resolve(
              existingJobs.filter(
                (job) => job.company !== null && companySet.has(job.company)
              )
            );
          }
          return Promise.resolve([]);
        }) as unknown as typeof prisma.job.findMany);
        vi.spyOn(prisma.job, "createMany").mockResolvedValue({ count: 0 } as Awaited<
          ReturnType<typeof prisma.job.createMany>
        >);

        const result = await importTier1Jobs({ tableMarkdown: makeMarkdownTable(rows) });
        expect(result.success).toBe(true);
        expect(result.skippedCount).toBe(overlapCount);
        expect(result.createdCount).toBe(size - overlapCount);
        expect(result.totalProcessed).toBe(size);

        vi.restoreAllMocks();
      }
    }
  });
});
