"use client";

import React, { useRef } from "react";
import { seedClientCache } from "@/lib/client-cache";

export interface SeedCacheEntry {
  key: string;
  value: unknown;
  seededAt?: number;
}

interface WorkspaceCacheSeederProps {
  entries: SeedCacheEntry[];
  children: React.ReactNode;
}

export function WorkspaceCacheSeeder({ entries, children }: WorkspaceCacheSeederProps) {
  const seededRef = useRef<SeedCacheEntry[] | null>(null);

  if (typeof window !== "undefined" && seededRef.current !== entries) {
    for (const entry of entries) {
      seedClientCache(entry.key, entry.value, { seededAt: entry.seededAt });
    }
    seededRef.current = entries;
  }

  return <>{children}</>;
}
