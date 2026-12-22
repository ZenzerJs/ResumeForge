/**
 * Lightweight client-side SWR / in-flight deduplication cache for shared
 * read-only workspace endpoints (/api/resumes, /api/evidence, /api/connectors/status).
 * Never stores data across requests on the server (no-op when window is undefined).
 */

interface CacheEntry<T> {
  value?: T;
  fetchedAt: number;
  inflight?: Promise<T>;
}

const DEFAULT_TTL_MS = 30_000;
const store = new Map<string, CacheEntry<unknown>>();
const invalidatedAt = new Map<string, number>();
const prefixEpochs = new Map<string, number>();
let lastClearedAt = 0;
let globalClearEpoch = 0;
let epochCounter = 0;

function matchesKeyOrPrefix(key: string, keyOrPrefix: string): boolean {
  return (
    key === keyOrPrefix ||
    key.startsWith(`${keyOrPrefix}?`) ||
    key.startsWith(`${keyOrPrefix}/`)
  );
}

function getLatestInvalidation(key: string): number {
  let latest = lastClearedAt;
  for (const [prefix, ts] of invalidatedAt.entries()) {
    if (matchesKeyOrPrefix(key, prefix) && ts > latest) {
      latest = ts;
    }
  }
  return latest;
}

function getKeyEpoch(key: string): number {
  let latest = globalClearEpoch;
  for (const [prefix, ep] of prefixEpochs.entries()) {
    if (matchesKeyOrPrefix(key, prefix) && ep > latest) {
      latest = ep;
    }
  }
  return latest;
}

export function getCachedClientValue<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | undefined {
  if (typeof window === "undefined") return undefined;
  const entry = store.get(key) as CacheEntry<T> | undefined;
  if (!entry || entry.value === undefined) return undefined;
  if (Date.now() - entry.fetchedAt >= ttlMs) return undefined;
  return entry.value;
}

export function seedClientCache<T>(
  key: string,
  value: T,
  options?: { seededAt?: number }
): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const seededAt = options?.seededAt;
  if (seededAt !== undefined) {
    if (seededAt <= getLatestInvalidation(key)) return;
    const existing = store.get(key);
    if (existing && existing.value !== undefined && existing.fetchedAt >= seededAt) {
      return;
    }
  }
  store.set(key, {
    value,
    fetchedAt: seededAt !== undefined ? Math.min(now, seededAt) : now,
  });
}

export function invalidateClientCache(keyOrPrefix: string): void {
  if (typeof window === "undefined") return;
  invalidatedAt.set(keyOrPrefix, Date.now());
  prefixEpochs.set(keyOrPrefix, ++epochCounter);
  for (const key of store.keys()) {
    if (matchesKeyOrPrefix(key, keyOrPrefix)) {
      store.delete(key);
    }
  }
}

export function clearClientCache(): void {
  lastClearedAt = Date.now();
  globalClearEpoch = ++epochCounter;
  store.clear();
}

export async function cachedFetchJson<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { ttlMs?: number; forceRefresh?: boolean }
): Promise<T> {
  if (typeof window === "undefined") {
    return fetcher();
  }

  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const existing = store.get(key) as CacheEntry<T> | undefined;

  if (!options?.forceRefresh && existing) {
    if (existing.value !== undefined && Date.now() - existing.fetchedAt < ttlMs) {
      return existing.value;
    }
    if (existing.inflight) {
      return existing.inflight;
    }
  }

  const startEpoch = getKeyEpoch(key);

  const request = fetcher()
    .then((value) => {
      if (getKeyEpoch(key) === startEpoch) {
        store.set(key, { value, fetchedAt: Date.now() });
      }
      return value;
    })
    .catch((err) => {
      const current = store.get(key);
      if (current?.inflight === request) {
        if (current.value !== undefined && getKeyEpoch(key) === startEpoch) {
          store.set(key, { value: current.value, fetchedAt: current.fetchedAt });
        } else {
          store.delete(key);
        }
      }
      throw err;
    });

  store.set(key, {
    value: existing?.value,
    fetchedAt: existing?.fetchedAt ?? 0,
    inflight: request,
  });

  return request;
}

export const RESUMES_CACHE_KEY = "/api/resumes";
export const MASTER_RESUME_CACHE_KEY = "/api/resumes?fields=master";
export const EVIDENCE_CACHE_KEY = "/api/evidence";
export const CONNECTOR_STATUS_CACHE_KEY = "/api/connectors/status";

export function fetchResumesCached<T = unknown>(options?: {
  ttlMs?: number;
  forceRefresh?: boolean;
}): Promise<T> {
  return cachedFetchJson<T>(
    RESUMES_CACHE_KEY,
    async () => {
      const res = await fetch(RESUMES_CACHE_KEY);
      if (!res.ok) {
        throw new Error(`Failed to fetch resumes (${res.status})`);
      }
      return (await res.json()) as T;
    },
    options
  );
}

export function fetchMasterResumeCached<T = unknown>(options?: {
  ttlMs?: number;
  forceRefresh?: boolean;
}): Promise<T> {
  return cachedFetchJson<T>(
    MASTER_RESUME_CACHE_KEY,
    async () => {
      const res = await fetch(MASTER_RESUME_CACHE_KEY);
      if (!res.ok) {
        throw new Error(`Failed to fetch master resume (${res.status})`);
      }
      return (await res.json()) as T;
    },
    options
  );
}

export function invalidateResumesCache(): void {
  invalidateClientCache(RESUMES_CACHE_KEY);
}

export function fetchEvidenceCached<T = unknown>(options?: {
  ttlMs?: number;
  forceRefresh?: boolean;
}): Promise<T> {
  return cachedFetchJson<T>(
    EVIDENCE_CACHE_KEY,
    async () => {
      const res = await fetch(EVIDENCE_CACHE_KEY);
      if (!res.ok) {
        throw new Error(`Failed to fetch evidence (${res.status})`);
      }
      return (await res.json()) as T;
    },
    options
  );
}

export function invalidateEvidenceCache(): void {
  invalidateClientCache(EVIDENCE_CACHE_KEY);
}

export function fetchConnectorStatusCached<T = unknown>(options?: {
  ttlMs?: number;
  forceRefresh?: boolean;
}): Promise<T> {
  return cachedFetchJson<T>(
    CONNECTOR_STATUS_CACHE_KEY,
    async () => {
      const res = await fetch(CONNECTOR_STATUS_CACHE_KEY);
      if (!res.ok) {
        throw new Error(`Failed to fetch connector status (${res.status})`);
      }
      return (await res.json()) as T;
    },
    options
  );
}

export function invalidateConnectorStatusCache(): void {
  invalidateClientCache(CONNECTOR_STATUS_CACHE_KEY);
}
