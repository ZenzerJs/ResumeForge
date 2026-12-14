import { z } from "zod";
import { workspaceStorage } from "@/lib/workspace-storage";
import {
  WritingPreferencesSchema,
} from "@/lib/ai/writing-preferences";

export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_APP_ID = "resumeforge-workspace-backup";
export const BACKUP_PERSONAL_DATA_WARNING =
  "This backup contains personal information from your resume workspace. It does not contain API keys, provider credentials, or session tokens. Store it somewhere private.";
export const MAX_BACKUP_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 1024 * 1024;

export const BACKUP_STATE_STORAGE_KEY = "resumeforge_workspace_backup_state";
export const RESUME_STORAGE_KEY = "resumeforge_typst_source";
export const HAS_GUEST_DRAFT_STORAGE_KEY = "resumeforge_has_guest_draft";
export const EVIDENCE_STORAGE_KEY = "resumeforge_guest_evidence";
export const JOBS_STORAGE_KEY = "resumeforge_guest_jobs";
export const WRITING_PREFERENCES_STORAGE_KEY = "writing-preferences";

const MASTER_RESUME_ID = "workspace-master";
const GENERIC_ATTACHMENT_CONTENT_TYPE = "application/octet-stream";

type UnknownRecord = Record<string, unknown>;

export interface BackupStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const IsoLikeStringSchema = z.string().min(1);

export const BackupAttachmentSchema = z.object({
  id: z.string().min(1),
  filename: z.string().min(1).max(512),
  bytes: z.number().int().nonnegative(),
  dataBase64: z.string().optional(),
  contentType: z.string().max(255).optional(),
}).strict();
export type BackupAttachment = z.infer<typeof BackupAttachmentSchema>;
const AttachmentsSchema = z.array(BackupAttachmentSchema).max(100).optional();

export const BackupResumeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  typstSource: z.string(),
  isMaster: z.boolean(),
  isProtected: z.boolean().optional(),
  factSnapshot: z.unknown().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
  attachments: AttachmentsSchema,
}).strict();
export type BackupResume = z.infer<typeof BackupResumeSchema>;

export const BackupBulletSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  technologies: z.array(z.string()).optional(),
  roleAffinity: z.array(z.string()).optional(),
  verified: z.boolean().optional(),
  orderIndex: z.number().int().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
}).strict();
export type BackupBullet = z.infer<typeof BackupBulletSchema>;

export const BackupEvidenceSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  title: z.string().min(1),
  organization: z.string().nullable().optional(),
  dates: z.string().nullable().optional(),
  verifiedSummary: z.string(),
  tags: z.array(z.string()),
  status: z.enum(["draft", "verified", "archived"]),
  bullets: z.array(BackupBulletSchema),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
  needsReview: z.boolean().optional(),
  duplicateTargetId: z.string().optional(),
  exactTitleOrgMatch: z.boolean().optional(),
  similarityScore: z.number().optional(),
  candidateBullet: z.string().optional(),
  existingBullet: z.string().optional(),
  attachments: AttachmentsSchema,
}).strict();
export type BackupEvidence = z.infer<typeof BackupEvidenceSchema>;

export const BackupRequirementsSchema = z.object({
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  domainTerms: z.array(z.string()),
  terms: z.array(z.unknown()).optional(),
  roleTitle: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
}).strict();
export type BackupRequirements = z.infer<typeof BackupRequirementsSchema>;

export const BackupJobVariantSchema = z.object({
  id: z.string().min(1),
  masterResumeId: z.string().optional(),
  jobId: z.string().optional(),
  variantTitle: z.string(),
  typstContent: z.string().optional(),
  status: z.string().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
}).strict();
export type BackupJobVariant = z.infer<typeof BackupJobVariantSchema>;

export const BackupCoverLetterSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().optional(),
  variantId: z.string().nullable().optional(),
  title: z.string(),
  salutation: z.string().optional(),
  openingParagraph: z.string().optional(),
  bodyParagraphs: z.array(z.string()).optional(),
  closingParagraph: z.string().optional(),
  fullMarkdown: z.string().optional(),
  typstSource: z.string().nullable().optional(),
  evidenceCitations: z.array(z.string()).optional(),
  status: z.string().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
}).strict();
export type BackupCoverLetter = z.infer<typeof BackupCoverLetterSchema>;

export const BackupCoverLetterDraftSchema = z.object({
  title: z.string(),
  salutation: z.string().optional(),
  openingParagraph: z.string(),
  bodyParagraphs: z.array(z.string()),
  closingParagraph: z.string(),
  fullMarkdown: z.string(),
  evidenceCitations: z.array(z.string()),
  gapsAddressed: z.array(z.string()).optional(),
}).strict();
export type BackupCoverLetterDraft = z.infer<typeof BackupCoverLetterDraftSchema>;

export const BackupJobSchema = z.object({
  id: z.string().min(1),
  ingestedJobId: z.string().optional(),
  company: z.string().nullable().optional(),
  roleTitle: z.string().nullable().optional(),
  rawDescription: z.string().optional(),
  source: z.string().min(1),
  extractedRequirements: BackupRequirementsSchema,
  requirementsStatus: z.string().optional(),
  requirementsSource: z.string().optional(),
  status: z.enum(["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED", "ARCHIVED"]),
  appliedAt: IsoLikeStringSchema.nullable().optional(),
  applicationUpdatedAt: IsoLikeStringSchema.nullable().optional(),
  appliedVariantId: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  salaryLabel: z.string().nullable().optional(),
  isPlaceholder: z.boolean().optional(),
  hasFullDescription: z.boolean().optional(),
  extractFailure: z.string().nullable().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
  variants: z.array(BackupJobVariantSchema).optional(),
  coverLetters: z.array(BackupCoverLetterSchema).optional(),
  coverLetterDraft: BackupCoverLetterDraftSchema.optional(),
  attachments: AttachmentsSchema,
}).strict().superRefine((job, ctx) => {
  if (!job.company?.trim() && !job.roleTitle?.trim() && !job.rawDescription?.trim()) {
    ctx.addIssue({
      code: "custom",
      path: ["rawDescription"],
      message: "Job must include a company, role title, or description.",
    });
  }
});
export type BackupJob = z.infer<typeof BackupJobSchema>;

export const BackupNoteSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().optional(),
  text: z.string(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
  attachments: AttachmentsSchema,
}).strict();
export type BackupNote = z.infer<typeof BackupNoteSchema>;

export const BackupDraftSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  title: z.string().optional(),
  content: z.string().optional(),
  typstSource: z.string().optional(),
  isMaster: z.boolean().optional(),
  status: z.string().optional(),
  jobId: z.string().optional(),
  resumeId: z.string().optional(),
  variantId: z.string().optional(),
  createdAt: IsoLikeStringSchema.optional(),
  updatedAt: IsoLikeStringSchema.optional(),
  attachments: AttachmentsSchema,
}).strict();
export type BackupDraft = z.infer<typeof BackupDraftSchema>;

export const BackupCitationSchema = z.object({
  id: z.string().min(1),
  patchId: z.string().optional(),
  evidenceId: z.string().optional(),
  bulletId: z.string().optional(),
  source: z.string().optional(),
  targetId: z.string().optional(),
  createdAt: IsoLikeStringSchema.optional(),
}).strict().superRefine((citation, ctx) => {
  if (!citation.evidenceId && !citation.bulletId) {
    ctx.addIssue({
      code: "custom",
      path: ["evidenceId"],
      message: "Citation requires an evidenceId, a bulletId, or both.",
    });
  }
});
export type BackupCitation = z.infer<typeof BackupCitationSchema>;

export const BackupEventSchema = z.object({
  id: z.string().min(1),
  jobId: z.string().min(1),
  fromStatus: z.string().nullable().optional(),
  toStatus: z.string().min(1),
  at: IsoLikeStringSchema,
}).strict();
export type BackupEvent = z.infer<typeof BackupEventSchema>;

