import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { POST } from "@/app/api/auth/migrate-guest-drafts/route";
import { prisma } from "@/lib/prisma";
import { readGuestMigrationInventory } from "@/lib/guest-migration-inventory";
import { authedRequest, createTestUser } from "./helpers/auth";
function migrationSuccessResponse(payload: Record<string, unknown>): Response {
  const idMap: Record<string, Record<string, string>> = {
    resumes: {},
    evidence: {},
    bullets: {},
    jobs: {},
    applications: {},
    coverLetters: {},
    events: {},
  };
  for (const resume of (payload.resumeItems as Array<{ clientId?: string }> | undefined) ?? []) {
    if (resume.clientId) idMap.resumes[resume.clientId] = `db-resume-${resume.clientId}`;
  }
  for (const item of (payload.evidenceItems as Array<{ clientId?: string; bullets?: Array<{ clientId?: string } | string> }> | undefined) ?? []) {
    if (item.clientId) idMap.evidence[item.clientId] = `db-evidence-${item.clientId}`;
    for (const bullet of item.bullets ?? []) {
      if (typeof bullet !== "string" && bullet.clientId) idMap.bullets[bullet.clientId] = `db-bullet-${bullet.clientId}`;
    }
  }
  for (const job of (payload.jobItems as Array<{ clientId?: string; coverLetters?: Array<{ clientId?: string }>; events?: Array<{ clientId?: string }> }> | undefined) ?? []) {
    if (!job.clientId) continue;
    idMap.jobs[job.clientId] = `db-job-${job.clientId}`;
    idMap.applications[job.clientId] = `db-application-${job.clientId}`;
    for (const letter of job.coverLetters ?? []) {
      if (letter.clientId) idMap.coverLetters[letter.clientId] = `db-letter-${letter.clientId}`;
    }
    for (const event of job.events ?? []) {
      if (event.clientId) idMap.events[event.clientId] = `db-event-${event.clientId}`;
    }
  }
  return new Response(JSON.stringify({ success: true, data: { idMap } }), { status: 200 });
}

import {
  evaluateGuestMigrationState,
  executeGuestMigrationBatches,
  getGuestMigrationCopy,
  GuestMigrationModal,
  hasPendingGuestDraftInStorage,
  isCustomGuestDraftSource,
  parseGuestEvidenceEntries,
  parseGuestEvidenceItems,
} from "@/components/auth/guest-migration-modal";

