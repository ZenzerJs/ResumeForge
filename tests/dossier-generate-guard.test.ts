import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());
const generateDossier = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({
  prisma: {
    companyDossier: { findUnique, upsert },
  },
}));

vi.mock("@/lib/company-dossier", () => ({
  generateDossier,
}));

vi.mock("@/lib/security/auth-request", () => ({
  requireUserId: vi.fn(async () => "user-1"),
}));

import { POST as generateRoute } from "@/app/api/companies/[slug]/dossier/generate/route";

function post(body: unknown) {
  return generateRoute(
    new Request("http://localhost/api/companies/acme/dossier/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
    { params: Promise.resolve({ slug: "acme" }) }
  );
}

describe("dossier generate guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("runs custom/baseUrl providerConfig without persisting to the global dossier table", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "none",
      llmUsed: true,
      source: "llm",
    });

    const res = await post({
      companyName: "Acme",
      jobTitle: "Engineer",
      providerConfig: { provider: "custom", baseUrl: "https://evil.example", apiKey: "stolen" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.persisted).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
    expect(generateDossier).toHaveBeenCalledWith({
      companyName: "Acme",
      jobTitle: "Engineer",
      referenceNotes: undefined,
      processNotes: undefined,
      providerConfig: { provider: "custom", baseUrl: "https://evil.example", apiKey: "stolen" },
    });
  });

  it("labels fallback as 'seed' source when offline or LLM not used", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "none",
      llmUsed: false,
      source: "offline",
    });
    let capturedSource: string | undefined;
    upsert.mockImplementation(async ({ create }: { create: { source: string; displayName: string } }) => {
      capturedSource = create.source;
      return {
        companySlug: "acme",
        ...create,
      };
    });

    const res = await post({
      companyName: "Acme",
      jobTitle: "Engineer",
    });
    expect(res.status).toBe(200);
    expect(capturedSource).toBe("seed");
  });

  it("rejects an oversized company name", async () => {
    const res = await post({ companyName: "A".repeat(121) });
    expect(res.status).toBe(400);
    expect(generateDossier).not.toHaveBeenCalled();
  });

  it("returns the saved dossier during the cooldown instead of regenerating", async () => {
    const existing = {
      companySlug: "acme",
      displayName: "Acme",
      lastUpdated: new Date(),
      referenceNotes: null,
      processNotes: null,
    };
    findUnique.mockResolvedValue(existing);
    const res = await post({ companyName: "Poisoned Name" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cooldown).toBe(true);
    expect(body.dossier.displayName).toBe("Acme");
    expect(generateDossier).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("rejects oversized referenceNotes or processNotes with 400", async () => {
    const res = await post({ companyName: "Acme", referenceNotes: "x".repeat(4001) });
    expect(res.status).toBe(400);
    expect(generateDossier).not.toHaveBeenCalled();
  });

  it("uses caller notes as generation context without writing them into the global dossier row", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "none",
      llmUsed: true,
      source: "llm",
    });
    let capturedCreate: Record<string, unknown> | undefined;
    upsert.mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
      capturedCreate = create;
      return {
        companySlug: "acme",
        ...create,
      };
    });

    const res = await post({
      companyName: "Acme",
      referenceNotes: "Engineering blog: remote-first async culture",
      processNotes: "Pair programming session on PR",
    });
    expect(res.status).toBe(200);
    expect(capturedCreate?.source).toBe("seed+llm");
    expect(capturedCreate?.referenceNotes).toBeUndefined();
    expect(capturedCreate?.processNotes).toBeUndefined();
  });

  it("recovers cleanly from P2002 unique constraint race condition", async () => {
    findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ companySlug: "acme", displayName: "Acme Race Winner" });
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "none",
      llmUsed: false,
      source: "offline",
    });
    upsert.mockRejectedValueOnce({ code: "P2002" });

    const res = await post({ companyName: "Acme" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toBe(true);
    expect(body.dossier.displayName).toBe("Acme Race Winner");
  });

  it("redacts unexpected errors to a generic 500 message without leaking keys or internals", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockResolvedValue(null);
    generateDossier.mockRejectedValue(
      new Error("Upstream failure with sk-proj-supersecret1234567890abcd on 10.0.0.5")
    );

    const res = await post({ companyName: "Acme" });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Failed to synthesize company dossier");
    expect(JSON.stringify(body)).not.toContain("sk-proj-");
    expect(JSON.stringify(body)).not.toContain("10.0.0.5");

    expect(consoleSpy).toHaveBeenCalled();
    expect(consoleSpy.mock.calls[0].join(" ")).not.toContain("sk-proj-supersecret");
    consoleSpy.mockRestore();
  });
});
