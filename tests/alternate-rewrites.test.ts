import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyPatchProposals } from "@/lib/ai/patch-application";
import { getSessionCookieName } from "@/lib/security/session";

const mocks = vi.hoisted(() => ({
  generatePatches: vi.fn(),
  generateAlternate: vi.fn(),
  capture: vi.fn(),
  createBatch: vi.fn(),
  appendAlternate: vi.fn(),
  auth: vi.fn(),
  master: vi.fn(),
  evidence: vi.fn(),
}));

vi.mock("@/lib/security/auth-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/auth-request")>()),
  requireUserId: mocks.auth,
}));
vi.mock("@/lib/ai/gateway", () => ({
  generatePatchProposals: mocks.generatePatches,
  generateAlternatePatchProposal: mocks.generateAlternate,
  resolveServerProviderConfig: (config: unknown) => config,
}));
vi.mock("@/lib/db/resumes", () => ({
  getMasterResume: mocks.master,
}));
vi.mock("@/lib/db/evidence", () => ({
  getEvidenceItems: mocks.evidence,
}));
vi.mock("@/lib/ai/patch-batches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/patch-batches")>();
  return {
    ...actual,
    captureProposalContext: mocks.capture,
    createProposalBatch: mocks.createBatch,
    appendAlternateProposalToBatch: mocks.appendAlternate,
  };
});

import { POST as generatePatchesPost } from "@/app/api/ai/generate-patches/route";
import { POST as generateAlternatePost } from "@/app/api/ai/generate-alternate-patch/route";
import { PatchBatchError } from "@/lib/ai/patch-batches";

const BATCH_ID = "11111111-1111-4111-8111-111111111111";
const REVISION_TOKEN = "a".repeat(64);

const MASTER_SOURCE = [
  "== Experience",
  "- Built backend APIs in Python.",
  "- Maintained PostgreSQL backups.",
].join("\n");

const VERIFIED_EVIDENCE = [
  {
    id: "ev-1",
    userId: "user-rf34",
    type: "experience",
    title: "Backend APIs",
    organization: "Northwind",
    dates: "2025",
    verifiedSummary: "Built Python backend APIs with PostgreSQL caching.",
    tags: ["Python", "PostgreSQL"],
    status: "verified",
    bullets: [
      {
        id: "b-1",
        evidenceId: "ev-1",
        text: "Built Python backend APIs with PostgreSQL caching.",
        technologies: ["Python", "PostgreSQL"],
        verified: true,
      },
    ],
  },
];

const BASE_REQ = {
  providerConfig: { provider: "openai", model: "gpt-4.1", apiKey: "synthetic" },
  jobId: "job-1",
  jobRequirements: {
    roleTitle: "Backend Engineer",
    requiredSkills: ["Python", "PostgreSQL"],
    preferredSkills: [],
    domainTerms: [],
  },
};

function makeRequest(url: string, body: unknown, session = "sess-rf34") {
  return new NextRequest(url, {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      origin: "http://localhost",
      cookie: `${getSessionCookieName()}=${session}`,
    },
  });
}

