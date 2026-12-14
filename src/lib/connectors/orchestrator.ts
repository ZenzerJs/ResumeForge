import { prisma } from "../prisma";
import { generateJobFingerprint } from "./dedupe";
import { AdzunaCaConnector } from "./providers/adzuna";
import { AshbyConnector } from "./providers/ashby";
import { GreenhouseConnector } from "./providers/greenhouse";
import { JobicyConnector } from "./providers/jobicy";
import { LeverConnector } from "./providers/lever";
import { RemotiveConnector } from "./providers/remotive";
import { RemoteOkConnector } from "./providers/remoteok";
import {
  ConnectorClient,
  ConnectorSkippedError,
  RawJobListing,
  SourceConnector,
  SyncResult,
} from "./types";
import { JobSource as PrismaJobSource, Prisma, WorkplaceType as PrismaWorkplaceType } from "@prisma/client";
import { ParsedIngestedRequirementsSchema } from "@/lib/jd-parser/types";
import { parseJobDescription } from "@/lib/jd-parser/parser";
import { isPlaceholderDescription } from "@/lib/ingestion/helpers";
import { serializeRequirementsWithMeta } from "@/lib/db/jobs";
import { upsertApplication } from "@/lib/db/applications";
import { sanitizeError } from "@/lib/ai/redact";
import { computeIngestedJobEnrichment } from "./enrichment";

export const CONNECTORS: Record<SourceConnector, ConnectorClient> = {
  greenhouse: new GreenhouseConnector(),
  lever: new LeverConnector(),
  ashby: new AshbyConnector(),
  adzuna_ca: new AdzunaCaConnector(),
  jobicy: new JobicyConnector(),
  remotive: new RemotiveConnector(),
  remoteok: new RemoteOkConnector(),
};

function mapSourceToPrisma(source: SourceConnector): PrismaJobSource {
  switch (source) {
    case "greenhouse":
      return PrismaJobSource.GREENHOUSE;
    case "lever":
      return PrismaJobSource.LEVER;
    case "ashby":
      return PrismaJobSource.ASHBY;
    case "adzuna_ca":
      return PrismaJobSource.ADZUNA_CA;
    case "jobicy":
      return PrismaJobSource.JOBICY;
    case "remotive":
      return PrismaJobSource.REMOTIVE;
    case "remoteok":
      return PrismaJobSource.REMOTEOK;
    default:
      return PrismaJobSource.MANUAL;
  }
}

function mapWorkplaceTypeToPrisma(type: string): PrismaWorkplaceType {
  switch (type.toLowerCase()) {
    case "remote":
      return PrismaWorkplaceType.REMOTE;
    case "hybrid":
      return PrismaWorkplaceType.HYBRID;
    case "on_site":
      return PrismaWorkplaceType.ON_SITE;
    default:
      return PrismaWorkplaceType.UNSPECIFIED;
  }
}

/**
 * Executes a single connector, upserts parsed listings into the database, and records telemetry.
 */