const StrictWritingPreferencesSchema = WritingPreferencesSchema.strict();
export const BackupWritingPreferencesSchema = z.object({
  defaults: StrictWritingPreferencesSchema.optional(),
  overrides: z.record(z.string(), StrictWritingPreferencesSchema),
}).strict();
export type BackupWritingPreferences = z.infer<typeof BackupWritingPreferencesSchema>;

export const WorkspaceBackupDataSchema = z.object({
  resumes: z.array(BackupResumeSchema),
  evidence: z.array(BackupEvidenceSchema),
  jobs: z.array(BackupJobSchema),
  notes: z.array(BackupNoteSchema),
  drafts: z.array(BackupDraftSchema),
  citations: z.array(BackupCitationSchema),
  events: z.array(BackupEventSchema),
  writingPreferences: BackupWritingPreferencesSchema.nullable(),
}).strict();
export type WorkspaceBackupData = z.infer<typeof WorkspaceBackupDataSchema>;

const HashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const WorkspaceBackupFileSchema = z.object({
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  app: z.literal(BACKUP_APP_ID),
  exportedAt: IsoLikeStringSchema,
  containsPersonalInformation: z.literal(true),
  warning: z.string().min(1),
  contentHash: HashSchema,
  checksums: z.object({
    resumes: HashSchema,
    evidence: HashSchema,
    jobs: HashSchema,
    notes: HashSchema,
    drafts: HashSchema,
    citations: HashSchema,
    events: HashSchema,
    writingPreferences: HashSchema,
  }).strict(),
  data: WorkspaceBackupDataSchema,
}).strict();
export type WorkspaceBackupFile = z.infer<typeof WorkspaceBackupFileSchema>;

export interface WorkspaceBackupOptions {
  storage?: BackupStorageLike;
  now?: () => Date;
  maxAttachmentBytes?: number;
  maxBackupFileBytes?: number;
}

export interface BackupValidationIssue {
  code:
    | "unsupported-schema-version"
    | "malformed-object"
    | "missing-citation-target"
    | "citation-target-mismatch"
    | "oversized-attachment"
    | "oversized-backup"
    | "unsafe-path"
    | "broken-relationship"
    | "duplicate-id";
  message: string;
  path: string;
}

export interface BackupCollectionCounts {
  resumes: number;
  evidence: number;
  jobs: number;
  notes: number;
  drafts: number;
  citations: number;
  events: number;
  writingPreferences: number;
}

export interface BackupMasterConflict {
  existingResumeId: string;
  incomingResumeId: string;
  existingHash: string;
  incomingHash: string;
  defaultAction: "separate-draft";
}

export interface BackupConflictReport {
  masterResume: BackupMasterConflict | null;
  duplicateRecords: number;
  conflictingRecords: number;
}

export interface BackupImportPreview {
  ok: boolean;
  errorCount: number;
  errors: BackupValidationIssue[];
  errorCounts: Partial<Record<BackupValidationIssue["code"], number>>;
  counts: BackupCollectionCounts;
  conflicts: BackupConflictReport;
  backup?: WorkspaceBackupFile;
}

export interface ApplyBackupImportOptions extends WorkspaceBackupOptions {
  conflictPolicy?: "separate-draft" | "replace-master";
  confirmReplaceMaster?: boolean;
  simulateQuotaFailureOnKey?: string;
}

export interface BackupApplyResult {
  ok: boolean;
  error?: string;
  validation?: BackupImportPreview;
  appliedCounts?: BackupCollectionCounts;
  duplicateRecords?: number;
  conflictingRecords?: number;
  createdDraftIds?: string[];
  masterAction?: "none" | "created" | "identical" | "separate-draft" | "replaced" | "blocked";
  rolledBack?: boolean;
  rollbackErrors?: string[];
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function cleanString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}
function nullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" ? value : undefined;
}
function cleanBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
function cleanNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
function cleanInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) ? value : undefined;
}
function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
}
function parseJsonValue(raw: string | null): unknown {
  if (!raw) return undefined;
  try { return JSON.parse(raw) as unknown; } catch { return undefined; }
}
function arrayFromStorage(raw: string | null): unknown[] {
  const parsed = parseJsonValue(raw);
  return Array.isArray(parsed) ? parsed : [];
}
function withoutUndefined<T extends UnknownRecord>(value: T): T {
  const out: UnknownRecord = {};
  for (const [key, entry] of Object.entries(value)) if (entry !== undefined) out[key] = entry;
  return out as T;
}
function stableStringify(value: unknown): string {
  if (value === null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return "null";
}
function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
function deterministicId(prefix: string, value: unknown): string {
  return `${prefix}-${fnv1a(stableStringify(value))}`;
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}
function base64ByteLength(value: string): number | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) return null;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return Math.max(0, (value.length / 4) * 3 - padding);
}

function isSensitiveOrDisallowedKey(key: string): boolean {
  const lower = key.replace(/[-_\s]/g, "").toLowerCase();
  if (!lower) return true;
  if (lower === "key" || lower.endsWith("apikey") || lower.endsWith("accesskey")) return true;
  if (lower.endsWith("metadata")) return true;
  return (
    lower.includes("secret") ||
    lower.includes("token") ||
    lower.includes("credential") ||
    lower.includes("password") ||
    lower.includes("authorization") ||
    lower.includes("cookie") ||
    lower.includes("session") ||
    lower.includes("cache") ||
    lower.includes("privatekey") ||
    lower.includes("masterkey") ||
    lower.includes("providerconfig") ||
    lower.includes("providersettings") ||
    lower.includes("providerlog") ||
    lower.includes("providerrequest") ||
    lower.includes("providerresponse")
  );
}
function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 12) return undefined;
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeJsonValue(entry, depth + 1)).filter((entry) => entry !== undefined);
  }
  if (isRecord(value)) {
    const output: UnknownRecord = {};
    for (const [key, entry] of Object.entries(value)) {
      if (isSensitiveOrDisallowedKey(key)) continue;
      const clean = sanitizeJsonValue(entry, depth + 1);
      if (clean !== undefined) output[key] = clean;
    }
    return output;
  }
  return undefined;
}
function sanitizeUnknownRecord(value: unknown): UnknownRecord | undefined {
  const clean = sanitizeJsonValue(value);
  return isRecord(clean) ? clean : undefined;
}

function normalizeAttachments(value: unknown, ownerId: string): BackupAttachment[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const attachments: BackupAttachment[] = [];
  value.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const dataBase64 = cleanString(entry.dataBase64) ?? cleanString(entry.data);
    const declaredBytes = cleanInteger(entry.bytes) ?? cleanInteger(entry.sizeBytes) ?? cleanInteger(entry.size);
    const bytes = declaredBytes ?? (dataBase64 ? base64ByteLength(dataBase64) ?? 0 : 0);
    if (!Number.isInteger(bytes) || bytes < 0) return;
    const contentType = cleanString(entry.contentType);
    attachments.push(withoutUndefined({
      id: cleanString(entry.id) ?? `${ownerId}-attachment-${index + 1}`,
      filename: `attachment-${index + 1}`,
      bytes,
      dataBase64,
      contentType: contentType && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(contentType)
        ? contentType
        : GENERIC_ATTACHMENT_CONTENT_TYPE,
    }) as BackupAttachment);
  });
  return attachments.length > 0 ? attachments : undefined;
}

function normalizeRequirements(value: unknown): BackupRequirements {
  const input = isRecord(value) ? sanitizeUnknownRecord(value) ?? {} : {};
  return withoutUndefined({
    requiredSkills: stringArray(input.requiredSkills) ?? [],
    preferredSkills: stringArray(input.preferredSkills) ?? [],
    domainTerms: stringArray(input.domainTerms) ?? [],
    terms: Array.isArray(input.terms) ? input.terms : undefined,
    roleTitle: cleanString(input.roleTitle),
    company: cleanString(input.company),
    location: cleanString(input.location),
  }) as BackupRequirements;
}

