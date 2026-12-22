import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());
const generateDossier = vi.hoisted(() => vi.fn());
const requireUserId = vi.hoisted(() => vi.fn(async () => "user-1"));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    companyDossier: { findUnique, upsert },
  },
}));

vi.mock("@/lib/company-dossier", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/company-dossier")>();
  return {
    ...actual,
    generateDossier: (...args: Parameters<typeof actual.generateDossier>) =>
      generateDossier.getMockImplementation()
        ? generateDossier(...args)
        : actual.generateDossier(...args),
  };
});

vi.mock("@/lib/security/auth-request", () => ({
  requireUserId,
}));

import { POST as generateRoute } from "@/app/api/companies/[slug]/dossier/generate/route";

function post(body: unknown, slug = "acme") {
  return generateRoute(
    new Request(`http://localhost/api/companies/${slug}/dossier/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as never,
    { params: Promise.resolve({ slug }) }
  );
}

describe("dossier generate guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateDossier.mockReset();
    requireUserId.mockResolvedValue("user-1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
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

  it("labels fallback as 'seed' source and skips global persistence when offline or LLM not used", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "none",
      llmUsed: false,
      source: "seed",
    });

    const res = await post({
      companyName: "Acme",
      jobTitle: "Engineer",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.persisted).toBe(false);
    expect(body.dossier.source).toBe("seed");
    expect(upsert).not.toHaveBeenCalled();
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

  it("uses caller notes as generation context without persisting to the global dossier table", async () => {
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
      referenceNotes: "Engineering blog: remote-first async culture",
      processNotes: "Pair programming session on PR",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.persisted).toBe(false);
    expect(body.dossier.source).toBe("seed+llm");
    expect(body.dossier.referenceNotes).toBeUndefined();
    expect(body.dossier.processNotes).toBeUndefined();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("persists trusted server live-LLM output using canonical displayName", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Untrusted LLM Override Name",
      interviewStyle: { format: "Practical / Systems" },
      engineeringCulture: { workLifeBalanceRating: 4.2 },
      recentSignals: "Verified signal",
      llmUsed: true,
      source: "llm",
    });
    let capturedCreate: { displayName: string; source: string } | undefined;
    upsert.mockImplementation(
      async ({ create }: { create: { displayName: string; source: string } }) => {
        capturedCreate = create;
        return { companySlug: "acme", ...create };
      }
    );

    const res = await post({ companyName: "Acme" }, "acme");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.persisted).toBeUndefined();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(capturedCreate?.displayName).toBe("acme");
    expect(capturedCreate?.source).toBe("llm");
  });

  it("returns a role-specific live dossier without writing to the shared cache", async () => {
    findUnique.mockResolvedValue(null);
    generateDossier.mockResolvedValue({
      companyName: "Acme",
      interviewStyle: {},
      engineeringCulture: {},
      recentSignals: "Reliability engineering interview",
      llmUsed: true,
      source: "llm",
    });

    const response = await post({ companyName: "Acme", jobTitle: "Site Reliability Engineer" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      found: true,
      persisted: false,
      dossier: { source: "llm", recentSignals: "Reliability engineering interview" },
    });
    expect(generateDossier).toHaveBeenCalledWith(expect.objectContaining({
      jobTitle: "Site Reliability Engineer",
    }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it("does not persist caller-supplied standard providerConfig even on live LLM success", async () => {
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
      providerConfig: { provider: "openai", apiKey: "sk-user-byok-key", model: "gpt-4o" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.persisted).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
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
      llmUsed: true,
      source: "llm",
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

describe("dossier generate guard (unmocked generateDossier regressions)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateDossier.mockReset();
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("CUSTOM_OPENAI_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("blocks global cache poisoning and 24h cooldown lockout when User A sends caller companyName and processNotes without server LLM keys", async () => {
    const store = new Map<string, Record<string, unknown>>();
    findUnique.mockImplementation(async ({ where }: { where: { companySlug: string } }) => {
      return store.get(where.companySlug) ?? null;
    });
    upsert.mockImplementation(
      async ({ where, create }: { where: { companySlug: string }; create: Record<string, unknown> }) => {
        store.set(where.companySlug, create);
        return create;
      }
    );

    // User A attempts to poison the shared cache for canary-corp
    requireUserId.mockResolvedValueOnce("user-a");
    const resA = await post(
      {
        companyName: "CANARY_DISPLAY_NAME",
        processNotes: "CANARY_POISON_MARKER_12345",
      },
      "canary-corp"
    );
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.found).toBe(true);
    expect(bodyA.persisted).toBe(false);
    expect(bodyA.dossier.recentSignals).not.toContain("CANARY_POISON_MARKER_12345");
    expect(upsert).not.toHaveBeenCalled();
    expect(store.has("canary-corp")).toBe(false);

    // User B requests the same slug and must NOT hit a 24-hour cooldown or receive User A's payload
    requireUserId.mockResolvedValueOnce("user-b");
    const resB = await post({ companyName: "Legitimate Corp" }, "canary-corp");
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();
    expect(bodyB.cooldown).toBeUndefined();
    expect(bodyB.persisted).toBe(false);
    expect(bodyB.dossier.displayName).toBe("Legitimate Corp");
    expect(bodyB.dossier.displayName).not.toBe("CANARY_DISPLAY_NAME");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("returns persisted: false and does not upsert when caller supplies an invalid standard-provider apiKey", async () => {
    findUnique.mockResolvedValue(null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "Incorrect API key provided" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const res = await post(
      {
        companyName: "Canary Corp",
        processNotes: "CANARY_POISON_MARKER_12345",
        providerConfig: { provider: "openai", apiKey: "sk-invalid-test-key", model: "gpt-4o" },
      },
      "canary-corp"
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toBe(true);
    expect(body.persisted).toBe(false);
    expect(body.dossier.source).toBe("seed");
    expect(body.dossier.recentSignals).not.toContain("CANARY_POISON_MARKER_12345");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("returns persisted: false and does not upsert when no server LLM keys are configured even without caller overrides", async () => {
    findUnique.mockResolvedValue(null);

    const res = await post({}, "canary-corp");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.found).toBe(true);
    expect(body.persisted).toBe(false);
    expect(body.dossier.source).toBe("seed");
    expect(upsert).not.toHaveBeenCalled();
  });
});
