import crypto from "node:crypto";

export interface ShareAiResponseOptions<T> {
  /** Optional short-TTL cache duration in ms (0 = in-flight deduplication only). */
  ttlMs?: number;
  /** Maximum LRU entries stored in memory (default: 100). */
  maxEntries?: number;
  /** Predicate deciding whether a resolved value should be stored in the TTL cache. */
  shouldCache?: (value: T) => boolean;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 100;
const inflightRequests = new Map<string, Promise<unknown>>();
const responseCache = new Map<string, CacheEntry<unknown>>();

function evictExpiredAndOverflow(now: number, maxEntries: number) {
  for (const [key, entry] of responseCache) {
    if (entry.expiresAt <= now) {
      responseCache.delete(key);
    }
  }
  while (responseCache.size > maxEntries) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey === undefined) break;
    responseCache.delete(oldestKey);
  }
}

/**
 * Hashes user- and config-scoped inputs into a fixed SHA-256 key.
 * Callers must never pass raw BYOK API keys into `parts`.
 */
export function hashAiCacheKey(parts: unknown[]): string {
  const hash = crypto.createHash("sha256");
  hash.update(JSON.stringify(parts));
  return hash.digest("hex");
}

/**
 * Deduplicates concurrent in-flight AI calls by key and optionally caches
 * successful read-only responses in a bounded short-TTL LRU cache.
 */
export async function shareAiResponse<T>(
  key: string,
  fn: () => Promise<T>,
  options?: ShareAiResponseOptions<T>
): Promise<T> {
  const ttlMs = options?.ttlMs ?? 0;
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const now = Date.now();

  if (ttlMs > 0) {
    const cached = responseCache.get(key);
    if (cached) {
      if (cached.expiresAt > now) {
        // Refresh LRU recency
        responseCache.delete(key);
        responseCache.set(key, cached);
        return cached.value as T;
      }
      responseCache.delete(key);
    }
  }

  const existingInflight = inflightRequests.get(key);
  if (existingInflight) {
    return existingInflight as Promise<T>;
  }

  const promise = fn()
    .then((value) => {
      if (ttlMs > 0 && (!options?.shouldCache || options.shouldCache(value))) {
        const writeTime = Date.now();
        responseCache.delete(key);
        responseCache.set(key, { value, expiresAt: writeTime + ttlMs });
        evictExpiredAndOverflow(writeTime, maxEntries);
      }
      return value;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}

export function clearAiResponseCacheForTests(): void {
  inflightRequests.clear();
  responseCache.clear();
}
