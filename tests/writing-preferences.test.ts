import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSyntheticWritingExample,
  buildWritingPreferencesInstruction,
  clearDocumentWritingOverride,
  DEFAULT_WRITING_PREFERENCES,
  parseWritingPreferences,
  resetWorkspaceWritingPreferences,
  resolveWritingPreferences,
  saveDocumentWritingOverride,
  saveWorkspaceWritingPreferences,
  writingPreferencesVersion,
} from "@/lib/ai/writing-preferences";
import {
  buildPatchSystemPrompt,
  patchReviewSections,
  selectPatchData,
} from "@/lib/ai/prompt-template";
import { buildCoverLetterSystemPrompt } from "@/lib/ai/cover-letter-prompt";
import { buildCoverLetterTemplate } from "@/lib/ai/cover-letter-template";
import { bindWorkspace } from "@/lib/workspace-storage";
import { getSessionCookieName } from "@/lib/security/session";

const mocks = vi.hoisted(() => ({
  patches: vi.fn(),
  capture: vi.fn(),
  save: vi.fn(),
  auth: vi.fn(),
  demo: vi.fn(),
  evidence: vi.fn(),
  master: vi.fn(),
}));

vi.mock("@/lib/security/auth-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/auth-request")>()),
  requireUserId: mocks.auth,
}));
vi.mock("@/lib/demo-mode", () => ({ isDemoMode: mocks.demo }));
vi.mock("@/lib/ai/gateway", () => ({
  generatePatchProposals: mocks.patches,
  generateCoverLetter: vi.fn(),
  resolveServerProviderConfig: (config: unknown) => config,
}));
vi.mock("@/lib/db/resumes", () => ({
  getMasterResume: mocks.master,
}));
vi.mock("@/lib/db/evidence", () => ({
  getEvidenceItems: mocks.evidence,
}));
vi.mock("@/lib/ai/patch-batches", () => ({
  captureProposalContext: mocks.capture,
  createProposalBatch: mocks.save,
  PatchBatchError: class extends Error {},
}));

import { POST as generatePatchesPost } from "@/app/api/ai/generate-patches/route";

function createStorageMock() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function patchRequest(body: unknown, session = "sess-rf32") {
  return new NextRequest("http://localhost/api/ai/generate-patches", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      origin: "http://localhost",
      cookie: `${getSessionCookieName()}=${session}`,
    },
  });
}

