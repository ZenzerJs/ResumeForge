import { prisma } from "@/lib/prisma";

const MAX_FTS_CANDIDATES = 2000;

/**
 * Uses the stored Postgres `tsvector` GIN index (`searchVector`) to match long
 * description text without forcing a sequential TOAST `ILIKE '%...%'` scan.
 *
 * Returns matching row IDs on Postgres, or `null` when `$queryRaw` is unavailable
 * (e.g. in-memory mock DB in unit tests) or the generated column is not yet present,
 * allowing callers to gracefully fall back to Prisma `contains`.
 */
export async function findFtsMatchingJobIds(query: string): Promise<string[] | null> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (typeof prisma.$queryRaw !== "function") return null;

  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Job"
      WHERE "searchVector" @@ websearch_to_tsquery('english', ${trimmed})
      LIMIT ${MAX_FTS_CANDIDATES}
    `;
    return rows.map((r) => r.id);
  } catch {
    return null;
  }
}

export async function findFtsMatchingIngestedJobIds(query: string): Promise<string[] | null> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (typeof prisma.$queryRaw !== "function") return null;

  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "IngestedJob"
      WHERE "searchVector" @@ websearch_to_tsquery('english', ${trimmed})
      LIMIT ${MAX_FTS_CANDIDATES}
    `;
    return rows.map((r) => r.id);
  } catch {
    return null;
  }
}
