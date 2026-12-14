import { z } from "zod";
import { APPLICATION_EVENT_TYPES } from "@/lib/applications/event-history";
import { JobRequirementsSchema } from "@/lib/jd-parser/types";

export const GUEST_EVIDENCE_MIGRATION_BATCH_SIZE = 50;
export const GUEST_JOB_MIGRATION_BATCH_SIZE = 25;

export const GuestMigrationJobStatusSchema = z.enum([
  "SAVED",
  "APPLIED",
  "INTERVIEWING",
  "OFFER",
  "REJECTED",
  "ARCHIVED",
]);
export type GuestMigrationJobStatus = z.infer<typeof GuestMigrationJobStatusSchema>;

export const GuestMigrationEvidenceBulletSchema = z
  .object({
    clientId: z.string().min(1).max(512).optional(),
    text: z.string().min(1).max(10_000),
    technologies: z.array(z.string().max(200)).max(100).optional(),
    roleAffinity: z.array(z.string().max(200)).max(100).optional(),
    verified: z.boolean().optional(),
    orderIndex: z.number().int().nonnegative().max(10_000).optional(),
  })
  .strict();

export const GuestMigrationEvidenceItemSchema = z
  .object({
    clientId: z.string().min(1).max(512).optional(),
    title: z.string().min(1).max(500),
    organization: z.string().max(500).nullish(),
    dates: z.string().max(200).nullish(),
    category: z.string().min(1).max(50).default("PROJECT"),
    verifiedSummary: z.string().max(20_000).optional(),
    status: z.enum(["draft", "verified", "archived"]).optional(),
    tags: z.array(z.string().max(200)).max(100).optional(),
    bullets: z
      .array(z.union([z.string().min(1).max(10_000), GuestMigrationEvidenceBulletSchema]))
      .max(200)
      .optional(),
  })
  .strict();
export type GuestMigrationEvidenceItemInput = z.infer<typeof GuestMigrationEvidenceItemSchema>;

export const GuestMigrationResumeSchema = z
  .object({
    clientId: z.string().min(1).max(512),
    title: z.string().min(1).max(100),
    typstSource: z.string().min(1).max(500_000),
    isMaster: z.boolean().optional(),
  })
  .strict();
export type GuestMigrationResumeInput = z.infer<typeof GuestMigrationResumeSchema>;

export const GuestMigrationCoverLetterSchema = z
  .object({
    clientId: z.string().min(1).max(512),
    title: z.string().min(1).max(500),
    salutation: z.string().max(1_000).optional(),
    openingParagraph: z.string().min(1).max(20_000),
    bodyParagraphs: z.array(z.string().max(20_000)).min(1).max(50),
    closingParagraph: z.string().min(1).max(20_000),
    fullMarkdown: z.string().min(1).max(100_000),
    typstSource: z.string().max(500_000).nullish(),
    evidenceCitations: z.array(z.string().min(1).max(512)).max(200).optional(),
    status: z.enum(["DRAFT", "FINAL"]).optional(),
  })
  .strict();
export type GuestMigrationCoverLetterInput = z.infer<typeof GuestMigrationCoverLetterSchema>;

export const GuestMigrationApplicationEventSchema = z
  .object({
    clientId: z.string().min(1).max(512),
    eventType: z.enum(APPLICATION_EVENT_TYPES),
    fromStatus: GuestMigrationJobStatusSchema.optional(),
    occurredAt: z.string().min(1).max(80),
    recordedAt: z.string().min(1).max(80).optional(),
    snapshotRef: z
      .object({
        variantId: z.string().trim().min(1).max(128).optional(),
        packageHash: z.string().trim().min(8).max(128).optional(),
        revision: z.string().trim().min(1).max(256).optional(),
      })
      .strict()
      .optional(),
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
    correctedFromEventId: z.string().trim().min(1).max(512).optional(),
    correctionReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();
export type GuestMigrationApplicationEventInput = z.infer<typeof GuestMigrationApplicationEventSchema>;

export const GuestMigrationJobSchema = z
  .object({
    clientId: z.string().min(1).max(512),
    company: z.string().max(500).nullish(),
    roleTitle: z.string().max(500).nullish(),
    rawDescription: z.string().max(200_000).optional(),
    source: z.string().min(1).max(80).optional(),
    extractedRequirements: JobRequirementsSchema.optional(),
    requirementsSource: z.enum(["unparsed", "auto", "ingested", "manual"]).optional(),
    status: GuestMigrationJobStatusSchema.optional(),
    appliedAt: z.string().max(80).nullish(),
    notes: z.string().max(50_000).nullish(),
    salaryLabel: z.string().max(500).nullish(),
    extractFailure: z.string().max(2_000).nullish(),
    createdAt: z.string().max(80).optional(),
    requisitionKey: z.string().min(1).max(1_000).optional(),
    coverLetters: z.array(GuestMigrationCoverLetterSchema).max(50).optional(),
    events: z.array(GuestMigrationApplicationEventSchema).max(500).optional(),
  })
  .strict();
export type GuestMigrationJobInput = z.infer<typeof GuestMigrationJobSchema>;

export type GuestMigrationEntityKind = "resume" | "evidence" | "job";

export function guestMigrationIdempotencyKey(
  migrationId: string,
  kind: GuestMigrationEntityKind | "discard",
  batchIndex: number,
): string {
  return `guest-migration:${migrationId}:${kind}:${batchIndex}`;
}

export { isCustomGuestDraftSource } from "@/lib/auth/guest-migration-check";
