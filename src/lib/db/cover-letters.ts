import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sharedOrSelfJobWhere } from "@/lib/db/jobs";

function coverLetterOwnerWhere(userId?: string): Prisma.CoverLetterWhereInput | undefined {
  if (!userId) return undefined;
  return {
    OR: [{ userId }, { variant: { masterResume: { userId } } }],
  };
}

export interface CreateCoverLetterInput {
  jobId: string;
  variantId?: string;
  title: string;
  salutation?: string;
  openingParagraph: string;
  bodyParagraphs: string[]; // array of strings
  closingParagraph: string;
  fullMarkdown: string;
  proseMarkdown?: string;
  typstSource?: string | null;
  tone?: string | null;
  targetWordCount?: number | null;
  evidenceCitations?: string[]; // array of evidenceIds
  status?: "DRAFT" | "FINAL";
  userId?: string;
}

export interface UpdateCoverLetterInput {
  title?: string;
  salutation?: string;
  openingParagraph?: string;
  bodyParagraphs?: string[];
  closingParagraph?: string;
  fullMarkdown?: string;
  proseMarkdown?: string;
  typstSource?: string;
  tone?: string;
  targetWordCount?: number;
  evidenceCitations?: string[];
  status?: "DRAFT" | "FINAL";
}

/**
 * Creates a new CoverLetter record in Postgres.
 */
export async function createCoverLetter(input: CreateCoverLetterInput) {
  // Verify job exists and is visible to the caller
  const job = await prisma.job.findFirst({
    where: {
      id: input.jobId,
      ...sharedOrSelfJobWhere(input.userId),
    },
  });

  if (!job) {
    throw new Error(`Job record not found: ${input.jobId}`);
  }

  // Verify variant exists (and belongs to the caller when userId is provided)
  if (input.variantId) {
    const variant = await prisma.resumeVariant.findFirst({
      where: {
        id: input.variantId,
        ...(input.userId ? { masterResume: { userId: input.userId } } : {}),
      },
    });
    if (!variant) {
      throw new Error(`ResumeVariant record not found: ${input.variantId}`);
    }
  }

  return await prisma.coverLetter.create({
    data: {
      userId: input.userId || null,
      jobId: input.jobId,
      variantId: input.variantId || null,
      title: input.title,
      salutation: input.salutation || "Dear Hiring Team,",
      openingParagraph: input.openingParagraph,
      bodyParagraphs: JSON.stringify(input.bodyParagraphs || []),
      closingParagraph: input.closingParagraph,
      fullMarkdown: input.proseMarkdown ?? input.fullMarkdown,
      typstSource: input.typstSource ?? null,
      tone: input.tone ?? null,
      targetWordCount: input.targetWordCount ?? null,
      evidenceCitations: JSON.stringify(input.evidenceCitations || []),
      status: input.status || "DRAFT",
    },
    include: {
      job: {
        select: {
          id: true,
          company: true,
          roleTitle: true,
        },
      },
      variant: {
        select: {
          id: true,
          variantTitle: true,
        },
      },
    },
  });
}

export interface CoverLetterListOptions {
  summary?: boolean;
  limit?: number;
  offset?: number;
}

const COVER_LETTER_SUMMARY_SELECT = {
  id: true,
  userId: true,
  jobId: true,
  variantId: true,
  title: true,
  salutation: true,
  tone: true,
  targetWordCount: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  job: {
    select: {
      id: true,
      company: true,
      roleTitle: true,
    },
  },
  variant: {
    select: {
      id: true,
      variantTitle: true,
    },
  },
} as const;

/**
 * Fetches summary cover letters for a specific job ID (omits large text blobs).
 */
export async function getCoverLettersSummaryByJobId(
  jobId: string,
  userId?: string,
  options?: Omit<CoverLetterListOptions, "summary">
) {
  const rows = await prisma.coverLetter.findMany({
    where: { jobId, ...coverLetterOwnerWhere(userId) },
    orderBy: { createdAt: "desc" },
    ...(options?.offset !== undefined ? { skip: options.offset } : {}),
    ...(options?.limit !== undefined ? { take: options.limit } : {}),
    select: COVER_LETTER_SUMMARY_SELECT,
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    jobId: r.jobId,
    variantId: r.variantId,
    title: r.title,
    salutation: r.salutation,
    tone: r.tone,
    targetWordCount: r.targetWordCount,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    job: r.job,
    variant: r.variant,
  }));
}

/**
 * Fetches all cover letters for a specific job ID.
 */
export async function getCoverLettersByJobId(
  jobId: string,
  userId?: string,
  options?: Omit<CoverLetterListOptions, "summary">
) {
  const letters = await prisma.coverLetter.findMany({
    where: { jobId, ...coverLetterOwnerWhere(userId) },
    orderBy: { createdAt: "desc" },
    ...(options?.offset !== undefined ? { skip: options.offset } : {}),
    ...(options?.limit !== undefined ? { take: options.limit } : {}),
    include: {
      job: {
        select: {
          id: true,
          company: true,
          roleTitle: true,
        },
      },
      variant: {
        select: {
          id: true,
          variantTitle: true,
        },
      },
    },
  });

  return letters.map(parseCoverLetterJSON);
}