describe("RF-34 · Compare alternate rewrites", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue("user-rf34");
    mocks.master.mockResolvedValue({ id: "master-1", typstSource: MASTER_SOURCE });
    mocks.evidence.mockResolvedValue(VERIFIED_EVIDENCE);
    mocks.capture.mockResolvedValue({
      master: { id: "master-1", typstSource: MASTER_SOURCE },
      job: { id: "job-1" },
      masterFingerprint: "m-hash-1",
      jobFingerprint: "j-hash-1",
      evidenceFingerprint: "e-hash-1",
      evidence: VERIFIED_EVIDENCE,
    });
  });

  it("RF-34-1 · normal batch makes zero alternate calls and double-click coalesces to one alternate call for the selected bullet only", async () => {
    mocks.generatePatches.mockResolvedValue({
      success: true,
      rawJson: JSON.stringify({
        patches: [
          {
            id: "p-1",
            operation: "MODIFY_BULLET",
            targetSection: "Experience",
            before: "- Built backend APIs in Python.",
            after: "- Built Python backend APIs with PostgreSQL caching.",
            evidenceIds: ["ev-1"],
            rationale: "Highlight Python and PostgreSQL.",
            confidence: 0.9,
          },
        ],
        gaps: [],
      }),
    });
    mocks.createBatch.mockResolvedValue({
      batch: {
        batchId: BATCH_ID,
        revisionToken: REVISION_TOKEN,
        baseTypstSource: MASTER_SOURCE,
        jobId: "job-1",
      },
      verified: [
        {
          id: "p-1-server",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Built Python backend APIs with PostgreSQL caching.",
          evidenceIds: ["ev-1"],
          rationale: "Highlight Python and PostgreSQL.",
          confidence: 0.9,
        },
      ],
      gaps: [],
    });

    const batchRes = await generatePatchesPost(
      makeRequest("http://localhost/api/ai/generate-patches", BASE_REQ)
    );
    expect(batchRes.status).toBe(200);
    expect(mocks.generateAlternate).not.toHaveBeenCalled();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.generateAlternate.mockImplementation(async () => {
      await gate;
      return {
        success: true,
        rawJson: JSON.stringify({
          patch: {
            id: "alt-1",
            operation: "MODIFY_BULLET",
            targetSection: "Experience",
            before: "- Built backend APIs in Python.",
            after: "- Engineered Python backend APIs backed by PostgreSQL caching.",
            evidenceIds: ["ev-1"],
            rationale: "Alternative framing.",
            confidence: 0.88,
          },
        }),
      };
    });
    mocks.appendAlternate.mockResolvedValue({
      batch: {
        batchId: BATCH_ID,
        revisionToken: "b".repeat(64),
        baseTypstSource: MASTER_SOURCE,
        jobId: "job-1",
      },
      alternate: {
        id: "alt-1-server",
        alternateOf: "p-1-server",
        operation: "MODIFY_BULLET",
        targetSection: "Experience",
        before: "- Built backend APIs in Python.",
        after: "- Engineered Python backend APIs backed by PostgreSQL caching.",
        evidenceIds: ["ev-1"],
        rationale: "Alternative framing.",
        confidence: 0.88,
      },
    });

    const altBody = {
      ...BASE_REQ,
      batchId: BATCH_ID,
      revisionToken: REVISION_TOKEN,
      patch: {
        id: "p-1-server",
        operation: "MODIFY_BULLET" as const,
        targetSection: "Experience",
        before: "- Built backend APIs in Python.",
        after: "- Built Python backend APIs with PostgreSQL caching.",
        evidenceIds: ["ev-1"],
      },
    };

    const clickOne = generateAlternatePost(
      makeRequest("http://localhost/api/ai/generate-alternate-patch", altBody)
    );
    const clickTwo = generateAlternatePost(
      makeRequest("http://localhost/api/ai/generate-alternate-patch", altBody)
    );
    await new Promise((resolve) => setImmediate(resolve));
    release();

    const [resOne, resTwo] = await Promise.all([clickOne, clickTwo]);
    expect(mocks.generateAlternate).toHaveBeenCalledTimes(1);
    expect(resOne.status).toBe(200);
    expect(resTwo.status).toBe(200);
    expect(resOne.headers.get("x-rf-coalesced")).toBeNull();
    expect(resTwo.headers.get("x-rf-coalesced")).toBe("1");
  });

  it("RF-34-2 · applies only the selected alternate to one bullet and rejects applying both original and alternate", () => {
    const primary = {
      id: "p-1",
      operation: "MODIFY_BULLET" as const,
      targetSection: "Experience",
      before: "- Built backend APIs in Python.",
      after: "- Built Python backend APIs with PostgreSQL caching.",
      evidenceIds: ["ev-1"],
      rationale: "Primary",
      confidence: 0.9,
    };
    const alternate = {
      ...primary,
      id: "alt-1",
      alternateOf: "p-1",
      after: "- Engineered Python backend APIs backed by PostgreSQL caching.",
      rationale: "Alternate",
    };

    const applied = applyPatchProposals(MASTER_SOURCE, [alternate]);
    expect(applied.appliedIds).toEqual(["alt-1"]);
    expect(applied.typstSource).toContain(alternate.after);
    expect(applied.typstSource).toContain("- Maintained PostgreSQL backups.");

    expect(() => applyPatchProposals(MASTER_SOURCE, [primary, alternate])).toThrow(
      /Only one rewrite per bullet can be applied/
    );
  });

  it("RF-34-3 · blocks stale edits when original changes in flight and rejects invalid alternate citations identically", async () => {
    mocks.capture.mockResolvedValue({
      master: { id: "master-1", typstSource: "== Experience\n- Completely rewritten bullet." },
      job: { id: "job-1" },
      masterFingerprint: "m-hash-edited",
      jobFingerprint: "j-hash-1",
      evidenceFingerprint: "e-hash-1",
      evidence: VERIFIED_EVIDENCE,
    });

    const staleRes = await generateAlternatePost(
      makeRequest("http://localhost/api/ai/generate-alternate-patch", {
        ...BASE_REQ,
        batchId: BATCH_ID,
        revisionToken: REVISION_TOKEN,
        patch: {
          id: "p-1",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Built Python backend APIs with PostgreSQL caching.",
          evidenceIds: ["ev-1"],
        },
      })
    );
    expect(staleRes.status).toBe(409);
    expect(mocks.generateAlternate).not.toHaveBeenCalled();

    // Restore original master before provider call, then simulate master edit before appendAlternate
    mocks.capture.mockResolvedValue({
      master: { id: "master-1", typstSource: MASTER_SOURCE },
      job: { id: "job-1" },
      masterFingerprint: "m-hash-1",
      jobFingerprint: "j-hash-1",
      evidenceFingerprint: "e-hash-1",
      evidence: VERIFIED_EVIDENCE,
    });
    mocks.generateAlternate.mockResolvedValue({
      success: true,
      rawJson: JSON.stringify({
        patch: {
          id: "alt-1",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Engineered Python backend APIs backed by PostgreSQL caching.",
          evidenceIds: ["ev-1"],
          rationale: "Alternate",
          confidence: 0.9,
        },
      }),
    });
    mocks.appendAlternate.mockRejectedValueOnce(
      new PatchBatchError("stale_resume_or_job", "Source changed while alternate was generated.", {
        httpStatus: 409,
      })
    );

    const editedInFlightRes = await generateAlternatePost(
      makeRequest("http://localhost/api/ai/generate-alternate-patch", {
        ...BASE_REQ,
        batchId: BATCH_ID,
        revisionToken: REVISION_TOKEN,
        patch: {
          id: "p-1",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Built Python backend APIs with PostgreSQL caching.",
          evidenceIds: ["ev-1"],
        },
      })
    );
    expect(editedInFlightRes.status).toBe(409);

    // Invalid citation on alternate fails with 422 evidence_unavailable and never persists
    mocks.generateAlternate.mockResolvedValueOnce({
      success: true,
      rawJson: JSON.stringify({
        patch: {
          id: "alt-invalid",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Engineered Python backend APIs backed by PostgreSQL caching.",
          evidenceIds: ["nonexistent-evidence"],
          rationale: "Hallucinated citation",
          confidence: 0.9,
        },
      }),
    });

    const invalidCitationRes = await generateAlternatePost(
      makeRequest("http://localhost/api/ai/generate-alternate-patch", {
        ...BASE_REQ,
        batchId: BATCH_ID,
        revisionToken: REVISION_TOKEN,
        patch: {
          id: "p-1",
          operation: "MODIFY_BULLET",
          targetSection: "Experience",
          before: "- Built backend APIs in Python.",
          after: "- Built Python backend APIs with PostgreSQL caching.",
          evidenceIds: ["ev-1"],
        },
      })
    );
    expect(invalidCitationRes.status).toBe(422);
    const invalidJson = await invalidCitationRes.json();
    expect(invalidJson.errorCategory).toBe("evidence_unavailable");
    expect(mocks.appendAlternate).toHaveBeenCalledTimes(1);
  });
});