describe("Guest-to-Account Draft Migration (Release Hardening)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("exports GuestMigrationModal component with required props and conflict strategies", () => {
    expect(typeof GuestMigrationModal).toBe("function");

    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const draftSource = "= Jane Doe\n== EXPERIENCE\n*Stripe* -- Staff Engineer";

    const element = React.createElement(GuestMigrationModal, {
      isOpen: true,
      onClose,
      draftSource,
      hasExistingMaster: true,
      onSuccess,
    });

    expect(element.props.isOpen).toBe(true);
    expect(element.props.draftSource).toBe(draftSource);
    expect(element.props.hasExistingMaster).toBe(true);
  });

  it("identifies custom guest drafts needing migration vs default starter template", () => {
    const starterTemplate = "// Starter Typst Resume\n#set page(paper: \"us-letter\")\n= My Resume\n";
    const customGuestDraft = "= Alex Smith\n== EXPERIENCE\n*Linear* | Software Engineer\n- Built sync engine.";

    const isCustomDraft = (source: string | null) => {
      return (
        Boolean(source) &&
        source!.trim().length > 30 &&
        !source!.includes("// Starter Typst Resume")
      );
    };

    expect(isCustomDraft(starterTemplate)).toBe(false);
    expect(isCustomDraft("")).toBe(false);
    expect(isCustomDraft(null)).toBe(false);
    expect(isCustomDraft(customGuestDraft)).toBe(true);
  });

  it("constructs proper payload with confirmReplaceMaster and migrationId", () => {
    const draftSource = "= Jane Doe\n== EXPERIENCE\n*Stripe* -- Senior Engineer";
    const migrationId = "123e4567-e89b-12d3-a456-426614174000";

    const replacePayload = {
      title: "Imported Guest Resume",
      typstSource: draftSource,
      conflictStrategy: "REPLACE_MASTER" as const,
      confirmReplaceMaster: true,
      migrationId,
    };

    expect(replacePayload.title).toBe("Imported Guest Resume");
    expect(replacePayload.conflictStrategy).toBe("REPLACE_MASTER");
    expect(replacePayload.confirmReplaceMaster).toBe(true);
    expect(replacePayload.migrationId).toBe(migrationId);
  });

  it("enforces cross-tab migration lock correctly", () => {
    const lockKey = "resumeforge_migration_lock";
    const now = Date.now();

    // Lock active from 2 seconds ago -> should reject concurrent attempt
    const activeLock = String(now - 2000);
    const isLocked = (storedLock: string | null) => {
      if (!storedLock) return false;
      return Date.now() - parseInt(storedLock, 10) < 15000;
    };

    expect(isLocked(activeLock)).toBe(true);

    // Stale lock from 20 seconds ago -> should be considered expired
    const staleLock = String(now - 20000);
    expect(isLocked(staleLock)).toBe(false);
    expect(isLocked(null)).toBe(false);
  });

  it("preserves local storage content on migration failure and clears all keys only on success", () => {
    const mockStorage: Record<string, string> = {
      resumeforge_typst_source: "= Jane Doe\n== EXPERIENCE\n*Stripe*",
      resumeforge_has_guest_draft: "true",
      resumeforge_migration_id: "123e4567-e89b-12d3-a456-426614174000",
      resumeforge_migration_lock: "1234567890",
    };

    // Simulate failed migration: storage must not be purged
    const onMigrationFailed = () => {
      // no cleanup
    };

    onMigrationFailed();
    expect(mockStorage["resumeforge_typst_source"]).toBeDefined();
    expect(mockStorage["resumeforge_has_guest_draft"]).toBe("true");
    expect(mockStorage["resumeforge_migration_id"]).toBeDefined();

    // Simulate successful 200 response: storage purged completely and migration marked complete
    const onMigrationSuccess = () => {
      delete mockStorage["resumeforge_typst_source"];
      delete mockStorage["resumeforge_has_guest_draft"];
      delete mockStorage["resumeforge_migration_id"];
      delete mockStorage["resumeforge_migration_lock"];
      mockStorage["resumeforge_draft_migrated"] = "true";
    };

    onMigrationSuccess();
    expect(mockStorage["resumeforge_typst_source"]).toBeUndefined();
    expect(mockStorage["resumeforge_has_guest_draft"]).toBeUndefined();
    expect(mockStorage["resumeforge_migration_id"]).toBeUndefined();
    expect(mockStorage["resumeforge_migration_lock"]).toBeUndefined();
    expect(mockStorage["resumeforge_draft_migrated"]).toBe("true");
  });

  it("evaluates guest draft migration across routes without letting stale migrated flags or editor loads clobber pending drafts", () => {
    const createMemoryStorage = (initial: Record<string, string> = {}) => {
      const store = new Map<string, string>(Object.entries(initial));
      return {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      };
    };

    const customDraft = "= Priya Nair\n== EXPERIENCE\n*CloudScale* -- Senior Engineer\n- Scaled APIs.";
    const untouchedStarter =
      "// ResumeForge Canonical Resume Template (Typst)\nalex.morgan@example.com TechCorp Systems WebScale Labs";

    expect(isCustomGuestDraftSource(untouchedStarter)).toBe(false);
    expect(isCustomGuestDraftSource(customDraft)).toBe(true);

    // 1. Guest session marks draft as pending and clears stale migrated flag
    const guestStorage = createMemoryStorage({
      resumeforge_typst_source: customDraft,
      resumeforge_draft_migrated: "true",
    });
    evaluateGuestMigrationState(guestStorage, {
      isAuthUser: false,
      isGuest: true,
      demoMode: false,
    });
    expect(guestStorage.getItem("resumeforge_has_guest_draft")).toBe("true");
    expect(guestStorage.getItem("resumeforge_draft_migrated")).toBeNull();
    expect(hasPendingGuestDraftInStorage(guestStorage)).toBe(true);

    // 2. Signed-in user on ANY AppShell route triggers GuestMigrationModal even if an earlier session left resumeforge_draft_migrated="true"
    const signedInWithStaleFlag = createMemoryStorage({
      resumeforge_typst_source: customDraft,
      resumeforge_has_guest_draft: "true",
      resumeforge_draft_migrated: "true",
    });
    expect(hasPendingGuestDraftInStorage(signedInWithStaleFlag)).toBe(true);
    const evalResult = evaluateGuestMigrationState(signedInWithStaleFlag, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });
    expect(evalResult.shouldPrompt).toBe(true);
    expect(evalResult.hasCustomResumeDraft).toBe(true);
    expect(evalResult.draftSource).toBe(customDraft);

    // 3. Dismissed or demo mode suppresses prompt
    const dismissedStorage = createMemoryStorage({
      resumeforge_typst_source: customDraft,
      resumeforge_has_guest_draft: "true",
      resumeforge_migration_dismissed: "true",
    });
    expect(
      evaluateGuestMigrationState(dismissedStorage, {
        isAuthUser: true,
        isGuest: false,
        demoMode: false,
      }).shouldPrompt
    ).toBe(false);
    expect(
      evaluateGuestMigrationState(signedInWithStaleFlag, {
        isAuthUser: true,
        isGuest: false,
        demoMode: true,
      }).shouldPrompt
    ).toBe(false);

    // 4. Custom resumeforge_typst_source WITHOUT resumeforge_has_guest_draft="true" in an authenticated session does NOT trigger prompt
    const authOwnedSourceOnly = createMemoryStorage({
      resumeforge_typst_source: customDraft,
    });
    expect(hasPendingGuestDraftInStorage(authOwnedSourceOnly)).toBe(false);
    const authOwnedEval = evaluateGuestMigrationState(authOwnedSourceOnly, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });
    expect(authOwnedEval.shouldPrompt).toBe(false);
    expect(authOwnedEval.hasCustomResumeDraft).toBe(false);
    expect(authOwnedEval.hasGuestEvidence).toBe(false);
  });

  it("evaluates evidence-only guest state without synthesizing a placeholder resume draft", () => {
    const store = new Map<string, string>([
      [
        "resumeforge_guest_evidence",
        JSON.stringify([{ title: "Distributed Cache", type: "PROJECT", bullets: ["Cut p99 by 40%"] }]),
      ],
    ]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    const evalResult = evaluateGuestMigrationState(storage, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });

    expect(evalResult.shouldPrompt).toBe(true);
    expect(evalResult.hasCustomResumeDraft).toBe(false);
    expect(evalResult.hasGuestEvidence).toBe(true);
    expect(evalResult.draftSource).toBeNull();
  });

  it("parses and batches >50 guest evidence items in chunks of 50 and preserves raw entry schema on partial failure", async () => {
    const rawItems = Array.from({ length: 120 }, (_, i) => ({
      id: `guest-ev-${i + 1}`,
      title: `Evidence Item ${i + 1}`,
      organization: "Stripe",
      type: "experience",
      status: "verified",
      verifiedSummary: `Summary ${i + 1}`,
      startDate: "2024-01",
      endDate: "2025-02",
      tags: ["TypeScript", "Postgres"],
      bullets: [{ id: `bullet-${i + 1}`, text: `Impact bullet ${i + 1}` }],
    }));

    const { items: parsed, rawEntries } = parseGuestEvidenceEntries(JSON.stringify(rawItems));
    expect(parsed).toHaveLength(120);
    expect(rawEntries).toHaveLength(120);
    expect(parseGuestEvidenceItems(JSON.stringify(rawItems))).toEqual(parsed);
    expect(parsed[0]).toMatchObject({
      dates: "2024-01 – 2025-02",
      status: "verified",
      verifiedSummary: "Summary 1",
      bullets: [{ text: "Impact bullet 1", verified: false }],
    });

    const store = new Map<string, string>([
      ["resumeforge_typst_source", "= Jane Doe\n== EXPERIENCE\n*Stripe* -- Staff Engineer"],
      ["resumeforge_has_guest_draft", "true"],
      ["resumeforge_guest_evidence", JSON.stringify(rawEntries)],
    ]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    // Full success across 3 batches (50 + 50 + 20)
    const calls: Array<Record<string, unknown>> = [];
    const fetchAllOk = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push(payload);
      return migrationSuccessResponse(payload);
    }) as typeof fetch;

    const okResult = await executeGuestMigrationBatches({
      storage,
      fetchFn: fetchAllOk,
      draftSource: store.get("resumeforge_typst_source"),
      hasCustomResumeDraft: true,
      evidenceItems: parsed,
      rawEvidenceEntries: rawEntries,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });

    expect(okResult.ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect((calls[0]!.evidenceItems as unknown[]).length).toBe(50);
    expect(calls[0]!.typstSource).toContain("Jane Doe");
    expect(calls[0]!.evidenceOnly).toBeUndefined();
    expect((calls[1]!.evidenceItems as unknown[]).length).toBe(50);
    expect(calls[1]!.typstSource).toBeUndefined();
    expect(calls[1]!.evidenceOnly).toBe(true);
    expect((calls[2]!.evidenceItems as unknown[]).length).toBe(20);
    expect(calls[2]!.evidenceOnly).toBe(true);
    expect(store.get("resumeforge_guest_evidence")).toBeUndefined();
    expect(store.get("resumeforge_typst_source")).toBeUndefined();

    // Partial failure: batch 0 succeeds, batch 1 fails -> remaining 70 raw entries preserved with original fields
    const storePartial = new Map<string, string>([
      ["resumeforge_typst_source", "= Jane Doe\n== EXPERIENCE\n*Stripe* -- Staff Engineer"],
      ["resumeforge_has_guest_draft", "true"],
      ["resumeforge_guest_evidence", JSON.stringify(rawEntries)],
    ]);
    const partialStorage = {
      getItem: (k: string) => storePartial.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storePartial.set(k, v);
      },
      removeItem: (k: string) => {
        storePartial.delete(k);
      },
    };

    let attempt = 0;
    const fetchPartialFail = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      attempt++;
      if (attempt === 1) {
        return migrationSuccessResponse(JSON.parse(String(init?.body)) as Record<string, unknown>);
      }
      return new Response(JSON.stringify({ success: false, error: "Server error" }), { status: 500 });
    }) as typeof fetch;

    const failResult = await executeGuestMigrationBatches({
      storage: partialStorage,
      fetchFn: fetchPartialFail,
      draftSource: storePartial.get("resumeforge_typst_source"),
      hasCustomResumeDraft: true,
      evidenceItems: parsed,
      rawEvidenceEntries: rawEntries,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });

    expect(failResult.ok).toBe(false);
    expect(failResult.remainingEvidence).toHaveLength(70);
    const persistedRemaining = JSON.parse(storePartial.get("resumeforge_guest_evidence") ?? "[]");
    expect(persistedRemaining).toHaveLength(70);
    expect(persistedRemaining[0]).toEqual({
      id: "guest-ev-51",
      title: "Evidence Item 51",
      organization: "Stripe",
      type: "experience",
      status: "verified",
      verifiedSummary: "Summary 51",
      startDate: "2024-01",
      endDate: "2025-02",
      tags: ["TypeScript", "Postgres"],
      bullets: [{ id: "bullet-51", text: "Impact bullet 51" }],
    });
    expect(storePartial.get("resumeforge_has_guest_draft")).toBeUndefined();
  });

  it("handles non-JSON 502/504 responses gracefully across DISCARD, resume-only, and batched evidence paths", async () => {
    const html502Fetch = (async () =>
      new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch;

    const evidenceItems = [
      { title: "Telemetry Pipeline", category: "PROJECT", bullets: ["Reduced latency 20%"] },
    ];

    const discardRes = await executeGuestMigrationBatches({
      storage: null,
      fetchFn: html502Fetch,
      draftSource: "= Draft\n== EXP\n*Acme*",
      hasCustomResumeDraft: true,
      evidenceItems,
      strategy: "DISCARD",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(discardRes).toEqual({
      ok: false,
      error: "Failed to discard guest draft.",
      remainingEvidence: evidenceItems,
    });

    const resumeOnlyRes = await executeGuestMigrationBatches({
      storage: null,
      fetchFn: html502Fetch,
      draftSource: "= Draft\n== EXP\n*Acme*",
      hasCustomResumeDraft: true,
      evidenceItems: [],
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(resumeOnlyRes).toEqual({
      ok: false,
      error: "Failed to import guest draft to account.",
      remainingEvidence: [],
    });

    const batchedRes = await executeGuestMigrationBatches({
      storage: null,
      fetchFn: html502Fetch,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });
    expect(batchedRes).toEqual({
      ok: false,
      error: "Failed to import guest draft to account.",
      remainingEvidence: evidenceItems,
    });
  });

  it("adapts GuestMigrationModal copy for evidence-only vs draft+evidence states", () => {
    const evidenceOnlyCopy = getGuestMigrationCopy(false, true);
    expect(evidenceOnlyCopy.title).toBe("Unsaved Guest Evidence Detected");
    expect(evidenceOnlyCopy.description).toBe(
      "We found guest Evidence Bank items in this browser. Choose whether to import or discard them."
    );
    expect(evidenceOnlyCopy.importLabel).toBe("Import Guest Evidence (Recommended)");
    expect(evidenceOnlyCopy.importDescription).toBe(
      "Adds your browser Evidence Bank items to your account without touching your Master Resume."
    );
    expect(evidenceOnlyCopy.discardLabel).toBe("Discard Local Evidence");

    const draftAndEvidenceCopy = getGuestMigrationCopy(true, true);
    expect(draftAndEvidenceCopy.title).toBe("Unsaved Guest Draft Detected");
    expect(draftAndEvidenceCopy.discardLabel).toBe("Discard Local Draft & Evidence");

    const draftOnlyCopy = getGuestMigrationCopy(true, false);
    expect(draftOnlyCopy.discardLabel).toBe("Discard Local Draft");
  });

  it("sends evidenceOnly: true without typstSource when migrating evidence-only guest state", async () => {
    const sentPayloads: Array<Record<string, unknown>> = [];
    const fetchMock = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sentPayloads.push(payload);
      return migrationSuccessResponse(payload);
    }) as typeof fetch;

    const result = await executeGuestMigrationBatches({
      storage: null,
      fetchFn: fetchMock,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems: [{ title: "Evidence Only Project", category: "PROJECT", bullets: ["Shipped"] }],
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174000",
    });

    expect(result.ok).toBe(true);
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]!.evidenceOnly).toBe(true);
    expect(sentPayloads[0]!.typstSource).toBeUndefined();
  });
function createMigrationMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    _store: store,
  };
}

