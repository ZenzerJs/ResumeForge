import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SCHEMA_PATH = path.join(process.cwd(), "prisma", "schema.prisma");
const MIGRATION_PATH = path.join(
  process.cwd(),
  "prisma",
  "migrations",
  "20261223000000_add_missing_fk_indexes",
  "migration.sql"
);

function extractModelBlock(schemaSource: string, modelName: string): string {
  const pattern = new RegExp(`model\\s+${modelName}\\s*\\{([\\s\\S]*?)\\n\\}`, "m");
  const match = schemaSource.match(pattern);
  if (!match) {
    throw new Error(`Model ${modelName} not found in prisma/schema.prisma`);
  }
  return match[1];
}

describe("foreign key indexes schema and migration regression", () => {
  it("declares all four foreign key indexes on JobApplication and PatchProposalBatch in prisma/schema.prisma", () => {
    const schemaSource = fs.readFileSync(SCHEMA_PATH, "utf8");

    const jobApplicationBlock = extractModelBlock(schemaSource, "JobApplication");
    expect(jobApplicationBlock).toMatch(/@@index\(\[jobId\]\)/);
    expect(jobApplicationBlock).toMatch(/@@index\(\[variantId\]\)/);

    const patchProposalBatchBlock = extractModelBlock(schemaSource, "PatchProposalBatch");
    expect(patchProposalBatchBlock).toMatch(/@@index\(\[jobId\]\)/);
    expect(patchProposalBatchBlock).toMatch(/@@index\(\[masterResumeId\]\)/);
  });

  it("ships an idempotent migration creating all four foreign key indexes with IF NOT EXISTS", () => {
    expect(fs.existsSync(MIGRATION_PATH)).toBe(true);
    const migrationSql = fs.readFileSync(MIGRATION_PATH, "utf8");

    const expectedIndexes = [
      {
        name: "JobApplication_jobId_idx",
        table: "JobApplication",
        column: "jobId",
      },
      {
        name: "JobApplication_variantId_idx",
        table: "JobApplication",
        column: "variantId",
      },
      {
        name: "PatchProposalBatch_jobId_idx",
        table: "PatchProposalBatch",
        column: "jobId",
      },
      {
        name: "PatchProposalBatch_masterResumeId_idx",
        table: "PatchProposalBatch",
        column: "masterResumeId",
      },
    ];

    for (const { name, table, column } of expectedIndexes) {
      const statementPattern = new RegExp(
        `CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+"${name}"\\s+ON\\s+"${table}"\\s*\\(\\s*"${column}"\\s*\\)\\s*;`,
        "i"
      );
      expect(migrationSql).toMatch(statementPattern);
    }
  });
});