function normalizeResume(raw: unknown, index: number): BackupResume | null {
  if (!isRecord(raw)) return null;
  const typstSource = typeof raw.typstSource === "string" ? raw.typstSource : undefined;
  if (typstSource === undefined) return null;
  const id = cleanString(raw.id) ?? deterministicId("resume", { typstSource, index });
  return withoutUndefined({
    id,
    title: cleanString(raw.title) ?? (raw.isMaster === true ? "Master resume" : `Resume ${index + 1}`),
    typstSource,
    isMaster: raw.isMaster === true,
    isProtected: cleanBoolean(raw.isProtected),
    factSnapshot: sanitizeJsonValue(raw.factSnapshot),
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
    attachments: normalizeAttachments(raw.attachments, id),
  }) as BackupResume;
}

function normalizeBullet(raw: unknown, evidenceId: string, index: number): BackupBullet | null {
  if (typeof raw === "string") {
    if (!raw.trim()) return null;
    return { id: `${evidenceId}-bullet-${index + 1}`, text: raw, orderIndex: index };
  }
  if (!isRecord(raw) || typeof raw.text !== "string") return null;
  return withoutUndefined({
    id: cleanString(raw.id) ?? `${evidenceId}-bullet-${index + 1}`,
    text: raw.text,
    technologies: stringArray(raw.technologies),
    roleAffinity: stringArray(raw.roleAffinity),
    verified: cleanBoolean(raw.verified),
    orderIndex: cleanInteger(raw.orderIndex) ?? index,
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
  }) as BackupBullet;
}

function normalizeEvidence(raw: unknown, index: number): BackupEvidence | null {
  if (!isRecord(raw)) return null;
  const title = cleanString(raw.title);
  if (!title) return null;
  const id = cleanString(raw.id) ?? deterministicId("evidence", { title, index });
  const tags = stringArray(raw.tags) ?? (typeof raw.tags === "string" ? stringArray(parseJsonValue(raw.tags)) : undefined);
  const bullets = Array.isArray(raw.bullets)
    ? raw.bullets.map((bullet, bulletIndex) => normalizeBullet(bullet, id, bulletIndex)).filter((bullet): bullet is BackupBullet => bullet !== null)
    : [];
  const status = raw.status === "verified" || raw.status === "archived" ? raw.status : "draft";
  return withoutUndefined({
    id,
    type: cleanString(raw.type) ?? cleanString(raw.category)?.toLowerCase() ?? "project",
    title,
    organization: nullableString(raw.organization),
    dates: nullableString(raw.dates),
    verifiedSummary: typeof raw.verifiedSummary === "string" ? raw.verifiedSummary : title,
    tags: tags ?? [],
    status,
    bullets,
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
    needsReview: cleanBoolean(raw.needsReview),
    duplicateTargetId: cleanString(raw.duplicateTargetId),
    exactTitleOrgMatch: cleanBoolean(raw.exactTitleOrgMatch),
    similarityScore: cleanNumber(raw.similarityScore),
    candidateBullet: typeof raw.candidateBullet === "string" ? raw.candidateBullet : undefined,
    existingBullet: typeof raw.existingBullet === "string" ? raw.existingBullet : undefined,
    attachments: normalizeAttachments(raw.attachments, id),
  }) as BackupEvidence;
}

function normalizeJobVariant(raw: unknown, jobId: string, index: number): BackupJobVariant | null {
  if (!isRecord(raw)) return null;
  const id = cleanString(raw.id) ?? `${jobId}-variant-${index + 1}`;
  const variantTitle = cleanString(raw.variantTitle) ?? cleanString(raw.title);
  if (!variantTitle) return null;
  return withoutUndefined({
    id,
    masterResumeId: cleanString(raw.masterResumeId),
    jobId: cleanString(raw.jobId) ?? jobId,
    variantTitle,
    typstContent: typeof raw.typstContent === "string" ? raw.typstContent : undefined,
    status: cleanString(raw.status),
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
  }) as BackupJobVariant;
}

function normalizeCoverLetter(raw: unknown, jobId: string, index: number): BackupCoverLetter | null {
  if (!isRecord(raw)) return null;
  const title = cleanString(raw.title);
  if (!title) return null;
  const id = cleanString(raw.id) ?? `${jobId}-cover-letter-${index + 1}`;
  return withoutUndefined({
    id,
    jobId: cleanString(raw.jobId) ?? jobId,
    variantId: nullableString(raw.variantId),
    title,
    salutation: typeof raw.salutation === "string" ? raw.salutation : undefined,
    openingParagraph: typeof raw.openingParagraph === "string" ? raw.openingParagraph : undefined,
    bodyParagraphs: stringArray(raw.bodyParagraphs),
    closingParagraph: typeof raw.closingParagraph === "string" ? raw.closingParagraph : undefined,
    fullMarkdown: typeof raw.fullMarkdown === "string" ? raw.fullMarkdown : undefined,
    typstSource: nullableString(raw.typstSource),
    evidenceCitations: stringArray(raw.evidenceCitations),
    status: cleanString(raw.status),
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
  }) as BackupCoverLetter;
}

function normalizeCoverLetterDraft(raw: unknown): BackupCoverLetterDraft | undefined {
  if (!isRecord(raw)) return undefined;
  const title = cleanString(raw.title);
  const openingParagraph = typeof raw.openingParagraph === "string" ? raw.openingParagraph : undefined;
  const closingParagraph = typeof raw.closingParagraph === "string" ? raw.closingParagraph : undefined;
  const fullMarkdown = typeof raw.fullMarkdown === "string" ? raw.fullMarkdown : undefined;
  const bodyParagraphs = stringArray(raw.bodyParagraphs);
  if (!title || !openingParagraph || !closingParagraph || !fullMarkdown || !bodyParagraphs) return undefined;
  return withoutUndefined({
    title,
    salutation: typeof raw.salutation === "string" ? raw.salutation : undefined,
    openingParagraph,
    bodyParagraphs,
    closingParagraph,
    fullMarkdown,
    evidenceCitations: stringArray(raw.evidenceCitations) ?? [],
    gapsAddressed: stringArray(raw.gapsAddressed),
  }) as BackupCoverLetterDraft;
}

function normalizeJob(raw: unknown, index: number): BackupJob | null {
  if (!isRecord(raw)) return null;
  const company = nullableString(raw.company);
  const roleTitle = nullableString(raw.roleTitle);
  const rawDescription = typeof raw.rawDescription === "string" ? raw.rawDescription : undefined;
  if (!company?.trim() && !roleTitle?.trim() && !rawDescription?.trim()) return null;
  const id = cleanString(raw.id) ?? deterministicId("job", { company, roleTitle, rawDescription, index });
  const variants = Array.isArray(raw.variants)
    ? raw.variants.map((variant, variantIndex) => normalizeJobVariant(variant, id, variantIndex)).filter((variant): variant is BackupJobVariant => variant !== null)
    : undefined;
  const coverLetters = Array.isArray(raw.coverLetters)
    ? raw.coverLetters.map((letter, letterIndex) => normalizeCoverLetter(letter, id, letterIndex)).filter((letter): letter is BackupCoverLetter => letter !== null)
    : undefined;
  const statusRaw = typeof raw.status === "string" ? raw.status.toUpperCase() : "SAVED";
  const status = ["SAVED", "APPLIED", "INTERVIEWING", "OFFER", "REJECTED", "ARCHIVED"].includes(statusRaw)
    ? (statusRaw as BackupJob["status"])
    : "SAVED";
  return withoutUndefined({
    id,
    ingestedJobId: cleanString(raw.ingestedJobId),
    company,
    roleTitle,
    rawDescription,
    source: cleanString(raw.source) ?? "pasted",
    extractedRequirements: normalizeRequirements(raw.extractedRequirements ?? raw.requirements),
    requirementsStatus: cleanString(raw.requirementsStatus),
    requirementsSource: cleanString(raw.requirementsSource),
    status,
    appliedAt: nullableString(raw.appliedAt),
    applicationUpdatedAt: nullableString(raw.applicationUpdatedAt),
    appliedVariantId: nullableString(raw.appliedVariantId),
    notes: nullableString(raw.notes),
    salaryLabel: nullableString(raw.salaryLabel),
    isPlaceholder: cleanBoolean(raw.isPlaceholder),
    hasFullDescription: cleanBoolean(raw.hasFullDescription),
    extractFailure: nullableString(raw.extractFailure),
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
    variants,
    coverLetters,
    coverLetterDraft: normalizeCoverLetterDraft(raw.coverLetterDraft),
    attachments: normalizeAttachments(raw.attachments, id),
  }) as BackupJob;
}

