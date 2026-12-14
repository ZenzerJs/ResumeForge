import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as normal } from "@/app/api/ai/generate-patches/route";
import { POST as demo } from "@/app/api/demo/generate-patches/route";

const capture = vi.hoisted(() => vi.fn());
const writeBatch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/patch-batches", () => ({
  captureProposalContext: capture,
  createProposalBatch: writeBatch,
  PatchBatchError: class extends Error {},
}));
vi.mock("@/lib/db/resumes", () => ({ getMasterResume: async () => ({ id: "master" }) }));
vi.mock("@/lib/db/evidence", () => ({ getEvidenceItems: vi.fn() }));
vi.mock("@/lib/security/auth-request", () => ({ requireUserId: async () => "owner" }));
vi.mock("@/lib/demo-mode", () => ({ isDemoMode: () => true }));
vi.mock("@/lib/security/session", () => ({ originAllowed: () => true }));

const contact = "candidate@example.org";
const marker = "test-credential-marker";
const evidence = {
  id: "ev-1", type: "work", title: "Engineer", organization: null, dates: null,
  status: "verified", verifiedSummary: `Built services ${contact}`, tags: ["Go"],
  bullets: [{ id: "bullet-1", verified: true, text: "Built Go APIs", technologies: ["Go"] }],
};
const source = `= Resume ${contact} ${marker}\n` + "x".repeat(24_000) + "hidden-tail";
const payload = {
  providerConfig: { provider: "openai", apiKey: marker },
  jobId: "job",
  jobRequirements: { requiredSkills: ["Go"], preferredSkills: [], domainTerms: [], company: contact },
  tailorFeedback: { overviewCommentary: `Improve Go ${contact}`, nextStepsAdvice: ["Ask 212-555-0100"] },
};
const preview = { mode: "preview", removeContact: true };
function request(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST", headers: { origin: "http://localhost" }, body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe.each([normal, demo])("patch review %#", (post) => {
  const input = post === demo ? { ...payload, masterTypst: source, evidenceItems: [evidence] } : payload;

  it("reviews only selected content and sends the same masked data after confirmation", async () => {
    const provider = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"patches":[],"gaps":[]}' } }],
    })));
    const context = {
      master: { typstSource: source },
      evidence: [
        { ...evidence, bullets: [...evidence.bullets, { verified: false, text: "unverified-marker" }] },
        { ...evidence, status: "draft", title: "draft-only" },
      ],
    };
    capture.mockResolvedValue(context);
    const { providerConfig, ...fields } = input;
    const previewBody = { ...fields, previewProvider: providerConfig };
    expect((await post(request(previewBody))).status).toBe(400);
    const response = await post(request({ ...previewBody, review: preview }));
    expect(response.status).toBe(200);
    const { sections, digest } = await response.json();
    expect(sections).toHaveLength(4);
    expect(sections[0].value).toHaveLength(24_000);
    const reviewed = JSON.stringify(sections);
    expect(reviewed).toContain("Built Go APIs");
    expect(reviewed).toContain("Improve Go");
    expect(reviewed).not.toMatch(/candidate@example|212-555|test-credential|hidden-tail|unverified-marker|draft-only|INSTRUCTIONS/);
    const review = { ...preview, mode: "send", digest };
    expect((await post(request({ ...input, review: { ...preview, removeContact: "yes" } }))).status).toBe(400);
    expect((await post(request({ ...input, review: { ...review, removeContact: false } }))).status).toBe(409);
    if (post === normal) capture.mockResolvedValueOnce({ ...context, master: { typstSource: "changed" } });
    expect((await post(request({ ...input, masterTypst: "changed", review }))).status).toBe(409);
    expect(provider).not.toHaveBeenCalled();
    expect(writeBatch).not.toHaveBeenCalled();

    expect((await post(request({ ...input, review }))).status).toBe(200);
    expect(provider).toHaveBeenCalledOnce();
    const { messages } = JSON.parse(String(provider.mock.calls[0][1]?.body));
    const sent = messages.map((m: { content: string }) => m.content).join("\n");
    for (const { value } of sections) expect(sent).toContain(value);
    expect(sent).not.toMatch(/candidate@example|212-555|test-credential|hidden-tail|unverified-marker|draft-only/);
  });

  it("rejects an invented metric before creating a batch and reports uncovered skills", async () => {
    capture.mockResolvedValue({ master: { typstSource: source }, evidence: [{ ...evidence, userId: "owner" }] });
    const content = JSON.stringify({
      patches: [{
        id: "invented", operation: "MODIFY_BULLET", targetSection: "Projects",
        before: "Built Go APIs", after: "Improved latency by 35%.",
        evidenceIds: [evidence.id], citations: [{ evidenceId: evidence.id, bulletId: "bullet-1" }],
        confidence: 1, rationale: "More specific",
        claimReview: { kind: "quote", sources: [{ id: evidence.id, text: "Improved latency by 35%." }] },
      }],
      gaps: [],
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ choices: [{ message: { content } }] }));
    const response = await post(request({
      ...input, jobRequirements: { ...input.jobRequirements, requiredSkills: ["Go", "Kubernetes"] },
    }));
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.verified).toEqual([]);
    expect(data.rejected[0].reason).toContain("35%");
    expect(data.gaps).toMatchObject([{ requirement: "Kubernetes" }]);
    expect(writeBatch).not.toHaveBeenCalled();
  });

  it("hides provider error details and preserves numeric status", async () => {
    capture.mockResolvedValue({ master: { typstSource: source }, evidence: [evidence] });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(contact, { status: 403 }));
    const response = await post(request(input));
    expect(response.status).toBe(502);
    const result = await response.json();
    expect(result.providerStatus).toBe(403);
    expect(result.error).not.toContain(contact);
  });
});

it("enforces the demo body limit on actual preview bytes", async () => {
  const provider = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected request"));
  const response = await demo(request({ ...payload, review: preview, padding: "é".repeat(256 * 1024) }));
  expect(response.status).toBe(413);
  expect(provider).not.toHaveBeenCalled();
});