describe("RF-32 · Personal writing preferences", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const browser = Object.assign(new EventTarget(), {
      localStorage: createStorageMock(),
      sessionStorage: createStorageMock(),
    });
    vi.stubGlobal("window", browser);
    bindWorkspace("account:rf32-user");

    mocks.auth.mockResolvedValue("rf32-user");
    mocks.demo.mockReturnValue(false);
    mocks.master.mockResolvedValue({
      id: "R1",
      typstSource: "- Built PostgreSQL APIs",
    });
    mocks.evidence.mockResolvedValue([
      {
        id: "ev-1",
        userId: "rf32-user",
        type: "project",
        title: "API",
        organization: null,
        dates: null,
        verifiedSummary: "Built PostgreSQL APIs with 42% lower p95 latency.",
        tags: ["PostgreSQL"],
        status: "verified",
        bullets: [
          {
            id: "b-1",
            evidenceId: "ev-1",
            text: "Built PostgreSQL APIs with 42% lower p95 latency.",
            technologies: ["PostgreSQL"],
            verified: true,
          },
        ],
      },
    ]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("RF-32-1 · switches spelling and length while preserving product names, quantities, and citation IDs, and coerces invalid enums safely", () => {
    expect(parseWritingPreferences(null)).toEqual(DEFAULT_WRITING_PREFERENCES);
    expect(parseWritingPreferences("invalid")).toEqual(DEFAULT_WRITING_PREFERENCES);
    expect(
      parseWritingPreferences({
        spelling: "pirate",
        bulletLength: 42,
        tone: "aggressive",
      })
    ).toEqual(DEFAULT_WRITING_PREFERENCES);
    expect(
      parseWritingPreferences({
        spelling: "uk",
        bulletLength: "unknown",
        tone: "formal",
      })
    ).toEqual({
      spelling: "uk",
      bulletLength: "balanced",
      tone: "formal",
    });

    const ukConcise = buildSyntheticWritingExample({
      spelling: "uk",
      bulletLength: "concise",
      tone: "direct",
    });
    const caDetailed = buildSyntheticWritingExample({
      spelling: "ca",
      bulletLength: "detailed",
      tone: "formal",
    });

    expect(ukConcise.after.toLowerCase()).toContain("optimised");
    expect(ukConcise.after).toContain("behaviour");
    expect(caDetailed.after).toContain("Centralised");
    expect(caDetailed.after.length).toBeGreaterThan(ukConcise.after.length);

    for (const example of [ukConcise, caDetailed]) {
      expect(example.after).toContain("PostgreSQL");
      expect(example.after).toContain("42%");
      expect(example.after).toContain("180 ms");
      expect(example.after).toContain("ev-sample-1");
    }

    const patchPrompt = buildPatchSystemPrompt(undefined, {
      spelling: "uk",
      bulletLength: "concise",
      tone: "formal",
    });
    expect(patchPrompt).toContain("wp:v1:uk:concise:formal");
    expect(patchPrompt).toContain("UK English spelling");
    expect(patchPrompt).toContain("NEVER alter quoted evidence excerpts");

    const letterPrompt = buildCoverLetterSystemPrompt({
      spelling: "ca",
      bulletLength: "detailed",
      tone: "conversational",
    });
    expect(letterPrompt).toContain("wp:v1:ca:detailed:conversational");
    expect(letterPrompt).toContain("Canadian English spelling");
  });

  it("RF-32-2 · isolates R2 document overrides from R1/workspace defaults and separates RF-06 request identities", async () => {
    saveWorkspaceWritingPreferences({
      spelling: "us",
      bulletLength: "balanced",
      tone: "direct",
    });
    saveDocumentWritingOverride("variant:R2", {
      spelling: "uk",
      bulletLength: "concise",
      tone: "formal",
    });

    const r1 = resolveWritingPreferences("resume:R1");
    const r2 = resolveWritingPreferences("variant:R2");
    const defaultResolved = resolveWritingPreferences();

    expect(r1.source).toBe("workspace");
    expect(r1.version).toBe("wp:v1:us:balanced:direct");
    expect(defaultResolved.source).toBe("workspace");
    expect(defaultResolved.version).toBe("wp:v1:us:balanced:direct");

    expect(r2.source).toBe("document");
    expect(r2.version).toBe("wp:v1:uk:concise:formal");

    const selectedR2 = selectPatchData({
      providerConfig: { provider: "openai", model: "gpt-4.1", apiKey: "synthetic" },
      masterTypst: "- Built PostgreSQL APIs",
      jobRequirements: { requiredSkills: ["PostgreSQL"], preferredSkills: [], domainTerms: [] },
      evidenceItems: [],
      writingPreferences: r2.preferences,
    });
    expect(patchReviewSections(selectedR2)).toContainEqual({
      title: "Writing preferences",
      value: "Spelling: UK English · Length: Concise · Tone: Formal (wp:v1:uk:concise:formal)",
    });

    clearDocumentWritingOverride("variant:R2");
    expect(resolveWritingPreferences("variant:R2").source).toBe("workspace");
    expect(resolveWritingPreferences("variant:R2").version).toBe("wp:v1:us:balanced:direct");

    // Verify RF-06 in-flight request identity separates different writingPreferencesVersion values
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.patches.mockImplementation(async (input: { writingPreferences?: unknown }) => {
      await gate;
      return {
        success: true,
        rawJson: JSON.stringify({
          patches: [
            {
              id: `p-${writingPreferencesVersion(parseWritingPreferences(input.writingPreferences))}`,
              operation: "MODIFY_BULLET",
              targetSection: "Experience",
              before: "- Built PostgreSQL APIs",
              after: "- Built PostgreSQL APIs with 42% lower p95 latency.",
              evidenceIds: ["ev-1"],
              citations: [{ evidenceId: "ev-1" }],
              confidence: 1,
              rationale: "Match PostgreSQL requirement",
            },
          ],
          gaps: [],
        }),
      };
    });

    const baseBody = {
      providerConfig: { provider: "openai", model: "gpt-4.1", apiKey: "synthetic" },
      jobRequirements: {
        roleTitle: "Backend Engineer",
        requiredSkills: ["PostgreSQL"],
        preferredSkills: [],
        domainTerms: [],
      },
    };

    const callR1First = generatePatchesPost(
      patchRequest({ ...baseBody, writingPreferences: r1.preferences })
    );
    const callR1Duplicate = generatePatchesPost(
      patchRequest({ ...baseBody, writingPreferences: r1.preferences })
    );
    const callR2 = generatePatchesPost(
      patchRequest({ ...baseBody, writingPreferences: r2.preferences })
    );

    await new Promise((resolve) => setImmediate(resolve));
    release();

    const [res1, res1Dup, res2] = await Promise.all([callR1First, callR1Duplicate, callR2]);
    expect(mocks.patches).toHaveBeenCalledTimes(2);
    expect(res1.headers.get("x-rf-coalesced")).toBeNull();
    expect(res1Dup.headers.get("x-rf-coalesced")).toBe("1");
    expect(res2.headers.get("x-rf-coalesced")).toBeNull();

    const json1 = await res1.json();
    const json2 = await res2.json();
    expect(json1.data.verified[0].id).toBe("p-wp:v1:us:balanced:direct");
    expect(json2.data.verified[0].id).toBe("p-wp:v1:uk:concise:formal");
  });

  it("RF-32-3 · keeps saved/no-key template summaries verbatim when preferences change or reset", () => {
    saveWorkspaceWritingPreferences({
      spelling: "uk",
      bulletLength: "concise",
      tone: "formal",
    });

    const summary = "I optimized PostgreSQL query behavior and reduced p95 latency by 42% (180 ms).";
    const beforeReset = buildCoverLetterTemplate({
      company: "Northwind",
      roleTitle: "Backend Engineer",
      candidateName: "Alex Chen",
      requirements: { requiredSkills: ["PostgreSQL"] },
      evidence: [
        {
          id: "ev-1",
          title: "Database Optimization",
          status: "verified",
          verifiedSummary: summary,
        },
      ],
    });

    resetWorkspaceWritingPreferences();

    const afterReset = buildCoverLetterTemplate({
      company: "Northwind",
      roleTitle: "Backend Engineer",
      candidateName: "Alex Chen",
      requirements: { requiredSkills: ["PostgreSQL"] },
      evidence: [
        {
          id: "ev-1",
          title: "Database Optimization",
          status: "verified",
          verifiedSummary: summary,
        },
      ],
    });

    expect(beforeReset?.bodyParagraphs).toEqual([summary]);
    expect(afterReset?.bodyParagraphs).toEqual([summary]);
    expect(resolveWritingPreferences()).toEqual({
      preferences: DEFAULT_WRITING_PREFERENCES,
      source: "default",
      version: "wp:v1:us:balanced:direct",
    });
  });
});