function normalizeNote(raw: unknown, index: number): BackupNote | null {
  if (!isRecord(raw)) return null;
  const text = typeof raw.text === "string" ? raw.text : undefined;
  if (text === undefined) return null;
  const id = cleanString(raw.id) ?? deterministicId("note", { text, index });
  return withoutUndefined({
    id,
    jobId: cleanString(raw.jobId),
    text,
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
    attachments: normalizeAttachments(raw.attachments, id),
  }) as BackupNote;
}

function normalizeDraft(raw: unknown, index: number): BackupDraft | null {
  if (!isRecord(raw)) return null;
  const content = typeof raw.content === "string" ? raw.content : undefined;
  const typstSource = typeof raw.typstSource === "string" ? raw.typstSource : undefined;
  if (content === undefined && typstSource === undefined) return null;
  const id = cleanString(raw.id) ?? deterministicId("draft", { content, typstSource, index });
  return withoutUndefined({
    id,
    kind: cleanString(raw.kind) ?? "document",
    title: cleanString(raw.title),
    content,
    typstSource,
    isMaster: cleanBoolean(raw.isMaster),
    status: cleanString(raw.status),
    jobId: cleanString(raw.jobId),
    resumeId: cleanString(raw.resumeId),
    variantId: cleanString(raw.variantId),
    createdAt: cleanString(raw.createdAt),
    updatedAt: cleanString(raw.updatedAt),
    attachments: normalizeAttachments(raw.attachments, id),
  }) as BackupDraft;
}

function normalizeCitation(raw: unknown, index: number): BackupCitation | null {
  if (!isRecord(raw)) return null;
  const evidenceId = cleanString(raw.evidenceId);
  const bulletId = cleanString(raw.bulletId);
  if (!evidenceId && !bulletId) return null;
  const id = cleanString(raw.id) ?? deterministicId("citation", { evidenceId, bulletId, index });
  return withoutUndefined({
    id,
    patchId: cleanString(raw.patchId),
    evidenceId,
    bulletId,
    source: cleanString(raw.source),
    targetId: cleanString(raw.targetId),
    createdAt: cleanString(raw.createdAt),
  }) as BackupCitation;
}

function normalizeEvent(raw: unknown, index: number): BackupEvent | null {
  if (!isRecord(raw)) return null;
  const jobId = cleanString(raw.jobId);
  const toStatus = cleanString(raw.toStatus);
  const at = cleanString(raw.at);
  if (!jobId || !toStatus || !at) return null;
  return withoutUndefined({
    id: cleanString(raw.id) ?? deterministicId("event", { jobId, toStatus, at, index }),
    jobId,
    fromStatus: nullableString(raw.fromStatus),
    toStatus,
    at,
  }) as BackupEvent;
}

function normalizeWritingPreferences(rawValue: unknown): BackupWritingPreferences | null {
  if (!isRecord(rawValue)) return null;
  const output: BackupWritingPreferences = { overrides: {} };
  if (rawValue.defaults !== undefined) {
    const defaults = WritingPreferencesSchema.safeParse(rawValue.defaults);
    if (defaults.success) output.defaults = defaults.data;
  }
  if (isRecord(rawValue.overrides)) {
    for (const [documentId, value] of Object.entries(rawValue.overrides)) {
      const cleanId = documentId.trim();
      if (!cleanId) continue;
      const parsed = WritingPreferencesSchema.safeParse(value);
      if (parsed.success) output.overrides[cleanId] = parsed.data;
    }
  }
  return output.defaults || Object.keys(output.overrides).length > 0 ? output : null;
}

function readStoredWritingPreferences(storage: BackupStorageLike): BackupWritingPreferences | null {
  return normalizeWritingPreferences(parseJsonValue(storage.getItem(WRITING_PREFERENCES_STORAGE_KEY)));
}

function emptyData(): WorkspaceBackupData {
  return {
    resumes: [], evidence: [], jobs: [], notes: [], drafts: [], citations: [], events: [],
    writingPreferences: null,
  };
}
function readBackupState(storage: BackupStorageLike): WorkspaceBackupData {
  const parsed = WorkspaceBackupDataSchema.safeParse(parseJsonValue(storage.getItem(BACKUP_STATE_STORAGE_KEY)));
  return parsed.success ? parsed.data : emptyData();
}
function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const output: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    output.push(item);
  }
  return output;
}
function deriveNotes(jobs: BackupJob[]): BackupNote[] {
  const notes: BackupNote[] = [];
  for (const job of jobs) {
    if (typeof job.notes !== "string" || job.notes.length === 0) continue;
    notes.push(withoutUndefined({
      id: `note:${job.id}`,
      jobId: job.id,
      text: job.notes,
      createdAt: job.createdAt,
      updatedAt: job.applicationUpdatedAt ?? job.updatedAt,
    }) as BackupNote);
  }
  return notes;
}
function deriveCoverLetterDrafts(jobs: BackupJob[]): BackupDraft[] {
  const drafts: BackupDraft[] = [];
  for (const job of jobs) {
    const letter = job.coverLetterDraft;
    if (!letter) continue;
    drafts.push(withoutUndefined({
      id: `cover-letter:${job.id}`,
      kind: "cover-letter",
      title: letter.title,
      content: letter.fullMarkdown,
      jobId: job.id,
      status: "DRAFT",
      createdAt: job.createdAt,
      updatedAt: job.applicationUpdatedAt ?? job.updatedAt,
    }) as BackupDraft);
  }
  return drafts;
}
function deriveCitations(jobs: BackupJob[], evidenceItems: BackupEvidence[]): BackupCitation[] {
  const citations: BackupCitation[] = [];
  const seen = new Set<string>();
  const evidenceIds = new Set(evidenceItems.map((item) => item.id));
  const bulletOwner = new Map<string, string>();
  for (const evidence of evidenceItems) {
    for (const bullet of evidence.bullets) bulletOwner.set(bullet.id, evidence.id);
  }
  const add = (id: string, citedId: string, targetId: string, createdAt?: string) => {
    if (!citedId.trim() || seen.has(id)) return;
    seen.add(id);
    const evidenceId = evidenceIds.has(citedId) ? citedId : bulletOwner.get(citedId);
    const bulletId = bulletOwner.has(citedId) ? citedId : undefined;
    citations.push(withoutUndefined({
      id,
      evidenceId: evidenceId ?? citedId,
      bulletId,
      source: "cover-letter",
      targetId,
      createdAt,
    }) as BackupCitation);
  };
  for (const job of jobs) {
    for (const citedId of job.coverLetterDraft?.evidenceCitations ?? []) {
      add(`cover-letter-citation:${job.id}:${citedId}`, citedId, job.id, job.createdAt);
    }
    for (const letter of job.coverLetters ?? []) {
      for (const citedId of letter.evidenceCitations ?? []) {
        add(`cover-letter-citation:${letter.id}:${citedId}`, citedId, letter.id, letter.createdAt);
      }
    }
  }
  return citations;
}
function mergeDerivedNotes(existing: BackupNote[], jobs: BackupJob[]): BackupNote[] {
  const output = new Map<string, BackupNote>();
  for (const note of existing) output.set(note.id, note);
  for (const note of deriveNotes(jobs)) output.set(note.id, note);
  return Array.from(output.values());
}
function mergeDerivedDrafts(existing: BackupDraft[], jobs: BackupJob[]): BackupDraft[] {
  const output = new Map<string, BackupDraft>();
  for (const draft of existing) output.set(draft.id, draft);
  for (const draft of deriveCoverLetterDrafts(jobs)) if (!output.has(draft.id)) output.set(draft.id, draft);
  return Array.from(output.values());
}
function mergeDerivedCitations(existing: BackupCitation[], jobs: BackupJob[], evidenceItems: BackupEvidence[]): BackupCitation[] {
  const output = new Map<string, BackupCitation>();
  for (const citation of existing) output.set(citation.id, citation);
  for (const citation of deriveCitations(jobs, evidenceItems)) if (!output.has(citation.id)) output.set(citation.id, citation);
  return Array.from(output.values());
}

