import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as preview } from "@/app/api/ai/generate-cover-letter/route";
import { POST as demo } from "@/app/api/demo/generate-cover-letter/route";
import { POST as save } from "@/app/api/cover-letters/generate/route";

const createCoverLetter = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/cover-letters", () => ({ createCoverLetter }));
vi.mock("@/lib/security/auth-request", () => ({ requireUserId: async () => "owner" }));
vi.mock("@/lib/demo-mode", () => ({ isDemoMode: () => true }));
vi.mock("@/lib/security/session", () => ({ originAllowed: () => true }));
vi.mock("@/lib/db/resumes", () => ({ getMasterResume: async () => null }));
vi.mock("@/lib/db/evidence", () => ({ getEvidenceItems: async () => evidenceItems }));
vi.mock("@/lib/prisma", () => ({ prisma: { job: { findFirst: async () => job } } }));

const marker = "private-request-marker";
const job = { id: "job", rawDescription: "Build services for a software team." };
const evidenceItems = [{
  id: "E1", title: "Service", type: "project", organization: null, dates: null,
  status: "verified", verifiedSummary: "Built a service.", tags: [], bullets: [],
}];
const letter = {
  title: "Application", openingParagraph: "Please consider my application for this role.",
  bodyParagraphs: ["I built a service for a software team."],
  closingParagraph: "Thank you for considering my application.",
  fullMarkdown: "Dear team,\n\nPlease consider my application for this role. I built a service for a software team. Thank you for considering my application.",
  evidenceCitations: ["E1"],
};
function request(configured = true) {
  return new NextRequest("http://localhost/api", {
    method: "POST", headers: { origin: "http://localhost" },
    body: JSON.stringify({
      jobId: job.id, rawDescription: job.rawDescription, evidenceItems,
      providerConfig: configured ? { provider: "openai", apiKey: marker } : undefined,
    }),
  });
}
function completion(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe.each([preview, demo, save])("RF-36-1 cover letter route %#", (post) => {
  it.each([
    ["timeout", () => { throw new DOMException(marker, "TimeoutError"); }, "connectivity", 502],
    ["quota", () => Response.json({ error: { message: marker } }, { status: 429 }), "rate_limit", 429],
    ["credentials", () => new Response(marker, { status: 401 }), "configuration", 502],
    ["outage", () => new Response(marker, { status: 503 }), "service", 502],
    ["malformed JSON", () => completion(marker), "validation", 422],
    ["error envelope", () => completion(JSON.stringify({ ...letter, error: marker })), "validation", 422],
    ["missing body", () => completion(JSON.stringify({ ...letter, bodyParagraphs: [] })), "validation", 422],
    ["invalid citations", () => completion(JSON.stringify({ ...letter, evidenceCitations: ["E1", marker] })), "citations", 422],
  ] as const)("handles %s once without exposing upstream content or writing", async (_, respond, failureKind, status) => {
    const provider = vi.spyOn(globalThis, "fetch").mockImplementation(async () => respond());
    const response = await post(request());
    const body = await response.json();
    expect(response.status).toBe(status);
    expect(body).toMatchObject({ success: false, failureKind, error: expect.any(String) });
    if (status === 429) expect(body.providerStatus).toBe(429);
    expect(JSON.stringify(body)).not.toContain(marker);
    expect(provider).toHaveBeenCalledOnce();
    expect(createCoverLetter).not.toHaveBeenCalled();
  });

  it("stops before dispatch when unconfigured", async () => {
    const provider = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error(marker));
    expect(await (await post(request(false))).json()).toMatchObject({ success: false, failureKind: "configuration" });
    expect(provider).not.toHaveBeenCalled();
    expect(createCoverLetter).not.toHaveBeenCalled();
  });
});

it("persists one validated draft on explicit generation", async () => {
  const provider = vi.spyOn(globalThis, "fetch").mockResolvedValue(completion(JSON.stringify(letter)));
  createCoverLetter.mockResolvedValueOnce({ id: "draft" });
  expect(await (await save(request())).json()).toEqual({ success: true, data: { id: "draft" } });
  expect(provider).toHaveBeenCalledOnce();
  expect(createCoverLetter).toHaveBeenCalledOnce();
  expect(createCoverLetter).toHaveBeenCalledWith(expect.objectContaining({ status: "DRAFT", evidenceCitations: ["E1"] }));
});
