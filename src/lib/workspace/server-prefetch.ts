import { isDemoMode } from "@/lib/demo-mode";
import { getServerUserId } from "@/lib/security/server-session";
import { getResumes } from "@/lib/db/resumes";
import { getEvidenceItems, getEvidenceStatusCounts } from "@/lib/db/evidence";
import { buildTailoringValidationContext } from "@/lib/facts/extract";
import type { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import { EVIDENCE_CACHE_KEY, RESUMES_CACHE_KEY } from "@/lib/client-cache";
import type { SeedCacheEntry } from "@/components/workspace/workspace-cache-seeder";

function serializeForClient<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function prefetchResumesAndEvidence(): Promise<SeedCacheEntry[]> {
  if (isDemoMode()) return [];
  try {
    const userId = await getServerUserId();
    if (!userId) {
      return [
        {
          key: RESUMES_CACHE_KEY,
          value: { success: true, data: [], guest: true, validationContext: null },
        },
        {
          key: EVIDENCE_CACHE_KEY,
          value: { success: true, data: [], guest: true },
        },
      ];
    }

    const [resumes, ownedEvidence, counts] = await Promise.all([
      getResumes(userId),
      getEvidenceItems(undefined, userId),
      getEvidenceStatusCounts(userId).catch(() => undefined),
    ]);

    const master = resumes.find((r) => r.isMaster);
    let validationContext: TailoringValidationContext | null = null;
    if (master?.factSnapshot) {
      validationContext = buildTailoringValidationContext(
        master.factSnapshot as unknown as ResumeFacts,
        ownedEvidence,
        { ownerId: userId, authoritativeEvidence: true }
      );
    }

    return [
      {
        key: RESUMES_CACHE_KEY,
        value: serializeForClient({ success: true, data: resumes, validationContext }),
      },
      {
        key: EVIDENCE_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: ownedEvidence,
          ...(counts ? { counts } : {}),
        }),
      },
    ];
  } catch {
    return [];
  }
}

export async function prefetchLibraryEvidence(): Promise<SeedCacheEntry[]> {
  if (isDemoMode()) return [];
  try {
    const userId = await getServerUserId();
    if (!userId) {
      return [
        { key: EVIDENCE_CACHE_KEY, value: { success: true, data: [], guest: true } },
        { key: `${EVIDENCE_CACHE_KEY}?status=active`, value: { success: true, data: [], guest: true } },
      ];
    }

    const [allItems, counts] = await Promise.all([
      getEvidenceItems(undefined, userId),
      getEvidenceStatusCounts(userId).catch(() => undefined),
    ]);

    const activeItems = allItems.filter((item) => item.status !== "archived");

    return [
      {
        key: EVIDENCE_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: allItems,
          ...(counts ? { counts } : {}),
        }),
      },
      {
        key: `${EVIDENCE_CACHE_KEY}?status=active`,
        value: serializeForClient({
          success: true,
          data: activeItems,
          ...(counts ? { counts } : {}),
        }),
      },
    ];
  } catch {
    return [];
  }
}