export function readWorkspaceBackupData(options: WorkspaceBackupOptions = {}): WorkspaceBackupData {
  const storage = options.storage ?? workspaceStorage;
  const state = readBackupState(storage);
  const rawEvidence = storage.getItem(EVIDENCE_STORAGE_KEY);
  const rawJobs = storage.getItem(JOBS_STORAGE_KEY);
  const storedEvidence = arrayFromStorage(rawEvidence)
    .map((item, index) => normalizeEvidence(item, index))
    .filter((item): item is BackupEvidence => item !== null);
  const storedJobs = arrayFromStorage(rawJobs)
    .map((item, index) => normalizeJob(item, index))
    .filter((item): item is BackupJob => item !== null);

  const source = storage.getItem(RESUME_STORAGE_KEY);
  const normalizedStateResumes = state.resumes
    .map((resume, index) => normalizeResume(resume, index))
    .filter((resume): resume is BackupResume => resume !== null);
  const stateMaster = normalizedStateResumes.find((resume) => resume.isMaster);
  const stateResumes = normalizedStateResumes.filter((resume) => !resume.isMaster);
  const resumes = [...stateResumes];
  if (typeof source === "string" && source.length > 0) {
    resumes.unshift({
      ...stateMaster,
      id: stateMaster?.id ?? MASTER_RESUME_ID,
      title: stateMaster?.title ?? "Master resume",
      typstSource: source,
      isMaster: true,
      isProtected: stateMaster?.isProtected ?? true,
    });
  } else if (stateMaster) {
    resumes.unshift(stateMaster);
  }

  const jobs = dedupeById(storedJobs.length > 0 || rawJobs !== null ? storedJobs : state.jobs);
  const evidence = dedupeById(storedEvidence.length > 0 || rawEvidence !== null ? storedEvidence : state.evidence);
  const jobIds = new Set(jobs.map((job) => job.id));
  const notes = mergeDerivedNotes(
    state.notes.map((note, index) => normalizeNote(note, index))
      .filter((note): note is BackupNote => note !== null)
      .filter((note) => !note.jobId || jobIds.has(note.jobId)),
    jobs
  );
  const drafts = mergeDerivedDrafts(
    state.drafts.map((draft, index) => normalizeDraft(draft, index))
      .filter((draft): draft is BackupDraft => draft !== null),
    jobs
  );
  const citations = mergeDerivedCitations(
    state.citations.map((citation, index) => normalizeCitation(citation, index))
      .filter((citation): citation is BackupCitation => citation !== null),
    jobs,
    evidence
  );
  const events = dedupeById(
    state.events.map((event, index) => normalizeEvent(event, index))
      .filter((event): event is BackupEvent => event !== null)
      .filter((event) => jobIds.has(event.jobId))
  );

  return {
    resumes: dedupeById(resumes),
    evidence,
    jobs,
    notes: dedupeById(notes),
    drafts: dedupeById(drafts),
    citations: dedupeById(citations),
    events,
    writingPreferences: readStoredWritingPreferences(storage),
  };
}

export async function exportWorkspaceBackup(options: WorkspaceBackupOptions = {}): Promise<WorkspaceBackupFile> {
  const data = readWorkspaceBackupData(options);
  const collectionEntries = [
    ["resumes", data.resumes],
    ["evidence", data.evidence],
    ["jobs", data.jobs],
    ["notes", data.notes],
    ["drafts", data.drafts],
    ["citations", data.citations],
    ["events", data.events],
    ["writingPreferences", data.writingPreferences],
  ] as const;
  const checksumEntries = await Promise.all(
    collectionEntries.map(async ([key, value]) => [key, await sha256Hex(stableStringify(value))] as const)
  );
  const checksums = Object.fromEntries(checksumEntries) as WorkspaceBackupFile["checksums"];
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: BACKUP_APP_ID,
    exportedAt: (options.now?.() ?? new Date()).toISOString(),
    containsPersonalInformation: true,
    warning: BACKUP_PERSONAL_DATA_WARNING,
    contentHash: await sha256Hex(stableStringify(data)),
    checksums,
    data,
  };
}

export function isUnsafeArchivePath(filename: string): boolean {
  return (
    filename.length === 0 ||
    filename.includes("\0") ||
    filename.includes("..") ||
    filename.startsWith("/") ||
    filename.startsWith("\\") ||
    filename.includes("\\") ||
    /^[a-zA-Z]:/.test(filename) ||
    filename.includes("//")
  );
}
function emptyCounts(): BackupCollectionCounts {
  return { resumes: 0, evidence: 0, jobs: 0, notes: 0, drafts: 0, citations: 0, events: 0, writingPreferences: 0 };
}
function countsFor(data: WorkspaceBackupData): BackupCollectionCounts {
  return {
    resumes: data.resumes.length,
    evidence: data.evidence.length,
    jobs: data.jobs.length,
    notes: data.notes.length,
    drafts: data.drafts.length,
    citations: data.citations.length,
    events: data.events.length,
    writingPreferences: data.writingPreferences ? 1 : 0,
  };
}
function countIssues(errors: BackupValidationIssue[]): BackupImportPreview["errorCounts"] {
  const counts: BackupImportPreview["errorCounts"] = {};
  for (const error of errors) counts[error.code] = (counts[error.code] ?? 0) + 1;
  return counts;
}
function pathLabel(path: Array<string | number | symbol>): string {
  if (path.length === 0) return "$";
  return path.reduce<string>((label, segment) => {
    if (typeof segment === "number") return `${label}[${segment}]`;
    const text = String(segment);
    return label === "$" ? `$.${text}` : `${label}.${text}`;
  }, "$");
}

function validateAttachments(data: WorkspaceBackupData, maxAttachmentBytes: number): BackupValidationIssue[] {
  const errors: BackupValidationIssue[] = [];
  const collections: Array<[string, Array<{ id: string; attachments?: BackupAttachment[] }>]> = [
    ["resumes", data.resumes],
    ["evidence", data.evidence],
    ["jobs", data.jobs],
    ["notes", data.notes],
    ["drafts", data.drafts],
  ];
  for (const [collection, records] of collections) {
    records.forEach((record, recordIndex) => {
      (record.attachments ?? []).forEach((attachment, attachmentIndex) => {
        const basePath = `data.${collection}[${recordIndex}].attachments[${attachmentIndex}]`;
        if (isUnsafeArchivePath(attachment.filename)) {
          errors.push({
            code: "unsafe-path",
            path: `${basePath}.filename`,
            message: `Attachment '${attachment.id}' has an unsafe archive path or filename.`,
          });
        }
        if (attachment.bytes > maxAttachmentBytes) {
          errors.push({
            code: "oversized-attachment",
            path: `${basePath}.bytes`,
            message: `Attachment '${attachment.id}' is ${attachment.bytes} bytes; the limit is ${maxAttachmentBytes} bytes.`,
          });
        }
        if (attachment.dataBase64 !== undefined) {
          const decodedBytes = base64ByteLength(attachment.dataBase64);
          if (decodedBytes === null) {
            errors.push({
              code: "malformed-object",
              path: `${basePath}.dataBase64`,
              message: `Attachment '${attachment.id}' is not valid base64.`,
            });
          } else {
            if (decodedBytes > maxAttachmentBytes) {
              errors.push({
                code: "oversized-attachment",
                path: `${basePath}.dataBase64`,
                message: `Attachment '${attachment.id}' decodes to ${decodedBytes} bytes; the limit is ${maxAttachmentBytes} bytes.`,
              });
            }
            if (decodedBytes !== attachment.bytes) {
              errors.push({
                code: "malformed-object",
                path: `${basePath}.bytes`,
                message: `Attachment '${attachment.id}' declares ${attachment.bytes} bytes but decodes to ${decodedBytes} bytes.`,
              });
            }
          }
        }
      });
    });
  }
  return errors;
}