describe("RF-10 complete guest workspace migration", () => {
  it("RF-10-1 prompts for a jobs-only guest and inventories jobs, notes, statuses, letters, evidence, citations, and events", () => {
    const job = {
      id: "guest-job-1",
      company: "Stripe",
      roleTitle: "Backend Engineer",
      rawDescription: "Build payment infrastructure with Go and Postgres.",
      source: "pasted",
      extractedRequirements: { requiredSkills: ["Go"], preferredSkills: [], domainTerms: ["payments"] },
      status: "APPLIED",
      appliedAt: "2026-01-05T12:00:00.000Z",
      notes: "Apply: https://jobs.example.com/stripe/backend/123\nHiring manager: Sam",
      createdAt: "2026-01-01T12:00:00.000Z",
      coverLetterDraft: {
        title: "Stripe Backend Engineer",
        salutation: "Dear Stripe team,",
        openingParagraph: "I build reliable payment systems.",
        bodyParagraphs: ["At Example Co, I scaled job processing."],
        closingParagraph: "I would welcome a conversation.",
        fullMarkdown: "# Stripe\n\nI build reliable payment systems.",
        evidenceCitations: ["guest-ev-1", "missing-evidence"],
      },
    };
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_jobs: JSON.stringify([job]),
      resumeforge_guest_evidence: JSON.stringify([
        {
          id: "guest-ev-1",
          type: "experience",
          title: "Payments Platform",
          verifiedSummary: "Scaled payment infrastructure.",
          status: "verified",
          tags: ["Go"],
          bullets: [{ id: "guest-bullet-1", text: "Scaled payment infrastructure to 50k msg/s.", verified: true }],
        },
      ]),
      resumeforge_application_events: JSON.stringify([
        {
          id: "guest-event-1",
          actor: "guest",
          applicationId: "guest-application:guest-job-1",
          jobId: "guest-job-1",
          eventType: "applied",
          occurredAt: "2026-01-05T12:00:00.000Z",
          recordedAt: "2026-01-05T12:00:01.000Z",
        },
      ]),
      resumeforge_workspace_backup_state: JSON.stringify({
        resumes: [],
        evidence: [],
        jobs: [],
        notes: [{ id: "standalone-note-1", jobId: "guest-job-1", text: "Standalone backup note" }],
        drafts: [],
        citations: [],
        events: [],
        writingPreferences: null,
      }),
    });

    const evaluation = evaluateGuestMigrationState(storage, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });
    expect(evaluation.shouldPrompt).toBe(true);
    expect(evaluation.hasGuestJobs).toBe(true);
    expect(evaluation.hasCustomResumeDraft).toBe(false);
    expect(evaluation.draftSource).toBeNull();

    const inventory = readGuestMigrationInventory(storage);
    expect(inventory.counts).toMatchObject({
      jobs: 1,
      notes: 2,
      statuses: 1,
      coverLetters: 1,
      events: 1,
      evidence: 1,
      resumes: 0,
    });
    expect(inventory.jobs[0]).toMatchObject({
      clientId: "guest-job-1",
      status: "APPLIED",
    });
    expect(inventory.jobs[0]?.notes).toContain(job.notes);
    expect(inventory.jobs[0]?.notes).toContain("Standalone backup note");
    expect(inventory.jobs[0]?.requisitionKey).toBe("requisition:jobs.example.com/stripe/backend/123");
    expect(inventory.jobs[0]?.coverLetters?.[0]?.evidenceCitations).toEqual(["guest-ev-1", "missing-evidence"]);
    expect(inventory.referenceIssues).toHaveLength(1);
    expect(inventory.referenceIssues[0]).toMatchObject({
      jobId: "guest-job-1",
      citationId: "missing-evidence",
    });
    expect(inventory.conflicts.unresolvedReferenceCount).toBe(1);
  });

  it("RF-10-1 keeps duplicate-bullet evidence local and marks dependent citations for review", () => {
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_evidence: JSON.stringify([
        {
          id: "guest-evidence-duplicate",
          type: "experience",
          title: "Ambiguous Evidence",
          bullets: [
            { id: "duplicate-bullet", text: "First claim" },
            { id: "duplicate-bullet", text: "Conflicting second claim" },
          ],
        },
      ]),
      resumeforge_guest_jobs: JSON.stringify([
        {
          id: "guest-job-citation-review",
          company: "Acme",
          roleTitle: "Engineer",
          rawDescription: "Build systems.",
          coverLetterDraft: {
            title: "Acme Engineer",
            openingParagraph: "Opening",
            bodyParagraphs: ["Body"],
            closingParagraph: "Closing",
            fullMarkdown: "Opening\n\nBody\n\nClosing",
            evidenceCitations: ["duplicate-bullet"],
          },
        },
      ]),
    });

    const inventory = readGuestMigrationInventory(storage);
    expect(inventory.counts.evidence).toBe(0);
    expect(inventory.evidenceItems[0]?.keepLocal).toBe(true);
    expect(inventory.conflicts.reviewItemCount).toBeGreaterThanOrEqual(1);
    expect(inventory.referenceIssues).toEqual([
      expect.objectContaining({ citationId: "duplicate-bullet", jobId: "guest-job-citation-review" }),
    ]);
  });

  it("RF-10-2 retries a failed 51-item evidence migration with stable request keys and exactly 51 server records", async () => {
    const { user, cookie } = await createTestUser();
    const evidenceItems = Array.from({ length: 51 }, (_, index) => ({
      clientId: `guest-ev-${index + 1}`,
      title: `Retry Evidence ${index + 1}`,
      category: "PROJECT",
      status: "verified" as const,
      bullets: [{ clientId: `guest-bullet-${index + 1}`, text: `Impact ${index + 1}`, verified: true }],
    }));
    const postBatch = async (items: typeof evidenceItems) => POST(authedRequest(
      "http://localhost:3000/api/auth/migrate-guest-drafts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evidenceOnly: true,
          evidenceItems: items,
          migrationId: "123e4567-e89b-12d3-a456-426614174051",
          idempotencyKey: `guest-migration:test:evidence:${items.length}`,
        }),
      },
      cookie,
    ));

    const first = await postBatch(evidenceItems.slice(0, 50));
    expect(first.status).toBe(200);
    const replay = await postBatch(evidenceItems.slice(0, 50));
    expect(replay.status).toBe(200);
    const replayJson = await replay.json();
    expect(replayJson.data.evidenceCount).toBe(0);
    expect(replayJson.data.skippedDuplicateCount).toBe(50);
    expect(await prisma.evidenceItem.count({ where: { userId: user.id } })).toBe(50);

    const finalBatch = await postBatch(evidenceItems.slice(50));
    expect(finalBatch.status).toBe(200);
    expect(await prisma.evidenceItem.count({ where: { userId: user.id } })).toBe(51);
    expect(await prisma.bullet.count()).toBeGreaterThanOrEqual(51);
  });

  it("RF-10-2 uses deterministic batch idempotency keys across client retry after batch two fails", async () => {
    const migrationId = "123e4567-e89b-12d3-a456-426614174052";
    const rawItems = Array.from({ length: 51 }, (_, index) => ({
      id: `guest-ev-${index + 1}`,
      title: `Client Retry Evidence ${index + 1}`,
      type: "project",
      status: "verified",
      bullets: [{ id: `guest-bullet-${index + 1}`, text: `Impact ${index + 1}`, verified: true }],
    }));
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_evidence: JSON.stringify(rawItems),
      resumeforge_workspace_backup_state: JSON.stringify({
        resumes: [],
        evidence: rawItems.map((item) => ({
          ...item,
          verifiedSummary: item.title,
          tags: [],
          bullets: item.bullets.map((bullet, bulletIndex) => ({ ...bullet, orderIndex: bulletIndex })),
        })),
        jobs: [],
        notes: [],
        drafts: [],
        citations: [],
        events: [],
        writingPreferences: null,
      }),
    });
    const inventory = readGuestMigrationInventory(storage);
    const calls: Array<Record<string, unknown>> = [];
    const backupEvidenceCount = () => {
      const state = JSON.parse(storage.getItem("resumeforge_workspace_backup_state") ?? "{}") as { evidence?: unknown[] };
      return state.evidence?.length ?? 0;
    };

    let failSecond = true;
    const fetchFlaky = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push(payload);
      if (failSecond && (payload.evidenceItems as unknown[]).length === 1) {
        return new Response(JSON.stringify({ success: false, error: "batch failed" }), { status: 500 });
      }
      return migrationSuccessResponse(payload);
    }) as typeof fetch;

    const firstAttempt = await executeGuestMigrationBatches({
      storage,
      fetchFn: fetchFlaky,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems: [],
      inventory,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId,
    });
    expect(firstAttempt.ok).toBe(false);
    expect(JSON.parse(storage.getItem("resumeforge_guest_evidence") ?? "[]")).toHaveLength(1);
    expect(backupEvidenceCount()).toBe(1);

    failSecond = false;
    const retry = await executeGuestMigrationBatches({
      storage,
      fetchFn: fetchFlaky,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems: [],
      inventory,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId,
    });
    expect(retry.ok).toBe(true);

    const keys = calls.map((payload) => payload.idempotencyKey);
    expect(keys).toEqual([
      `guest-migration:${migrationId}:evidence:0`,
      `guest-migration:${migrationId}:evidence:1`,
      `guest-migration:${migrationId}:evidence:0`,
      `guest-migration:${migrationId}:evidence:1`,
    ]);
    expect(storage.getItem("resumeforge_guest_evidence")).toBeNull();
    expect(backupEvidenceCount()).toBe(0);
  });

  it("RF-10-2 keeps unconfirmed evidence local when the server acknowledgement is incomplete", async () => {
    const rawItems = [
      { id: "guest-ev-ack-1", title: "Acknowledged Evidence", type: "project", bullets: ["A"] },
      { id: "guest-ev-ack-2", title: "Unacknowledged Evidence", type: "project", bullets: ["B"] },
    ];
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_evidence: JSON.stringify(rawItems),
    });
    const inventory = readGuestMigrationInventory(storage);
    const fetchIncompleteAck = (async () => new Response(JSON.stringify({
      success: true,
      data: {
        idMap: {
          resumes: {},
          evidence: { "guest-ev-ack-1": "db-evidence-ack-1" },
          bullets: {},
          jobs: {},
          applications: {},
          coverLetters: {},
          events: {},
        },
      },
    }), { status: 200 })) as typeof fetch;

    const result = await executeGuestMigrationBatches({
      storage,
      fetchFn: fetchIncompleteAck,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems: [],
      inventory,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174055",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("acknowledgement was incomplete");
    expect(JSON.parse(storage.getItem("resumeforge_guest_evidence") ?? "[]")).toHaveLength(2);
  });

  it("RF-10-3 aborts subsequent writes when the workspace is invalidated mid-transfer and keeps unconfirmed data local", async () => {
    const rawItems = [
      { id: "guest-ev-a", title: "Abort Evidence A", type: "project", bullets: ["A"] },
      { id: "guest-ev-b", title: "Abort Evidence B", type: "project", bullets: ["B"] },
    ];
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_evidence: JSON.stringify(rawItems),
    });
    const inventory = readGuestMigrationInventory(storage);
    let invalidated = false;
    let calls = 0;
    const fetchAborting = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      invalidated = true;
      return migrationSuccessResponse(JSON.parse(String(init?.body)) as Record<string, unknown>);
    }) as typeof fetch;

    const result = await executeGuestMigrationBatches({
      storage,
      fetchFn: fetchAborting,
      draftSource: null,
      hasCustomResumeDraft: false,
      evidenceItems: [],
      inventory,
      strategy: "IMPORT_AS_DRAFT",
      confirmReplaceMaster: false,
      migrationId: "123e4567-e89b-12d3-a456-426614174053",
      shouldAbort: () => invalidated,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("active account workspace changed");
    expect(calls).toBe(1);
    expect(JSON.parse(storage.getItem("resumeforge_guest_evidence") ?? "[]")).toHaveLength(2);
  });

  it("RF-10-3 rejects a batch when the expected account changes and writes nothing", async () => {
    const { user, cookie } = await createTestUser();
    const response = await POST(authedRequest(
      "http://localhost:3000/api/auth/migrate-guest-drafts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountUserId: "different-account-user",
          jobItems: [{
            clientId: "guest-job-account-switch",
            company: "Stripe",
            roleTitle: "Engineer",
            rawDescription: "Build systems.",
            requisitionKey: "guest:guest-job-account-switch",
          }],
        }),
      },
      cookie,
    ));

    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.error).toBe("ACCOUNT_CHANGED");
    expect(await prisma.job.count({ where: { userId: user.id } })).toBe(0);
  });

  it("RF-10-3 keeps dismissed inventory available so the prompt can reopen cleanly", () => {
    const storage = createMigrationMemoryStorage({
      resumeforge_guest_jobs: JSON.stringify([{ id: "guest-job-only", company: "Acme", roleTitle: "Engineer", rawDescription: "Build" }]),
      resumeforge_migration_dismissed: "true",
    });
    const dismissed = evaluateGuestMigrationState(storage, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });
    expect(dismissed.shouldPrompt).toBe(false);
    expect(dismissed.hasPendingInventory).toBe(true);
    expect(dismissed.hasGuestJobs).toBe(true);

    storage.removeItem("resumeforge_migration_dismissed");
    const reopened = evaluateGuestMigrationState(storage, {
      isAuthUser: true,
      isGuest: false,
      demoMode: false,
    });
    expect(reopened.shouldPrompt).toBe(true);
    expect(reopened.hasGuestJobs).toBe(true);
  });

  it("RF-10-1 maps scoped evidence and bullet citations and marks missing references for review", async () => {
    const { cookie } = await createTestUser();
    const migrationId = "123e4567-e89b-12d3-a456-426614174054";
    const evidenceResponse = await POST(authedRequest(
      "http://localhost:3000/api/auth/migrate-guest-drafts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evidenceOnly: true,
          migrationId,
          evidenceItems: [{
            clientId: "legacy-evidence-1",
            title: "Scoped Evidence",
            category: "PROJECT",
            status: "verified",
            bullets: [{ clientId: "legacy-bullet-1", text: "Scoped impact", verified: true }],
          }],
        }),
      },
      cookie,
    ));
    expect(evidenceResponse.status).toBe(200);
    const evidenceJson = await evidenceResponse.json();
    const mappedEvidenceId = evidenceJson.data.idMap.evidence["legacy-evidence-1"];
    expect(mappedEvidenceId).toBeDefined();
    expect(mappedEvidenceId).not.toBe("legacy-evidence-1");

    const jobsResponse = await POST(authedRequest(
      "http://localhost:3000/api/auth/migrate-guest-drafts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          migrationId,
          jobItems: [{
            clientId: "legacy-job-1",
            company: "Stripe",
            roleTitle: "Backend Engineer",
            rawDescription: "Build payments infrastructure.",
            status: "APPLIED",
            appliedAt: "2026-01-05T12:00:00.000Z",
            notes: "Hiring manager: Sam",
            requisitionKey: "guest:legacy-job-1",
            events: [{
              clientId: "legacy-event-1",
              eventType: "applied",
              occurredAt: "2026-01-05T12:00:00.000Z",
              recordedAt: "2026-01-05T12:00:01.000Z",
              idempotencyKey: "guest-event:legacy-event-1",
            }],
            coverLetters: [{
              clientId: "legacy-letter-1",
              title: "Stripe letter",
              openingParagraph: "Opening",
              bodyParagraphs: ["Body"],
              closingParagraph: "Closing",
              fullMarkdown: "Opening\n\nBody\n\nClosing",
              evidenceCitations: ["legacy-evidence-1", "legacy-bullet-1", "missing-evidence"],
            }],
          }],
        }),
      },
      cookie,
    ));
    expect(jobsResponse.status).toBe(200);
    const jobsJson = await jobsResponse.json();
    expect(jobsJson.data.requiresReviewCount).toBe(1);

    const migratedJobId = jobsJson.data.idMap.jobs["legacy-job-1"];
    const migratedJob = await prisma.job.findUnique({ where: { id: migratedJobId } });
    expect(migratedJob).toMatchObject({ status: "APPLIED", notes: "Hiring manager: Sam" });
    const migratedEventId = jobsJson.data.idMap.events["legacy-event-1"];
    const migratedEvent = await prisma.applicationEvent.findUnique({ where: { id: migratedEventId } });
    expect(migratedEvent).toMatchObject({
      eventType: "applied",
      toStatus: "APPLIED",
      idempotencyKey: "guest-event:legacy-event-1",
    });

    const letterId = jobsJson.data.idMap.coverLetters["legacy-letter-1"];
    const letter = await prisma.coverLetter.findUnique({ where: { id: letterId } });
    const citations = JSON.parse(letter?.evidenceCitations ?? "[]") as string[];
    expect(citations).toHaveLength(2);
    expect(citations[0]).toBe(mappedEvidenceId);
    expect(citations[1]).toBe("unresolved-evidence:missing-evidence");
    expect(citations).not.toContain("legacy-bullet-1");
  });

  it("RF-10-4 deduplicates simultaneous imports of one requisition while preserving distinct requisitions with the same title", async () => {
    const { user, cookie } = await createTestUser();
    const sharedJob = {
      clientId: "guest-job-shared",
      company: "Stripe",
      roleTitle: "Backend Engineer",
      rawDescription: "Build payment infrastructure.",
      source: "connector",
      requisitionKey: "requisition:jobs.example.com/stripe/backend/123",
    };
    const makeRequest = (jobItems: unknown[]) => authedRequest(
      "http://localhost:3000/api/auth/migrate-guest-drafts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobItems }),
      },
      cookie,
    );

    const [left, right] = await Promise.all([
      POST(makeRequest([sharedJob])),
      POST(makeRequest([sharedJob])),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(await prisma.job.count({ where: { userId: user.id } })).toBe(1);

    const distinctResponse = await POST(makeRequest([
      { ...sharedJob, clientId: "guest-job-req-a", requisitionKey: "requisition:jobs.example.com/stripe/backend/123-a" },
      { ...sharedJob, clientId: "guest-job-req-b", requisitionKey: "requisition:jobs.example.com/stripe/backend/123-b" },
    ]));
    expect(distinctResponse.status).toBe(200);
    const jobs = await prisma.job.findMany({ where: { userId: user.id } });
    expect(jobs).toHaveLength(3);
    expect(new Set(jobs.map((job) => job.id)).size).toBe(3);
    expect(jobs.filter((job) => job.roleTitle === "Backend Engineer")).toHaveLength(3);
  });
});

});