/**
 * Fetches summary cover letters (omits large text blobs).
 */
export async function getCoverLettersSummary(
  userId?: string,
  options?: Omit<CoverLetterListOptions, "summary">
) {
  const rows = await prisma.coverLetter.findMany({
    where: coverLetterOwnerWhere(userId),
    orderBy: { createdAt: "desc" },
    ...(options?.offset !== undefined ? { skip: options.offset } : {}),
    ...(options?.limit !== undefined ? { take: options.limit } : {}),
    select: COVER_LETTER_SUMMARY_SELECT,
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    jobId: r.jobId,
    variantId: r.variantId,
    title: r.title,
    salutation: r.salutation,
    tone: r.tone,
    targetWordCount: r.targetWordCount,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    job: r.job,
    variant: r.variant,
  }));
}

/**
 * Fetches all cover letters in the database.
 */
export async function getCoverLetters(
  userId?: string,
  options?: Omit<CoverLetterListOptions, "summary">
) {
  const letters = await prisma.coverLetter.findMany({
    where: coverLetterOwnerWhere(userId),
    orderBy: { createdAt: "desc" },
    ...(options?.offset !== undefined ? { skip: options.offset } : {}),
    ...(options?.limit !== undefined ? { take: options.limit } : {}),
    include: {
      job: {
        select: {
          id: true,
          company: true,
          roleTitle: true,
        },
      },
      variant: {
        select: {
          id: true,
          variantTitle: true,
        },
      },
    },
  });

  return letters.map(parseCoverLetterJSON);
}

/**
 * Fetches a single CoverLetter by ID.
 */
export async function getCoverLetterById(id: string, userId?: string) {
  const letter = await prisma.coverLetter.findFirst({
    where: { id, ...coverLetterOwnerWhere(userId) },
    include: {
      job: {
        select: {
          id: true,
          company: true,
          roleTitle: true,
        },
      },
      variant: {
        select: {
          id: true,
          variantTitle: true,
        },
      },
    },
  });

  if (!letter) return null;
  return parseCoverLetterJSON(letter);
}

/**
 * Updates an existing CoverLetter record.
 */
export async function updateCoverLetter(id: string, input: UpdateCoverLetterInput, userId?: string) {
  const existing = await prisma.coverLetter.findFirst({
    where: { id, ...coverLetterOwnerWhere(userId) },
  });
  if (!existing) {
    throw new Error(`CoverLetter not found: ${id}`);
  }

  const nextFullMarkdown =
    input.proseMarkdown !== undefined ? input.proseMarkdown : input.fullMarkdown;

  const updated = await prisma.coverLetter.update({
    where: { id },
    data: {
      title: input.title,
      salutation: input.salutation,
      openingParagraph: input.openingParagraph,
      bodyParagraphs:
        input.bodyParagraphs !== undefined ? JSON.stringify(input.bodyParagraphs) : undefined,
      closingParagraph: input.closingParagraph,
      fullMarkdown: nextFullMarkdown,
      typstSource: input.typstSource,
      tone: input.tone,
      targetWordCount: input.targetWordCount,
      evidenceCitations:
        input.evidenceCitations !== undefined
          ? JSON.stringify(input.evidenceCitations)
          : undefined,
      status: input.status,
    },
    include: {
      job: {
        select: {
          id: true,
          company: true,
          roleTitle: true,
        },
      },
      variant: {
        select: {
          id: true,
          variantTitle: true,
        },
      },
    },
  });

  return parseCoverLetterJSON(updated);
}

/**
 * Deletes a CoverLetter record by ID.
 */
export async function deleteCoverLetter(id: string, userId?: string) {
  const existing = await prisma.coverLetter.findFirst({
    where: { id, ...coverLetterOwnerWhere(userId) },
  });
  if (!existing) {
    throw new Error(`CoverLetter not found: ${id}`);
  }
  return await prisma.coverLetter.delete({
    where: { id },
  });
}

/**
 * Helper: Parses JSON array strings for bodyParagraphs and evidenceCitations.
 */
function parseCoverLetterJSON<T extends object>(record: T) {
  const raw = record as Record<string, unknown>;
  let bodyParagraphs: string[] = [];
  let evidenceCitations: string[] = [];

  try {
    bodyParagraphs = typeof raw.bodyParagraphs === "string" ? JSON.parse(raw.bodyParagraphs) : (raw.bodyParagraphs as string[]) || [];
  } catch {
    bodyParagraphs = [];
  }

  try {
    evidenceCitations = typeof raw.evidenceCitations === "string" ? JSON.parse(raw.evidenceCitations) : (raw.evidenceCitations as string[]) || [];
  } catch {
    evidenceCitations = [];
  }

  const fullMarkdown = typeof raw.fullMarkdown === "string" ? raw.fullMarkdown : "";

  return {
    ...record,
    fullMarkdown,
    proseMarkdown: fullMarkdown,
    typstSource: typeof raw.typstSource === "string" ? raw.typstSource : null,
    tone: typeof raw.tone === "string" ? raw.tone : null,
    targetWordCount: typeof raw.targetWordCount === "number" ? raw.targetWordCount : null,
    bodyParagraphs,
    evidenceCitations,
  };
}