function validateRelationships(data: WorkspaceBackupData): BackupValidationIssue[] {
  const errors: BackupValidationIssue[] = [];
  const evidenceIds = new Set(data.evidence.map((item) => item.id));
  const bulletOwner = new Map<string, string>();
  const jobIds = new Set(data.jobs.map((job) => job.id));
  const resumeIds = new Set(data.resumes.map((resume) => resume.id));
  for (const evidence of data.evidence) for (const bullet of evidence.bullets) bulletOwner.set(bullet.id, evidence.id);

  const collections: Array<[string, Array<{ id: string }>]> = [
    ["resumes", data.resumes], ["evidence", data.evidence], ["jobs", data.jobs],
    ["notes", data.notes], ["drafts", data.drafts], ["citations", data.citations], ["events", data.events],
  ];
  for (const [collection, records] of collections) {
    const seen = new Set<string>();
    records.forEach((record, index) => {
      if (seen.has(record.id)) {
        errors.push({
          code: "duplicate-id",
          path: `data.${collection}[${index}].id`,
          message: `Duplicate ${collection} id '${record.id}'.`,
        });
      }
      seen.add(record.id);
    });
  }
  data.evidence.forEach((evidence, evidenceIndex) => {
    const bulletIds = new Set<string>();
    evidence.bullets.forEach((bullet, bulletIndex) => {
      if (bulletIds.has(bullet.id)) {
        errors.push({
          code: "duplicate-id",
          path: `data.evidence[${evidenceIndex}].bullets[${bulletIndex}].id`,
          message: `Duplicate bullet id '${bullet.id}' inside evidence '${evidence.id}'.`,
        });
      }
      bulletIds.add(bullet.id);
    });
  });

  const variantOwner = new Map<string, string>();
  data.jobs.forEach((job, jobIndex) => {
    const jobVariantIds = new Set<string>();
    (job.variants ?? []).forEach((variant, variantIndex) => {
      if (jobVariantIds.has(variant.id)) {
        errors.push({
          code: "duplicate-id",
          path: `data.jobs[${jobIndex}].variants[${variantIndex}].id`,
          message: `Duplicate variant id '${variant.id}' inside job '${job.id}'.`,
        });
      }
      jobVariantIds.add(variant.id);
      if (variantOwner.has(variant.id)) {
        errors.push({
          code: "duplicate-id",
          path: `data.jobs[${jobIndex}].variants[${variantIndex}].id`,
          message: `Variant id '${variant.id}' is used by more than one job.`,
        });
      } else {
        variantOwner.set(variant.id, job.id);
      }
      if (variant.jobId && variant.jobId !== job.id) {
        errors.push({
          code: "broken-relationship",
          path: `data.jobs[${jobIndex}].variants[${variantIndex}].jobId`,
          message: `Variant '${variant.id}' is nested in job '${job.id}' but references job '${variant.jobId}'.`,
        });
      }
    });
    (job.coverLetters ?? []).forEach((letter, letterIndex) => {
      if (letter.jobId && letter.jobId !== job.id) {
        errors.push({
          code: "broken-relationship",
          path: `data.jobs[${jobIndex}].coverLetters[${letterIndex}].jobId`,
          message: `Cover letter '${letter.id}' is nested in job '${job.id}' but references job '${letter.jobId}'.`,
        });
      }
      if (letter.variantId && !jobVariantIds.has(letter.variantId)) {
        errors.push({
          code: "broken-relationship",
          path: `data.jobs[${jobIndex}].coverLetters[${letterIndex}].variantId`,
          message: `Cover letter '${letter.id}' references missing variant '${letter.variantId}'.`,
        });
      }
    });
    if (job.appliedVariantId && !jobVariantIds.has(job.appliedVariantId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.jobs[${jobIndex}].appliedVariantId`,
        message: `Job '${job.id}' references missing applied variant '${job.appliedVariantId}'.`,
      });
    }
    const validateNestedCitation = (citedId: string, path: string) => {
      if (!evidenceIds.has(citedId) && !bulletOwner.has(citedId)) {
        errors.push({
          code: "missing-citation-target",
          path,
          message: `Cover letter citation references missing evidence or bullet '${citedId}'.`,
        });
      }
    };
    (job.coverLetterDraft?.evidenceCitations ?? []).forEach((citedId, citationIndex) => {
      validateNestedCitation(citedId, `data.jobs[${jobIndex}].coverLetterDraft.evidenceCitations[${citationIndex}]`);
    });
    (job.coverLetters ?? []).forEach((letter, letterIndex) => {
      (letter.evidenceCitations ?? []).forEach((citedId, citationIndex) => {
        validateNestedCitation(citedId, `data.jobs[${jobIndex}].coverLetters[${letterIndex}].evidenceCitations[${citationIndex}]`);
      });
    });
  });

  data.citations.forEach((citation, index) => {
    const path = `data.citations[${index}]`;
    const evidenceMissing = citation.evidenceId && !evidenceIds.has(citation.evidenceId);
    const bulletMissing = citation.bulletId && !bulletOwner.has(citation.bulletId);
    if (evidenceMissing || bulletMissing) {
      const missing = [
        evidenceMissing ? `evidence '${citation.evidenceId}'` : null,
        bulletMissing ? `bullet '${citation.bulletId}'` : null,
      ].filter(Boolean).join(" and ");
      errors.push({
        code: "missing-citation-target",
        path,
        message: `Citation '${citation.id}' references missing ${missing}.`,
      });
    }
    if (
      citation.evidenceId && citation.bulletId && bulletOwner.has(citation.bulletId) &&
      bulletOwner.get(citation.bulletId) !== citation.evidenceId
    ) {
      errors.push({
        code: "citation-target-mismatch",
        path,
        message: `Citation '${citation.id}' links bullet '${citation.bulletId}' under evidence '${bulletOwner.get(citation.bulletId)}' but claims evidence '${citation.evidenceId}'.`,
      });
    }
  });

  data.notes.forEach((note, index) => {
    if (note.jobId && !jobIds.has(note.jobId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.notes[${index}].jobId`,
        message: `Note '${note.id}' references missing job '${note.jobId}'.`,
      });
    }
  });
  data.events.forEach((event, index) => {
    if (!jobIds.has(event.jobId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.events[${index}].jobId`,
        message: `Event '${event.id}' references missing job '${event.jobId}'.`,
      });
    }
  });
  data.drafts.forEach((draft, index) => {
    if (draft.jobId && !jobIds.has(draft.jobId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.drafts[${index}].jobId`,
        message: `Draft '${draft.id}' references missing job '${draft.jobId}'.`,
      });
    }
    if (draft.resumeId && !resumeIds.has(draft.resumeId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.drafts[${index}].resumeId`,
        message: `Draft '${draft.id}' references missing resume '${draft.resumeId}'.`,
      });
    }
    if (draft.variantId && !variantOwner.has(draft.variantId)) {
      errors.push({
        code: "broken-relationship",
        path: `data.drafts[${index}].variantId`,
        message: `Draft '${draft.id}' references missing variant '${draft.variantId}'.`,
      });
    }
  });
  return errors;
}

function fingerprint(value: unknown): string {
  return stableStringify(value);
}
function mergeCollections<T extends { id: string }>(
  existingItems: T[],
  incomingItems: T[],
  options: { skipIds?: Set<string>; extraIncoming?: T[] } = {}
): { items: T[]; duplicateRecords: number; conflictingRecords: number } {
  const merged = new Map<string, T>();
  const order: string[] = [];
  for (const item of existingItems) {
    if (!merged.has(item.id)) order.push(item.id);
    merged.set(item.id, item);
  }
  let duplicateRecords = 0;
  let conflictingRecords = 0;
  for (const item of [...incomingItems, ...(options.extraIncoming ?? [])]) {
    if (options.skipIds?.has(item.id)) continue;
    const existing = merged.get(item.id);
    if (existing) {
      if (fingerprint(existing) === fingerprint(item)) duplicateRecords += 1;
      else conflictingRecords += 1;
    } else {
      order.push(item.id);
    }
    merged.set(item.id, item);
  }
  return {
    items: order.map((id) => merged.get(id)).filter((item): item is T => item !== undefined),
    duplicateRecords,
    conflictingRecords,
  };
}
function findMaster(resumes: BackupResume[]): BackupResume | undefined {
  return resumes.find((resume) => resume.isMaster);
}
function validateAtMostOneMaster(data: WorkspaceBackupData): BackupValidationIssue[] {
  const masterIndexes = data.resumes.flatMap((resume, index) => resume.isMaster ? [index] : []);
  if (masterIndexes.length <= 1) return [];
  return [{
    code: "malformed-object",
    path: "data.resumes",
    message: `Backup contains ${masterIndexes.length} master resumes; exactly zero or one is allowed.`,
  }];
}

interface MasterComparison {
  existingMaster?: BackupResume;
  incomingMaster?: BackupResume;
  existingHash?: string;
  incomingHash?: string;
  differs: boolean;
}
async function compareMasterResumes(
  existingData: WorkspaceBackupData,
  incomingData: WorkspaceBackupData
): Promise<MasterComparison> {
  const existingMaster = findMaster(existingData.resumes);
  const incomingMaster = findMaster(incomingData.resumes);
  if (!existingMaster || !incomingMaster) {
    return { existingMaster, incomingMaster, differs: false };
  }
  const [existingHash, incomingHash] = await Promise.all([
    sha256Hex(existingMaster.typstSource),
    sha256Hex(incomingMaster.typstSource),
  ]);
  return {
    existingMaster,
    incomingMaster,
    existingHash,
    incomingHash,
    differs: existingHash !== incomingHash,
  };
}

function malformedPreview(errors: BackupValidationIssue[]): BackupImportPreview {
  return {
    ok: false,
    errorCount: errors.length,
    errors,
    errorCounts: countIssues(errors),
    counts: emptyCounts(),
    conflicts: { masterResume: null, duplicateRecords: 0, conflictingRecords: 0 },
  };
}

export async function previewBackupImport(
  input: unknown,
  options: WorkspaceBackupOptions = {}
): Promise<BackupImportPreview> {
  const maxBackupFileBytes = options.maxBackupFileBytes ?? MAX_BACKUP_FILE_BYTES;
  const maxAttachmentBytes = options.maxAttachmentBytes ?? MAX_ATTACHMENT_BYTES;
  let candidate: unknown = input;
  if (typeof input === "string") {
    if (byteLength(input) > maxBackupFileBytes) {
      return malformedPreview([{
        code: "oversized-backup",
        path: "$",
        message: `Backup file is ${byteLength(input)} bytes; the limit is ${maxBackupFileBytes} bytes.`,
      }]);
    }
    try {
      candidate = JSON.parse(input);
    } catch {
      return malformedPreview([{
        code: "malformed-object",
        path: "$",
        message: "Backup is not valid JSON.",
      }]);
    }
  } else {
    const serialized = stableStringify(candidate);
    if (byteLength(serialized) > maxBackupFileBytes) {
      return malformedPreview([{
        code: "oversized-backup",
        path: "$",
        message: `Backup file is ${byteLength(serialized)} bytes; the limit is ${maxBackupFileBytes} bytes.`,
      }]);
    }
  }

  if (!isRecord(candidate)) {
    return malformedPreview([{
      code: "malformed-object",
      path: "$",
      message: "Backup must be a JSON object.",
    }]);
  }
  if (typeof candidate.schemaVersion === "number" && candidate.schemaVersion > BACKUP_SCHEMA_VERSION) {
    return malformedPreview([{
      code: "unsupported-schema-version",
      path: "$.schemaVersion",
      message: `Backup schemaVersion ${candidate.schemaVersion} is newer than supported version ${BACKUP_SCHEMA_VERSION}.`,
    }]);
  }

  const parsed = WorkspaceBackupFileSchema.safeParse(candidate);
  if (!parsed.success) {
    return malformedPreview(parsed.error.issues.slice(0, 100).map((issue) => ({
      code: "malformed-object",
      path: pathLabel(issue.path),
      message: issue.message,
    })));
  }
  const backup = parsed.data;
  const errors: BackupValidationIssue[] = [];
  const actualContentHash = await sha256Hex(stableStringify(backup.data));
  if (actualContentHash !== backup.contentHash) {
    errors.push({
      code: "malformed-object",
      path: "$.contentHash",
      message: "Backup content hash does not match the backup data.",
    });
  }
  const checksumPairs = [
    ["resumes", backup.data.resumes],
    ["evidence", backup.data.evidence],
    ["jobs", backup.data.jobs],
    ["notes", backup.data.notes],
    ["drafts", backup.data.drafts],
    ["citations", backup.data.citations],
    ["events", backup.data.events],
    ["writingPreferences", backup.data.writingPreferences],
  ] as const;
  for (const [collection, value] of checksumPairs) {
    const actual = await sha256Hex(stableStringify(value));
    if (actual !== backup.checksums[collection]) {
      errors.push({
        code: "malformed-object",
        path: `$.checksums.${collection}`,
        message: `Checksum for ${collection} does not match the backup data.`,
      });
    }
  }
  errors.push(...validateAtMostOneMaster(backup.data));
  errors.push(...validateAttachments(backup.data, maxAttachmentBytes));
  errors.push(...validateRelationships(backup.data));

  const existingData = readWorkspaceBackupData(options);
  let duplicateRecords = 0;
  let conflictingRecords = 0;
  const pairs: Array<[Array<{ id: string }>, Array<{ id: string }>]> = [
    [existingData.resumes, backup.data.resumes],
    [existingData.evidence, backup.data.evidence],
    [existingData.jobs, backup.data.jobs],
    [existingData.notes, backup.data.notes],
    [existingData.drafts, backup.data.drafts],
    [existingData.citations, backup.data.citations],
    [existingData.events, backup.data.events],
  ];
  for (const [existingItems, incomingItems] of pairs) {
    const result = mergeCollections(existingItems, incomingItems);
    duplicateRecords += result.duplicateRecords;
    conflictingRecords += result.conflictingRecords;
  }
  const masterComparison = await compareMasterResumes(existingData, backup.data);
  const masterConflict = masterComparison.differs
    ? {
        existingResumeId: masterComparison.existingMaster!.id,
        incomingResumeId: masterComparison.incomingMaster!.id,
        existingHash: masterComparison.existingHash!,
        incomingHash: masterComparison.incomingHash!,
        defaultAction: "separate-draft" as const,
      }
    : null;

  return {
    ok: errors.length === 0,
    errorCount: errors.length,
    errors,
    errorCounts: countIssues(errors),
    counts: countsFor(backup.data),
    conflicts: { masterResume: masterConflict, duplicateRecords, conflictingRecords },
    backup,
  };
}

function restoredMasterResume(master: BackupResume, hash: string): BackupResume {
  return withoutUndefined({
    id: `restored-master-${hash.slice(0, 16)}`,
    title: `${master.title} (restored backup)`,
    typstSource: master.typstSource,
    isMaster: false,
    isProtected: false,
    factSnapshot: master.factSnapshot,
    createdAt: master.createdAt,
    updatedAt: master.updatedAt,
    attachments: master.attachments,
  }) as BackupResume;
}

interface MasterImportPlan {
  incomingMaster?: BackupResume;
  includeIncomingMaster: boolean;
  removeExistingMaster: boolean;
  restoredResume?: BackupResume;
  blockedReason?: string;
  action: BackupApplyResult["masterAction"];
}
async function planMasterImport(
  existingData: WorkspaceBackupData,
  incomingData: WorkspaceBackupData,
  conflictPolicy: "separate-draft" | "replace-master",
  confirmReplaceMaster: boolean
): Promise<MasterImportPlan> {
  const comparison = await compareMasterResumes(existingData, incomingData);
  const incomingMaster = comparison.incomingMaster;
  if (!incomingMaster) {
    return {
      includeIncomingMaster: false,
      removeExistingMaster: false,
      action: "none",
    };
  }
  if (!comparison.existingMaster) {
    return {
      incomingMaster,
      includeIncomingMaster: true,
      removeExistingMaster: false,
      action: "created",
    };
  }
  if (!comparison.differs) {
    return {
      incomingMaster,
      includeIncomingMaster: true,
      removeExistingMaster: false,
      action: "identical",
    };
  }
  if (conflictPolicy === "replace-master") {
    if (!confirmReplaceMaster) {
      return {
        incomingMaster,
        includeIncomingMaster: false,
        removeExistingMaster: false,
        blockedReason: "Replacing the protected master resume requires explicit confirmation.",
        action: "blocked",
      };
    }
    return {
      incomingMaster,
      includeIncomingMaster: true,
      removeExistingMaster: true,
      action: "replaced",
    };
  }
  return {
    incomingMaster,
    includeIncomingMaster: false,
    removeExistingMaster: false,
    restoredResume: restoredMasterResume(incomingMaster, comparison.incomingHash ?? deterministicId("master", incomingMaster)),
    action: "separate-draft",
  };
}

function mergeWorkspaceData(
  existingData: WorkspaceBackupData,
  backupData: WorkspaceBackupData,
  masterPlan: MasterImportPlan
): { merged: WorkspaceBackupData; duplicateRecords: number; conflictingRecords: number; createdDraftIds: string[] } {
  const existingResumes = masterPlan.removeExistingMaster
    ? existingData.resumes.filter((resume) => !resume.isMaster)
    : existingData.resumes;
  const incomingResumes = backupData.resumes.filter((resume) => !resume.isMaster);
  if (masterPlan.includeIncomingMaster && masterPlan.incomingMaster) {
    incomingResumes.unshift(masterPlan.incomingMaster);
  }
  if (masterPlan.restoredResume) incomingResumes.push(masterPlan.restoredResume);
  const resumes = mergeCollections(existingResumes, incomingResumes);
  const evidence = mergeCollections(existingData.evidence, backupData.evidence);
  const jobs = mergeCollections(existingData.jobs, backupData.jobs);
  const notes = mergeCollections(existingData.notes, backupData.notes);
  const drafts = mergeCollections(existingData.drafts, backupData.drafts);
  const citations = mergeCollections(existingData.citations, backupData.citations);
  const events = mergeCollections(existingData.events, backupData.events);
  const results = [resumes, evidence, jobs, notes, drafts, citations, events];
  return {
    merged: {
      resumes: resumes.items,
      evidence: evidence.items,
      jobs: jobs.items,
      notes: notes.items,
      drafts: drafts.items,
      citations: citations.items,
      events: events.items,
      writingPreferences: backupData.writingPreferences ?? existingData.writingPreferences,
    },
    duplicateRecords: results.reduce((total, result) => total + result.duplicateRecords, 0),
    conflictingRecords: results.reduce((total, result) => total + result.conflictingRecords, 0),
    createdDraftIds: masterPlan.restoredResume ? [masterPlan.restoredResume.id] : [],
  };
}

function writingPreferencesStorageValue(value: BackupWritingPreferences): string {
  return JSON.stringify(withoutUndefined({
    defaults: value.defaults,
    overrides: value.overrides,
  }));
}
function storageWritesForData(data: WorkspaceBackupData): Array<{ key: string; value: string | null }> {
  const master = findMaster(data.resumes);
  return [
    { key: RESUME_STORAGE_KEY, value: master?.typstSource ?? null },
    { key: HAS_GUEST_DRAFT_STORAGE_KEY, value: master ? "true" : null },
    { key: EVIDENCE_STORAGE_KEY, value: JSON.stringify(data.evidence) },
    { key: JOBS_STORAGE_KEY, value: JSON.stringify(data.jobs) },
    {
      key: WRITING_PREFERENCES_STORAGE_KEY,
      value: data.writingPreferences ? writingPreferencesStorageValue(data.writingPreferences) : null,
    },
    { key: BACKUP_STATE_STORAGE_KEY, value: JSON.stringify(data) },
  ];
}

function quotaFailureError(key: string): Error {
  const error = new Error(`Simulated storage quota failure while writing '${key}'.`);
  error.name = "QuotaExceededError";
  return error;
}
function writeKey(storage: BackupStorageLike, key: string, value: string | null): void {
  if (value === null) storage.removeItem(key);
  else storage.setItem(key, value);
}
function writeAtomically(
  storage: BackupStorageLike,
  writes: Array<{ key: string; value: string | null }>,
  simulateQuotaFailureOnKey?: string
): { ok: true } | { ok: false; error: string; rolledBack: boolean; rollbackErrors: string[] } {
  const originals = new Map<string, string | null>();
  for (const write of writes) {
    if (!originals.has(write.key)) originals.set(write.key, storage.getItem(write.key));
  }
  const completedWrites: Array<{ key: string; value: string | null }> = [];
  let failedWrite: { key: string; value: string | null } | null = null;
  try {
    for (const write of writes) {
      failedWrite = write;
      if (simulateQuotaFailureOnKey === write.key) throw quotaFailureError(write.key);
      writeKey(storage, write.key, write.value);
      completedWrites.push(write);
    }
    return { ok: true };
  } catch (error) {
    const rollbackErrors: string[] = [];
    const writesToRollback = [...completedWrites];
    if (failedWrite && !completedWrites.includes(failedWrite)) {
      const originalValue = originals.get(failedWrite.key) ?? null;
      let currentValue: string | null | undefined;
      try {
        currentValue = storage.getItem(failedWrite.key);
      } catch {
        currentValue = undefined;
      }
      if (currentValue === undefined || currentValue !== originalValue) writesToRollback.push(failedWrite);
    }
    for (const write of writesToRollback.reverse()) {
      try {
        writeKey(storage, write.key, originals.get(write.key) ?? null);
      } catch (rollbackError) {
        rollbackErrors.push(
          rollbackError instanceof Error ? rollbackError.message : `Failed to restore '${write.key}'.`
        );
      }
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Storage write failed.",
      rolledBack: rollbackErrors.length === 0,
      rollbackErrors,
    };
  }
}

export async function applyBackupImport(
  input: unknown,
  options: ApplyBackupImportOptions = {}
): Promise<BackupApplyResult> {
  const validation = await previewBackupImport(input, options);
  if (!validation.ok || !validation.backup) {
    return {
      ok: false,
      error: `Backup validation failed with ${validation.errorCount} error${validation.errorCount === 1 ? "" : "s"}.`,
      validation,
    };
  }
  const storage = options.storage ?? workspaceStorage;
  const existingData = readWorkspaceBackupData(options);
  const conflictPolicy = options.conflictPolicy ?? "separate-draft";
  const masterPlan = await planMasterImport(
    existingData,
    validation.backup.data,
    conflictPolicy,
    options.confirmReplaceMaster === true
  );
  if (masterPlan.blockedReason) {
    return {
      ok: false,
      error: masterPlan.blockedReason,
      validation,
      masterAction: masterPlan.action,
    };
  }

  const merge = mergeWorkspaceData(existingData, validation.backup.data, masterPlan);
  const writes = storageWritesForData(merge.merged);
  const writeResult = writeAtomically(storage, writes, options.simulateQuotaFailureOnKey);
  if (!writeResult.ok) {
    return {
      ok: false,
      error: writeResult.error,
      validation,
      appliedCounts: countsFor(validation.backup.data),
      duplicateRecords: merge.duplicateRecords,
      conflictingRecords: merge.conflictingRecords,
      createdDraftIds: merge.createdDraftIds,
      masterAction: masterPlan.action,
      rolledBack: writeResult.rolledBack,
      rollbackErrors: writeResult.rollbackErrors,
    };
  }
  return {
    ok: true,
    validation,
    appliedCounts: countsFor(validation.backup.data),
    duplicateRecords: merge.duplicateRecords,
    conflictingRecords: merge.conflictingRecords,
    createdDraftIds: merge.createdDraftIds,
    masterAction: masterPlan.action,
    rolledBack: false,
  };
}
