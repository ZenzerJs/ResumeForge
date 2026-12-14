import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyArchive,
  archiveItems,
  localUndoItemForJob,
} from "@/components/tracker/bulk-archive";
import type { JobItem } from "@/components/tracker/job-types";
import { POST } from "@/app/api/jobs/bulk-archive/route";

const guestJobsKey = "resumeforge_guest_jobs";
const guestUndoKey = "resumeforge_guest_archive_undo";
const applicationUpdatedAt = "2026-01-01T00:00:00.000Z";

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: vi.fn(),
    setItem: vi.fn(),
  };
});

const routeMocks = vi.hoisted(() => {
  const tx = {
    job: { findFirst: vi.fn() },
    jobApplication: { updateManyAndReturn: vi.fn(), createManyAndReturn: vi.fn() },
    applicationEvent: { create: vi.fn(), findFirst: vi.fn() },
  };
  return {
    tx,
    transaction: vi.fn((fn: (db: typeof tx) => Promise<unknown>) => fn(tx)),
    auth: vi.fn(),
  };
});

vi.mock("@/lib/workspace-storage", () => ({
  workspaceStorage: { getItem: storage.getItem, setItem: storage.setItem },
  workspaceInvalidated: () => false,
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: routeMocks.transaction } }));
vi.mock("@/lib/security/auth-request", () => ({ requireUserId: routeMocks.auth }));

function seedStorageImplementation() {
  storage.getItem.mockImplementation((key: string) => storage.data.get(key) ?? null);
  storage.setItem.mockImplementation((key: string, value: string) => {
    storage.data.set(key, String(value));
  });
}

type GuestJobWithDraft = JobItem & {
  coverLetterDraft: {
    subject: string;
    body: string;
    evidenceCitations: string[];
  };
};

function guestJob(): GuestJobWithDraft {
  return {
    id: "guest-archive-job",
    userId: null,
    company: "Northstar Studio",
    roleTitle: "Frontend Engineer",
    source: "pasted",
    createdAt: "2026-01-01T00:00:00.000Z",
    applicationUpdatedAt: null,
    status: "SAVED",
    appliedAt: null,
    appliedVariantId: null,
    rawDescription: "Build accessible TypeScript interfaces.",
    extractedRequirements: {
      requiredSkills: ["TypeScript"],
      preferredSkills: [],
      domainTerms: [],
    },
    variants: [{ id: "variant-1", variantTitle: "Frontend cut", status: "REVIEWED", createdAt: "2026-01-03T00:00:00.000Z" }],
    coverLetters: [{ id: "letter-1", title: "Northstar letter", status: "DRAFT", createdAt: "2026-01-04T00:00:00.000Z" }],
    coverLetterDraft: {
      subject: "Frontend Engineer at Northstar",
      body: "I build accessible TypeScript interfaces.",
      evidenceCitations: ["evidence-1", "bullet-1"],
    },
  };
}

function storedJobs(): GuestJobWithDraft[] {
  return JSON.parse(storage.data.get(guestJobsKey) ?? "[]") as GuestJobWithDraft[];
}

function postBulk(body: unknown) {
  return POST(new Request("http://localhost/api/jobs/bulk-archive", {
    method: "POST",
    body: JSON.stringify(body),
  }));
}

