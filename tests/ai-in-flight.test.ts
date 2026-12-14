import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST as review } from "@/app/api/ai/qualitative-review/route";
import { POST as patches } from "@/app/api/ai/generate-patches/route";
import { getSessionCookieName } from "@/lib/security/session";
import { recordTokenUsage } from "@/lib/ai/token-usage";

const mocks = vi.hoisted(() => ({
  review: vi.fn(), patches: vi.fn(), capture: vi.fn(), save: vi.fn(),
  auth: vi.fn(), demo: vi.fn(),
}));
vi.mock("@/lib/security/auth-request", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/security/auth-request")>(),
  requireUserId: mocks.auth,
}));
vi.mock("@/lib/demo-mode", () => ({ isDemoMode: mocks.demo }));
vi.mock("@/lib/ai/gateway", () => ({
  generateQualitativeReview: mocks.review, generatePatchProposals: mocks.patches,
}));
vi.mock("@/lib/db/resumes", () => ({ getMasterResume: async () => ({ id: "master" }) }));
vi.mock("@/lib/db/evidence", () => ({ getEvidenceItems: vi.fn() }));
vi.mock("@/lib/ai/patch-batches", () => ({
  captureProposalContext: mocks.capture, createProposalBatch: mocks.save,
  PatchBatchError: class extends Error {},
}));

const providerConfig = { provider: "openai", model: "one", apiKey: "synthetic" };
const jobRequirements = { roleTitle: "Developer", requiredSkills: ["Go"], preferredSkills: [], domainTerms: [] };
const input = {
  providerConfig, jobRequirements, evidenceRevision: "r1",
  rawDescription: "First job", typstContent: "= Source",
  deterministicResult: {
    overallScore: 10, baseHealth: {}, requiredMatch: {}, preferredMatch: {},
    roleEvidence: {}, skillEvaluations: [], gaps: [], selectedProfile: "Backend",
  },
};

function request(body: unknown, session = "first") {
  return new NextRequest("http://localhost/api/ai", {
    method: "POST", body: JSON.stringify(body),
    headers: { origin: "http://localhost", cookie: getSessionCookieName() + "=" + session },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue("owner");
  mocks.demo.mockReturnValue(false);
});

it("shares only overlapping reviews with identical authorization and prompt inputs", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  mocks.review.mockImplementation(async () => {
    await gate;
    recordTokenUsage(21, 0);
    return { success: false, providerStatus: 429 };
  });
  const calls = [
    review(request(input)), review(request(input)), review(request(input, "second")),
    review(request({ ...input, evidenceRevision: "r2" })),
    review(request({ ...input, rawDescription: "Updated job" })),
    review(request({ ...input, typstContent: "= Revised" })),
    review(request({ ...input, jobRequirements: { ...jobRequirements, roleTitle: "Lead" } })),
    ...[{ model: "two" }, { apiKey: "different" }, { provider: "custom" }, { baseUrl: "https://example.org" }]
      .map(change => review(request({ ...input, providerConfig: { ...providerConfig, ...change } }))),
  ];
  mocks.auth.mockResolvedValueOnce("another-viewer");
  calls.push(review(request(input)));
  await new Promise(resolve => setImmediate(resolve));
  release();
  const replies = await Promise.all(calls);
  expect(mocks.auth).toHaveBeenCalledTimes(calls.length);
  expect(mocks.review).toHaveBeenCalledTimes(calls.length - 1);
  expect(mocks.review.mock.calls[0][0]).not.toHaveProperty("evidenceRevision");
  expect(replies.filter(reply => reply.headers.get("x-rf-coalesced") === "1")).toHaveLength(1);
  for (const { headers } of replies) {
    const shared = headers.has("x-rf-coalesced");
    expect(headers.get("x-rf-input-tokens")).toBe(shared ? null : "21");
    expect(headers.get("x-rf-output-tokens")).toBe(shared ? null : "0");
  }
  for (const reply of replies) expect(await reply.json()).toMatchObject({ providerStatus: 429 });
  await review(request(input));
  expect(mocks.review).toHaveBeenCalledTimes(calls.length);
});

it("releases a failed call before the next retry", async () => {
  mocks.review.mockRejectedValueOnce(new Error("provider unavailable"))
    .mockResolvedValueOnce({ success: false, providerStatus: 503 });
  expect((await review(request(input))).status).toBe(500);
  expect((await review(request(input))).status).toBe(502);
  expect(mocks.review).toHaveBeenCalledTimes(2);
});

it("keeps demo calls independent", async () => {
  mocks.demo.mockReturnValue(true);
  mocks.review.mockResolvedValue({ success: false });
  await Promise.all([review(request(input)), review(request(input))]);
  expect(mocks.review).toHaveBeenCalledTimes(2);
  expect(mocks.auth).not.toHaveBeenCalled();
});

it("rechecks approvals and revisions on every send and persists a matching batch once", async () => {
  const context = {
    master: { typstSource: "Built APIs" }, job: { id: "job" },
    masterFingerprint: "source", jobFingerprint: "posting", evidenceFingerprint: "e1",
    evidence: [{
      id: "ev", userId: "owner", type: "work", title: "Engineer", status: "verified",
      verifiedSummary: "Built Go APIs", tags: ["Go"], bullets: [],
    }],
  };
  mocks.capture.mockResolvedValue(context);
  mocks.patches.mockResolvedValue({
    success: true,
    rawJson: JSON.stringify({
      patches: [{
        id: "patch", operation: "MODIFY_BULLET", targetSection: "Projects",
        before: "Built APIs", after: "Built Go APIs", evidenceIds: ["ev"],
        citations: [{ evidenceId: "ev" }], confidence: 1, rationale: "Be specific",
      }], gaps: [],
    }),
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  mocks.save.mockImplementation(async () => {
    await gate;
    return { batch: { batchId: "saved" } };
  });
  const body = { jobId: "job", jobRequirements, providerConfig };
  const preview = await patches(request({ ...body, review: { mode: "preview", removeContact: true } }));
  const { digest } = await preview.json();
  const approved = { ...body, review: { mode: "send", removeContact: true, digest } };
  const first = patches(request(approved));
  await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  const duplicate = patches(request(approved));
  const stale = await patches(request({ ...approved, review: { ...approved.review, digest: "stale" } }));
  expect(stale.status).toBe(409);
  expect(mocks.capture).toHaveBeenCalledTimes(4);
  expect(mocks.patches).toHaveBeenCalledOnce();
  mocks.capture.mockResolvedValue({ ...context, evidenceFingerprint: "e2" });
  const changed = patches(request(approved));
  await new Promise(resolve => setImmediate(resolve));
  release();
  const results = await Promise.all([first, duplicate, changed]);
  expect(results.map(result => result.headers.get("x-rf-coalesced"))).toEqual([null, "1", null]);
  expect(mocks.patches).toHaveBeenCalledTimes(2);
  expect(mocks.save).toHaveBeenCalledTimes(2);
  for (const result of results) expect((await result.json()).data.batch.batchId).toBe("saved");
  await patches(request(approved));
  expect(mocks.save).toHaveBeenCalledTimes(3);
});