export async function syncSingleConnector(
  connector: ConnectorClient,
  params?: Record<string, unknown>
): Promise<SyncResult> {
  const source = connector.id;
  const prismaSource = mapSourceToPrisma(source);

  try {
    const rawListings: RawJobListing[] = await connector.fetchJobs(params);
    const now = new Date();
    // A connector may report the same posting on multiple pages. Enrich/write once,
    // preferring the newest valid date and preserving source order on ties.
    const keyedListings = new Map<string, RawJobListing>();
    for (const item of rawListings) {
      const fingerprint = generateJobFingerprint(item.companyName, item.title, item.applyUrl);
      const previous = keyedListings.get(fingerprint);
      if (!previous || (item.postedAt && item.postedAt <= now &&
          (!previous.postedAt || !(previous.postedAt <= now) || item.postedAt > previous.postedAt))) {
        keyedListings.set(fingerprint, item);
      }
    }
    const fingerprints = [...keyedListings.keys()];
    const existingRows =
      fingerprints.length > 0
        ? await prisma.ingestedJob.findMany({
            where: { fingerprint: { in: fingerprints } },
            select: {
              fingerprint: true,
              updatedAt: true,
              postedAt: true,
              description: true,
              location: true,
              parsedRequirements: true,
            },
          })
        : [];
    const existingByFingerprint = new Map(existingRows.map((row) => [row.fingerprint, row]));

    const toCreate: Prisma.IngestedJobCreateManyInput[] = [];
    const toUpdate: Array<ReturnType<typeof prisma.ingestedJob.updateMany>> = [];

    for (const [fingerprint, item] of keyedListings) {
      const existing = existingByFingerprint.get(fingerprint);
      const nextWorkplaceType = mapWorkplaceTypeToPrisma(item.workplaceType);
      const changed = !existing ||
        existing.description !== item.descriptionPlain ||
        existing.location !== item.location ||
        !ParsedIngestedRequirementsSchema.safeParse(existing.parsedRequirements).success;
      const previousDate = existing?.postedAt ? new Date(existing.postedAt) : null;
      const validPrevious = previousDate && previousDate <= now ? previousDate : null;
      const postedAt = item.postedAt && item.postedAt <= now && (!validPrevious || item.postedAt > validPrevious)
        ? item.postedAt : validPrevious;
      const data = {
        title: item.title,
        location: item.location,
        workplaceType: nextWorkplaceType,
        isCanadianEligible: item.isCanadianEligible,
        description: item.descriptionPlain,
        descriptionHtml: item.descriptionHtml,
        applyUrl: item.applyUrl,
        postedAt,
        salaryMin: item.compensation?.min ?? null,
        salaryMax: item.compensation?.max ?? null,
        salaryCurrency: item.compensation?.currency || "CAD",
        rawMetadata: (item.metadata || {}) as Prisma.InputJsonValue,
        ...(changed && computeIngestedJobEnrichment({
          description: item.descriptionPlain,
          location: item.location,
        })),
      };
      if (existing) {
        // The fingerprint is unique. Returning a count avoids transferring full job bodies.
        // Skip a stale sync if a newer sync or promotion changed the row after the read.
        toUpdate.push(prisma.ingestedJob.updateMany({
          where: { fingerprint, updatedAt: existing.updatedAt },
          data,
        }));
      } else {
        toCreate.push({
          ...data,
          fingerprint,
          externalId: item.externalId,
          source: prismaSource,
          companyName: item.companyName,
        });
      }
    }

    const insertedCount = toCreate.length
      ? (await prisma.ingestedJob.createMany({ data: toCreate, skipDuplicates: true })).count
      : 0;
    const BATCH_SIZE = 50;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      await prisma.$transaction(toUpdate.slice(i, i + BATCH_SIZE));
    }

    // Record Sync Log
    await prisma.connectorSyncLog.create({
      data: {
        source: prismaSource,
        status: "SUCCESS",
        jobsFound: rawListings.length,
        jobsInserted: insertedCount,
        errorMessage: null,
      },
    });

    return {
      source,
      success: true,
      jobsFound: rawListings.length,
      jobsInserted: insertedCount,
    };
  } catch (err: any) {
    const skipped = err instanceof ConnectorSkippedError || err?.name === "ConnectorSkippedError";
    const errorMsg = sanitizeError(err?.message || String(err));
    if (!skipped) {
      console.error(`[Orchestrator] Connector ${source} failed:`, sanitizeError(err));
    } else {
      console.info(`[Orchestrator] Connector ${source} skipped: ${errorMsg}`);
    }

    await prisma.connectorSyncLog.create({
      data: {
        source: prismaSource,
        status: skipped ? "SKIPPED" : "FAILED",
        jobsFound: 0,
        jobsInserted: 0,
        errorMessage: errorMsg,
      },
    });

    return {
      source,
      success: false,
      skipped,
      jobsFound: 0,
      jobsInserted: 0,
      error: errorMsg,
    };
  }
}

/**
 * Runs all active connectors in parallel using Promise.allSettled,
 * with expiry audited independently.
 */
