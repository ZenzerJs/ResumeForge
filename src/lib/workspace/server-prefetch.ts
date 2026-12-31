import { isDemoMode } from "@/lib/demo-mode";
import { getServerUserId } from "@/lib/security/server-session";
import { getMasterResumeText, getResumes } from "@/lib/db/resumes";
import { getEvidenceItems } from "@/lib/db/evidence";
import { buildTailoringValidationContext } from "@/lib/facts/extract";
import type { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import {
  EVIDENCE_CACHE_KEY,
  MASTER_RESUME_CACHE_KEY,
  RESUMES_CACHE_KEY,
} from "@/lib/client-cache";
import type { SeedCacheEntry } from "@/components/workspace/workspace-cache-seeder";

function serializeForClient<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function tallyEvidenceCounts(items: Array<{ status: string }>) {
  let verified = 0;
  let draft = 0;
  let archived = 0;
  for (const item of items) {
    if (item.status === "verified") verified++;
    else if (item.status === "draft") draft++;
    else if (item.status === "archived") archived++;
  }
  return {
    verified,
    draft,
    archived,
    active: verified + draft,
    total: items.length,
  };
}

export async function prefetchResumesAndEvidence(): Promise<SeedCacheEntry[]> {
  if (isDemoMode()) return [];
  try {
    const userId = await getServerUserId();
    const seededAt = Date.now();
    if (!userId) {
      return [
        {
          key: RESUMES_CACHE_KEY,
          value: { success: true, data: [], guest: true, validationContext: null },
          seededAt,
        },
        {
          key: EVIDENCE_CACHE_KEY,
          value: { success: true, data: [], guest: true },
          seededAt,
        },
      ];
    }

    const [resumes, ownedEvidence] = await Promise.all([
      getResumes(userId),
      getEvidenceItems(undefined, userId),
    ]);
    const counts = tallyEvidenceCounts(ownedEvidence);

    const master = resumes.find((r) => r.isMaster);
    let validationContext: TailoringValidationContext | null = null;
    if (master && "factSnapshot" in master && master.factSnapshot) {
      const activeEvidence = ownedEvidence.filter((item) => item.status !== "archived");
      validationContext = buildTailoringValidationContext(
        master.factSnapshot as unknown as ResumeFacts,
        activeEvidence,
        { ownerId: userId, authoritativeEvidence: true }
      );
    }

    return [
      {
        key: RESUMES_CACHE_KEY,
        value: serializeForClient({ success: true, data: resumes, validationContext }),
        seededAt,
      },
      {
        key: EVIDENCE_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: ownedEvidence,
          counts,
        }),
        seededAt,
      },
    ];
  } catch {
    return [];
  }
}

export async function prefetchTrackerResumesAndEvidence(): Promise<SeedCacheEntry[]> {
  if (isDemoMode()) return [];
  try {
    const userId = await getServerUserId();
    const seededAt = Date.now();
    if (!userId) {
      return [
        {
          key: MASTER_RESUME_CACHE_KEY,
          value: { success: true, data: [], guest: true },
          seededAt,
        },
        {
          key: EVIDENCE_CACHE_KEY,
          value: { success: true, data: [], guest: true },
          seededAt,
        },
      ];
    }

    const [masterResume, ownedEvidence] = await Promise.all([
      getMasterResumeText(userId),
      getEvidenceItems(undefined, userId),
    ]);
    const counts = tallyEvidenceCounts(ownedEvidence);

    return [
      {
        key: MASTER_RESUME_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: masterResume ? [masterResume] : [],
        }),
        seededAt,
      },
      {
        key: EVIDENCE_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: ownedEvidence,
          counts,
        }),
        seededAt,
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
    const seededAt = Date.now();
    if (!userId) {
      return [
        { key: EVIDENCE_CACHE_KEY, value: { success: true, data: [], guest: true }, seededAt },
      ];
    }

    const allItems = await getEvidenceItems(undefined, userId);
    const counts = tallyEvidenceCounts(allItems);

    return [
      {
        key: EVIDENCE_CACHE_KEY,
        value: serializeForClient({
          success: true,
          data: allItems,
          counts,
        }),
        seededAt,
      },
    ];
  } catch {
    return [];
  }
}
