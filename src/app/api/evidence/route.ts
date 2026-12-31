import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import {
  createEvidenceItem,
  createEvidenceItemsBatch,
  EvidenceImportConflictError,
  getEvidenceItemById,
  getEvidenceItems,
  getEvidenceStatusCounts,
} from "@/lib/db/evidence";
import { sanitizeError } from "@/lib/ai/redact";
import { getRequestUserId, requireUserId } from "@/lib/security/auth-request";

const MAX_BATCH_CREATE_ITEMS = 100;

const BulletSchema = z.object({
  text: z.string().min(1, "Bullet text is required"),
  technologies: z.array(z.string()).optional(),
  roleAffinity: z.array(z.string()).optional(),
  verified: z.boolean().optional(),
  orderIndex: z.number().int().optional(),
});

const CreateEvidenceSchema = z.object({
  importId: z.string().regex(/^pdf-import-[a-f0-9]{32}-[0-9]{1,8}$/).optional(),
  type: z.enum(["experience", "project", "skill", "education", "award", "metric"]),
  title: z.string().min(1, "Title is required"),
  organization: z.string().optional(),
  dates: z.string().optional(),
  verifiedSummary: z.string().min(1, "Verified summary is required"),
  tags: z.array(z.string()).optional(),
  status: z.enum(["verified", "draft", "archived"]).optional(),
  bullets: z.array(BulletSchema).optional(),
});

const BatchCreateEvidenceSchema = z
  .array(CreateEvidenceSchema)
  .min(1, "At least one evidence item is required")
  .max(MAX_BATCH_CREATE_ITEMS, `Cannot create more than ${MAX_BATCH_CREATE_ITEMS} items at once`)
  .superRefine((items, context) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (!item.importId) return;
      if (seen.has(item.importId)) {
        context.addIssue({
          code: "custom",
          path: [index, "importId"],
          message: "Duplicate importId values are not allowed in a batch",
        });
      }
      seen.add(item.importId);
    });
  });

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
  Vary: "Cookie",
};

function parseOptionalInt(raw: string | null, min: number, max: number): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export async function GET(request: Request) {
  try {
    const userId = await getRequestUserId(request);
    if (!userId) {
      return NextResponse.json({ success: true, data: [], guest: true });
    }
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || undefined;
    const summary = searchParams.get("fields") === "summary";
    const limit = parseOptionalInt(searchParams.get("limit"), 1, 200);
    const offset = parseOptionalInt(searchParams.get("offset"), 0, 100_000);

    const [items, counts] = await Promise.all([
      getEvidenceItems(status, userId, { summary, limit, offset }),
      getEvidenceStatusCounts(userId).catch(() => undefined),
    ]);
    return NextResponse.json(
      { success: true, data: items, ...(counts ? { counts } : {}) },
      { headers: PRIVATE_CACHE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to fetch evidence items", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId(request);
    if (userId instanceof NextResponse) return userId;

    const body = await request.json();
    const isBatch =
      Array.isArray(body) ||
      (body !== null && typeof body === "object" && "items" in body);

    if (isBatch) {
      const rawItems = Array.isArray(body) ? body : (body as { items?: unknown }).items;
      const batchValidation = BatchCreateEvidenceSchema.safeParse(rawItems);
      if (!batchValidation.success) {
        // Return only positions from the submitted array, never values or database IDs.
        const issueIndices = batchValidation.error.issues.map((issue) => issue.path[0]);
        const invalidItemIndices = issueIndices.every((index) => typeof index === "number")
          ? [...new Set(issueIndices)]
          : undefined;
        return NextResponse.json(
          {
            success: false,
            error: "Invalid request payload",
            details: batchValidation.error.flatten(),
            ...(invalidItemIndices ? { invalidItemIndices } : {}),
          },
          { status: 400 }
        );
      }

      const inputs = batchValidation.data.map(({ importId, ...payload }) => ({
        ...payload,
        ...(importId ? { id: importId } : {}),
        userId,
      }));

      try {
        const { items, createdCount } = await createEvidenceItemsBatch(inputs, userId);
        return NextResponse.json(
          { success: true, data: items },
          { status: createdCount > 0 ? 201 : 200 }
        );
      } catch (error) {
        if (error instanceof EvidenceImportConflictError) {
          return NextResponse.json(
            { success: false, error: "Evidence import could not be saved." },
            { status: 409 }
          );
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const explicitIds = inputs
            .map((item) => item.id)
            .filter((id): id is string => Boolean(id));
          if (explicitIds.length === inputs.length) {
            const existingItems = await Promise.all(
              explicitIds.map((id) => getEvidenceItemById(id, userId))
            );
            if (existingItems.every((item): item is NonNullable<typeof item> => Boolean(item))) {
              return NextResponse.json({ success: true, data: existingItems }, { status: 200 });
            }
          }
          return NextResponse.json(
            { success: false, error: "Evidence import could not be saved." },
            { status: 409 }
          );
        }
        throw error;
      }
    }

    const validation = CreateEvidenceSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request payload",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { importId, ...payload } = validation.data;
    try {
      const newItem = await createEvidenceItem({ ...payload, ...(importId ? { id: importId } : {}), userId });
      return NextResponse.json({ success: true, data: newItem }, { status: 201 });
    } catch (error) {
      if (importId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await getEvidenceItemById(importId, userId);
        if (existing) return NextResponse.json({ success: true, data: existing });
        return NextResponse.json({ success: false, error: "Evidence import could not be saved." }, { status: 409 });
      }
      throw error;
    }
  } catch (err) {
    return NextResponse.json(
      { success: false, error: "Failed to create evidence item", message: sanitizeError(err) },
      { status: 500 }
    );
  }
}
