import { createHash } from "node:crypto";

export type GuestMigrationScopedKind =
  | "resume"
  | "evidence"
  | "bullet"
  | "job"
  | "application"
  | "application-event"
  | "cover-letter";

export function migrationScopedId(userId: string, kind: GuestMigrationScopedKind, legacyKey: string): string {
  const hash = createHash("sha256")
    .update("resumeforge-guest-migration-v1")
    .update("\0")
    .update(userId)
    .update("\0")
    .update(kind)
    .update("\0")
    .update(legacyKey)
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

export function legacyMigrationKey(prefix: string, value: unknown): string {
  const hash = createHash("sha256").update(stableStringify(value)).digest("hex");
  return `${prefix}-${hash.slice(0, 32)}`;
}

export function parseMigrationDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
