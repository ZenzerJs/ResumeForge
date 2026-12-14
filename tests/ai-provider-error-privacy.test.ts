import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as extract } from "@/app/api/ai/extract-evidence/route";
import { POST as review } from "@/app/api/ai/qualitative-review/route";
import { persistDraftEvidenceFromExtract } from "@/lib/ai/evidence-persist";
import { extractEvidenceFromMaster, generateQualitativeReview } from "@/lib/ai/gateway";
import { evaluateAtsScore } from "@/lib/ats-evaluator/evaluator";
import { prepareReview, reviewDestination, reviewScores } from "@/lib/ai/request-preview";

vi.mock("@/lib/security/auth-request", () => ({ requireUserId: async () => "synthetic-user" }));
vi.mock("@/lib/ai/evidence-persist", () => ({ persistDraftEvidenceFromExtract: vi.fn() }));

const marker = "rf31-opaque-credential-marker";
const providerConfig = { provider: "openai" as const, apiKey: marker };
const typstContent = "= Synthetic resume";
const jobRequirements = { requiredSkills: ["Go"], preferredSkills: [], domainTerms: [] };
const reviewInput = {
  providerConfig, typstContent, jobRequirements,
  deterministicResult: evaluateAtsScore(typstContent, jobRequirements, "Backend"),
};

function request(body: unknown) {
  return new NextRequest("http://localhost/api/ai", {
    method: "POST",
    headers: { origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("RF-31-1 reviewed data at the provider boundary", () => {
  const source = "= ResumeMarker\nuser\\@example.org +1 (555) 123-4567\n2021-2024\n" + marker;
  const config = { ...providerConfig, baseUrl: reviewDestination(providerConfig).baseUrl };

  it.each([true, false])("sends the displayed fields with contact removal %s", async (remove) => {
    const outgoing = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({}, { status: 401 })
    );
    const scores = reviewScores({ ...reviewInput.deterministicResult, gaps: ["HiddenMarker"] });
    const input = {
      typstContent: source, rawDescription: "PostingMarker",
      jobRequirements: { ...jobRequirements, roleTitle: "RoleMarker analyst@example.org" },
      deterministicResult: scores,
    };
    const reviewed = prepareReview(input, config, remove, !remove);
    const evidence = prepareReview({ typstSource: source }, config, remove, false);
    await review(request({ ...reviewed, providerConfig: config }));
    await extract(request({ ...evidence, providerConfig: config }));
    expect(outgoing).toHaveBeenCalledTimes(2);
    expect(scores.gaps).toEqual([]);
    expect(input.typstContent).toBe(source);
    expect(input.rawDescription).toBe("PostingMarker");
    for (const [index, [url, init]] of outgoing.mock.calls.entries()) {
      expect(String(url)).toMatch(/^https:\/\/api\.openai\.com\//);
      const prompt = JSON.parse(String(init?.body)).messages.at(-1).content;
      expect(prompt).toContain("ResumeMarker");
      expect(prompt).toContain("2021-2024");
      expect(prompt).not.toContain(marker);
      expect(prompt).not.toContain("HiddenMarker");
      expect(prompt.includes("RoleMarker")).toBe(index === 0);
      expect(prompt.includes("PostingMarker")).toBe(index === 0 && !remove);
      expect(prompt.includes("analyst@example.org")).toBe(index === 0 && !remove);
      expect(prompt.includes("example.org")).toBe(!remove);
      expect(prompt.includes("123-4567")).toBe(!remove);
      expect(prompt.includes("[email removed]")).toBe(remove);
    }
  });

  it("shows only the origin and rejects ambiguous provider destinations", () => {
    expect(reviewDestination({ provider: "ollama" })).toMatchObject({ local: true });
    expect(reviewDestination({ provider: "custom", baseUrl: "https://example.org/path" }))
      .toMatchObject({ local: false, origin: "https://example.org" });
    for (const baseUrl of ["", "https://user@example.org", "https://example.org/?token=x", "file:///test"]) {
      expect(() => reviewDestination({ provider: "custom", baseUrl })).toThrow();
    }
  });
});

describe("RF-31-3 provider error privacy", () => {
  it("keeps only safe status guidance through the OpenAI adapter, gateway and routes", async () => {
    const logs = (["log", "error", "warn", "info", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {})
    );
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ error: { message: `Private upstream detail ${marker}` } }, { status: 401 })
    );

    const extraction = await extract(request({ providerConfig, typstSource: typstContent }));
    const qualitative = await review(request(reviewInput));
    expect(extraction.status).toBe(500);
    expect(qualitative.status).toBe(502);
    const failures = [
      await extraction.json(),
      await qualitative.json(),
      await extractEvidenceFromMaster(providerConfig, typstContent),
      await generateQualitativeReview(reviewInput),
    ];
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const failure of failures) {
      expect(failure).toMatchObject({ success: false, providerStatus: 401, error: expect.stringContaining("API key") });
      expect(JSON.stringify(failure)).not.toContain(marker);
      expect(JSON.stringify(failure)).not.toContain("Private upstream detail");
    }
    expect(persistDraftEvidenceFromExtract).not.toHaveBeenCalled();
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it.each(["transport exception", "malformed output", "invalid schema", "error envelope"])("does not echo %s", async (kind) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      if (kind === "transport exception") throw new Error(marker);
      const payload = kind === "error envelope"
        ? { error: marker, overviewCommentary: marker, items: [], skippedSections: [marker] }
        : { items: [{ type: marker }], bulletFeedbacks: [{ bulletText: "Synthetic bullet", verdict: marker }] };
      const content = kind === "malformed output" ? marker : JSON.stringify(payload);
      return Response.json({ choices: [{ message: { content } }] });
    });

    const extraction = await extract(request({ providerConfig, typstSource: typstContent }));
    const qualitative = await review(request(reviewInput));
    expect(extraction.status).toBe(kind === "transport exception" ? 500 : 422);
    expect(qualitative.status).toBe(502);
    for (const response of [extraction, qualitative]) {
      const failure = await response.json();
      expect(failure).toEqual({
        success: false, error: expect.any(String),
        ...(response === qualitative && kind !== "transport exception" ? { failureKind: "validation" } : {}),
      });
      expect(JSON.stringify(failure)).not.toContain(marker);
    }
    expect(persistDraftEvidenceFromExtract).not.toHaveBeenCalled();
  });
});