describe("RF-15 archive and undo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    storage.data.clear();
    seedStorageImplementation();
    routeMocks.transaction.mockImplementation((fn: (db: typeof routeMocks.tx) => Promise<unknown>) => fn(routeMocks.tx));
    routeMocks.auth.mockResolvedValue("user-a");
    routeMocks.tx.jobApplication.updateManyAndReturn.mockResolvedValue([{ id: "app-a" }]);
    routeMocks.tx.applicationEvent.create.mockResolvedValue({ id: "event-new" });
  });

  describe("RF-15-1 guest reversible archive", () => {
    it("preserves identity, statuses, variants, citation links, and coverLetterDraft across archive, reload, and restore", async () => {
      const original = guestJob();
      const eventsPayload = JSON.stringify([{ id: "event-1", jobId: original.id, eventType: "applied" }]);
      storage.data.set(guestJobsKey, JSON.stringify([original]));
      storage.data.set("resumeforge_application_events", eventsPayload);

      const archived = await applyArchive("archive", archiveItems([original]), true);
      expect(archived.changed).toHaveLength(1);
      expect(storedJobs()).toHaveLength(1);
      expect(storedJobs()[0]).toMatchObject({
        id: original.id,
        status: "ARCHIVED",
        appliedAt: original.appliedAt,
        appliedVariantId: original.appliedVariantId,
        variants: original.variants,
        coverLetters: original.coverLetters,
        coverLetterDraft: original.coverLetterDraft,
      });
      expect(storage.data.get("resumeforge_application_events")).toBe(eventsPayload);

      const reloadedArchivedRow = storedJobs()[0];
      const undoItem = localUndoItemForJob(reloadedArchivedRow);
      expect(undoItem).toMatchObject({ previousStatus: "SAVED" });

      const restored = await applyArchive("undo", [undoItem!], true);
      expect(restored.changed).toHaveLength(1);
      expect(storedJobs()[0]).toEqual(original);
      expect(storage.data.get("resumeforge_application_events")).toBe(eventsPayload);
    });

    it("blocks a stale reload-restore when the archived row changed, instead of overwriting newer data", async () => {
      const original = guestJob();
      storage.data.set(guestJobsKey, JSON.stringify([original]));
      await applyArchive("archive", archiveItems([original]), true);

      const editedRows = storedJobs().map((job) => ({ ...job, notes: "Recruiter asked for a follow-up" }));
      storage.data.set(guestJobsKey, JSON.stringify(editedRows));
      const undoItem = localUndoItemForJob(editedRows[0]);
      const restored = await applyArchive("undo", [undoItem!], true);

      expect(restored.changed).toHaveLength(0);
      expect(restored.unavailable).toHaveLength(1);
      expect(storedJobs()[0]).toMatchObject({ status: "ARCHIVED", notes: "Recruiter asked for a follow-up" });
    });
  });

  describe("RF-15-2 shared catalog isolation and idempotency", () => {
    it("archives only the viewer's application row scoped to a visible shared-or-self job", async () => {
      const response = await postBulk({
        action: "archive",
        items: [{ id: "shared-job", status: "APPLIED", applicationUpdatedAt }],
      });
      expect(response.status).toBe(200);
      const { results } = await response.json();
      expect(results[0]).toMatchObject({ id: "shared-job", ok: true, status: "ARCHIVED" });

      const update = routeMocks.tx.jobApplication.updateManyAndReturn.mock.calls[0][0];
      expect(update.where).toMatchObject({
        userId: "user-a",
        jobId: "shared-job",
        status: "APPLIED",
        job: { OR: [{ userId: null }, { userId: "user-a" }] },
      });
      expect(routeMocks.tx.job.findFirst).not.toHaveBeenCalled();
      expect(routeMocks.tx.applicationEvent.create).toHaveBeenCalledTimes(1);
    });

    it("treats a replayed archive request as a no-write unavailable result rather than a transport error", async () => {
      routeMocks.tx.jobApplication.updateManyAndReturn.mockResolvedValueOnce([]);
      const response = await postBulk({
        action: "archive",
        items: [{ id: "shared-job", status: "APPLIED", applicationUpdatedAt }],
      });
      expect(response.status).toBe(200);
      const { results } = await response.json();
      expect(results).toEqual([{ id: "shared-job", ok: false, reason: "unavailable" }]);
      expect(routeMocks.tx.jobApplication.updateManyAndReturn).toHaveBeenCalledTimes(1);
      expect(routeMocks.tx.applicationEvent.create).not.toHaveBeenCalled();
    });

    it("restores after reload from the archived revision even when the client no longer has the archive event id", async () => {
      routeMocks.tx.applicationEvent.findFirst.mockResolvedValue({
        applicationId: "app-a",
        fromStatus: "APPLIED",
      });
      const response = await postBulk({
        action: "undo",
        items: [{ id: "shared-job", status: "ARCHIVED", applicationUpdatedAt }],
      });
      expect(response.status).toBe(200);
      const { results } = await response.json();
      expect(results[0]).toMatchObject({ ok: true, status: "APPLIED" });

      const lookup = routeMocks.tx.applicationEvent.findFirst.mock.calls[0][0];
      expect(lookup.where).not.toHaveProperty("id");
      expect(lookup.where).toMatchObject({
        application: {
          userId: "user-a",
          jobId: "shared-job",
          job: { OR: [{ userId: null }, { userId: "user-a" }] },
        },
        toStatus: "ARCHIVED",
        at: new Date(applicationUpdatedAt),
      });
    });
  });

  describe("RF-15-3 failed-write and cancellation safety", () => {
    it("leaves guest rows intact when the jobs write fails after undo metadata is prepared", async () => {
      const original = guestJob();
      storage.data.set(guestJobsKey, JSON.stringify([original]));
      storage.setItem.mockImplementation((key: string, value: string) => {
        if (key === guestJobsKey) throw new Error("quota");
        storage.data.set(key, String(value));
      });

      const result = await applyArchive("archive", archiveItems([original]), true);
      expect(result.changed).toHaveLength(0);
      expect(result.failed).toHaveLength(1);
      expect(storedJobs()[0]).toEqual(original);
      expect(JSON.parse(storage.data.get(guestUndoKey) ?? "{}")).not.toHaveProperty(original.id);
    });

    it("wires archive confirmation cancellation, alert announcements, and row-action focus restoration", () => {
      const root = process.cwd();
      const hook = fs.readFileSync(path.join(root, "src/components/tracker/use-archive-undo.tsx"), "utf8");
      const row = fs.readFileSync(path.join(root, "src/components/tracker/job-list-row.tsx"), "utf8");
      const feed = fs.readFileSync(path.join(root, "src/components/tracker/tracker-feed.tsx"), "utf8");
      const archivedPage = fs.readFileSync(path.join(root, "src/app/tracker/archived/page.tsx"), "utf8");
      const subNav = fs.readFileSync(path.join(root, "src/components/tracker/tracker-sub-nav.tsx"), "utf8");

      expect(archivedPage).toContain('filterStatuses={["ARCHIVED"]}');
      expect(subNav).toContain('data-testid="tracker-tab-archived"');
      expect(hook).toContain('dialogTestId="archive-job-confirm-modal"');
      expect(hook).toContain('cancelTestId="cancel-archive-job-btn"');
      expect(hook).toContain('role={notice.kind === "error" ? "alert" : "status"}');
      expect(hook).toContain("focusRowAction(jobId)");
      expect(row).toContain('job.status === "ARCHIVED" ? "Restore" : "Archive"');
      expect(row).not.toContain(">Delete<");
      expect(feed).not.toContain("This action cannot be undone");
    });
  });
});
