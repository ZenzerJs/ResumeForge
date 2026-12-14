"use client";

import React, { useRef } from "react";
import { seedClientCache } from "@/lib/client-cache";

export interface SeedCacheEntry {
  key: string;
  value: unknown;
}

interface WorkspaceCacheSeederProps {
  entries: SeedCacheEntry[];
  children: React.ReactNode;
}

/**
 * Synchronously seeds the client-side workspace cache from Server Component
 * prefetched data before child workspace effects run, eliminating initial
 * client-side fetch waterfalls without risking server-side cross-request state.
 */
export function WorkspaceCacheSeeder({ entries, children }: WorkspaceCacheSeederProps) {
  const seededRef = useRef<SeedCacheEntry[] | null>(null);

  if (typeof window !== "undefined" && seededRef.current !== entries) {
    for (const entry of entries) {
      seedClientCache(entry.key, entry.value);
    }
    seededRef.current = entries;
  }

  return <>{children}</>;
}