export async function syncAllConnectors(options?: {
  sources?: SourceConnector[];
}): Promise<SyncResult[]> {
  const targetKeys = options?.sources
    ? [...new Set(options.sources.filter((s) => Object.hasOwn(CONNECTORS, s)))]
    : (Object.keys(CONNECTORS) as SourceConnector[]);

  const tasks = targetKeys.map((key) => syncSingleConnector(CONNECTORS[key]));
  const settlements = await Promise.allSettled(tasks);


  return settlements.map((s, idx) => {
    const key = targetKeys[idx];
    if (s.status === "fulfilled") {
      return s.value;
    } else {
      return {
        source: key,
        success: false,
        jobsFound: 0,
        jobsInserted: 0,
        error: s.reason?.message || String(s.reason),
      };
    }
  });
}

/**
 * Promotes an IngestedJob record to a tracked Job row in the database.
 * This links with the Phase 11.5 Apply Sheet and tailoring pipeline.
 */
export async function promoteIngestedJobToTrackedJob(
  ingestedJobId: string,
  userId?: string
) {
  return prisma.$transaction(async (tx) => {
    // Serialize concurrent saves of this posting before checking the shared job link.
    await tx.$queryRaw`SELECT id FROM "IngestedJob" WHERE id = ${ingestedJobId} FOR UPDATE`;
    const ingested = await tx.ingestedJob.findUnique({
      where: { id: ingestedJobId },
      include: { trackedJob: true },
    });

    if (!ingested) {
      throw new Error(`IngestedJob ${ingestedJobId} not found.`);
    }

    // Promote to a shared catalog Job (userId: null) and upsert the caller's personal JobApplication
    let targetJob =
      ingested.trackedJob && ingested.trackedJob.userId === null
        ? ingested.trackedJob
        : null;

    if (!targetJob) {
      // Format rich notes with Location, Workplace, Apply Link, and Salary so TrackerFeed helpers parse them
      const notesParts = [
        `Ingested from ${ingested.source}`,
        ingested.location ? `Location: ${ingested.location}` : null,
        ingested.workplaceType && ingested.workplaceType !== "UNSPECIFIED"
          ? `Workplace: ${ingested.workplaceType.toLowerCase()}`
          : null,
        ingested.applyUrl ? `Apply Link: ${ingested.applyUrl}` : null,
        ingested.postedAt ? `Posted: ${new Date(ingested.postedAt).toLocaleDateString()}` : null,
        ingested.salaryMin || ingested.salaryMax
          ? `Salary: ${ingested.salaryCurrency || "CAD"} ${ingested.salaryMin ? `${ingested.salaryMin.toLocaleString()}` : ""}${ingested.salaryMin && ingested.salaryMax ? " - " : ""}${ingested.salaryMax ? `${ingested.salaryMax.toLocaleString()}` : ""}`
          : null,
      ].filter(Boolean);

      const parsedIngested = ParsedIngestedRequirementsSchema.safeParse(ingested.parsedRequirements);
      const extractedRequirementsJson = parsedIngested.success
        ? serializeRequirementsWithMeta(parsedIngested.data.requirements, "ingested")
        : !isPlaceholderDescription(ingested.description)
          ? serializeRequirementsWithMeta(parseJobDescription(ingested.description), "auto")
          : JSON.stringify({ requiredSkills: [], preferredSkills: [], domainTerms: [] });

      targetJob = await tx.job.create({
        data: {
          userId: null,
          company: ingested.companyName,
          roleTitle: ingested.title,
          rawDescription: ingested.description,
          extractedRequirements: extractedRequirementsJson,
          source: ingested.source.toLowerCase(),
          status: "SAVED",
          notes: notesParts.join(" | "),
        },
      });

      await tx.ingestedJob.update({
        where: { id: ingestedJobId },
        data: { trackedJobId: targetJob.id },
      });
    }

    if (userId) {
      const userExists = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      if (userExists) {
        await upsertApplication(userId, targetJob.id, {}, tx);
      }
    }

    return targetJob;
  });
}
