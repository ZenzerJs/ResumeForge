import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MAX_FTS_CANDIDATES = 5000;

export interface JobFtsScope {
  userId?: string;
}

export interface IngestedJobFtsScope {
  source?: string;
  workplaceType?: string;
}

/**
 * Queries Postgres stored generated tsvector `Job.searchVector` via GIN index,
 * scoped to the viewer's visible jobs and ordered newest-first.
 * Returns `null` when `$queryRaw` is unavailable or the generated column does not
 * exist yet (e.g., unit-test mocks), signaling the caller to fall back to Prisma filters.
 */
export async function findFtsMatchingJobIds(
  query: string,
  scope?: JobFtsScope
): Promise<string[] | null> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (typeof prisma.$queryRaw !== "function") return null;

  try {
    const viewerCondition = scope?.userId
      ? Prisma.sql`("userId" IS NULL OR "userId" = ${scope.userId})`
      : Prisma.sql`"userId" IS NULL`;

    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Job"
      WHERE ${viewerCondition}
        AND "searchVector" @@ websearch_to_tsquery('english', ${trimmed})
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT ${MAX_FTS_CANDIDATES}
    `;
    return rows.map((r) => r.id);
  } catch {
    return null;
  }
}

/**
 * Queries Postgres stored generated tsvector `IngestedJob.searchVector` via GIN index,
 * scoped by optional source/workplaceType filters and ordered by postedAt DESC NULLS LAST.
 * Returns `null` on fallback so callers can retain Prisma `contains` filtering.
 */
export async function findFtsMatchingIngestedJobIds(
  query: string,
  scope?: IngestedJobFtsScope
): Promise<string[] | null> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (typeof prisma.$queryRaw !== "function") return null;

  try {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`"searchVector" @@ websearch_to_tsquery('english', ${trimmed})`,
    ];
    if (scope?.source) {
      conditions.push(Prisma.sql`"source" = ${scope.source}::"JobSource"`);
    }
    if (scope?.workplaceType) {
      conditions.push(Prisma.sql`"workplaceType" = ${scope.workplaceType}::"WorkplaceType"`);
    }
    const whereSql = Prisma.join(conditions, " AND ");

    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "IngestedJob"
      WHERE ${whereSql}
      ORDER BY "postedAt" DESC NULLS LAST, "createdAt" DESC
      LIMIT ${MAX_FTS_CANDIDATES}
    `;
    return rows.map((r) => r.id);
  } catch {
    return null;
  }
}
