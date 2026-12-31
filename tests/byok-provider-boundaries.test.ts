import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { POST as relay } from "@/app/api/ai/byok-proxy/route";
import { POST as testConnection } from "@/app/api/ai/test-connection/route";
import { callByokModel } from "@/lib/ai-provider";
import { sendChatCompletion, testProviderConnection, detectServerFallbackProviderConfig } from "@/lib/ai/gateway";
import { redactKeys, sanitizeError } from "@/lib/ai/redact";

const sdkMock = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({ GoogleGenAI: class { models = { generateContent: sdkMock }; } }));

vi.mock("@/lib/security/auth-request", async (load) => ({
  ...(await load<typeof import("@/lib/security/auth-request")>()),
  requireUserId: async () => "fixture-user",
  getRequestUserId: async () => "fixture-user",
}));

// Arbitrary shape deliberately unlike a real provider's keys. No network or account access.
const key = "placeholder.Value_73+Test";
const privateText = "private synthetic resume excerpt";
const target = "https://api.openai.com/v1/chat/completions";
const fetchMock = vi.fn<typeof fetch>();
function req(path: string, payload: unknown, headers: Record<string,string> = {}) {
  return new Request("http://localhost:3000" + path, {
    method: "POST", headers: { origin: "http://localhost:3000", host: "localhost:3000", ...headers },
    body: JSON.stringify(payload),
  });
}
function relayReq(url = target, provider = "openai") {
  return req("/api/ai/byok-proxy", {}, { "x-byok-target-url": url, "x-byok-provider": provider, "x-byok-auth": `Bearer ${key}` });
}
function errBody(status = 401, value = key) {
  return new Response(JSON.stringify({ error: { message: privateText + value } }), {
    status, statusText: value, headers: { "content-type": "application/json", "x-provider-debug": value },
  });
}

beforeEach(() => {
  fetchMock.mockReset().mockRejectedValue(new Error("Unexpected fixture call"));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("DEMO_MODE", "false");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("BYOK boundaries: arbitrary credential, user data and official destination", () => {
  it("removes exact values, textual auth headers and structured secret fields", () => {
    expect(redactKeys("Denied: " + key, [key])).toBe("Denied: [REDACTED_KEY]");
    expect(sanitizeError({ nested: { "x-goog-api-key": key, authorization: "opaque", apiKey: key } })).not.toContain(key);
    expect(redactKeys("x-api-key: " + key)).not.toContain(key);
    expect(sanitizeError(new Error(JSON.stringify({ headers: { "x-api-key":key } })))).not.toContain(key);
  });

  it.each([[target, "anthropic"], [target + "/extra", "openai"], [target + "?mode=extra", "openai"],
    [target + "#fragment", "openai"], ["https://api.openai.com:8443/v1/models", "openai"]])(
    "rejects unsupported destination or provider before dispatch (%s, %s)", async (url, provider) => {
      const r = await relay(relayReq(url, provider));
      expect(r.status).toBe(403);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([401,403,404,429,503])("returns only a local error for upstream HTTP %d", async status => {
    fetchMock.mockResolvedValueOnce(errBody(status));
    const r = await relay(relayReq());
    expect(r.status).toBe(status);
    expect(r.statusText).not.toContain(key);
    expect(r.headers.has("x-provider-debug")).toBe(false);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = await r.text();
    expect(body).toContain("PROVIDER_");
    expect(body).not.toContain(key);
    expect(body).not.toContain(privateText);
  });

  it("discards error payloads on nominal HTTP success and short-circuits oversized success replies", async () => {
    const cancel = vi.fn();
    fetchMock.mockResolvedValueOnce(errBody(200)).mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), {
      headers: { "content-length": "9000000" },
    }));
    const err = await relay(relayReq());
    expect(err.status).toBe(502);
    expect(await err.text()).not.toContain(key);
    const large = await relay(relayReq());
    expect(large.status).toBe(502);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("bounds a chunked response with no content length and cancels the source", async () => {
    const cancel = vi.fn();
    const chunk = new Uint8Array(1024 * 1024);
    fetchMock.mockResolvedValueOnce(new Response(new ReadableStream({ pull(c) { c.enqueue(chunk); }, cancel })));
    const r = await relay(relayReq());
    expect(r.status).toBe(502);
    expect((await r.json()).error.code).toBe("UPSTREAM_RESPONSE_TOO_LARGE");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("preserves a successful split SSE frame, maps the error frame and stops there", async () => {
    const wire = new TextEncoder();
    const stream = new ReadableStream({ start(c) {
      for (const s of ['data: {"choices":[{"delta":{"content":"hi"}}]}\r\n', '\r\nevent: error\ndata: ',
        JSON.stringify({ error: { message: privateText + key } }) + '\n\n', 'data: {"extra":"must not forward"}\n\n']) c.enqueue(wire.encode(s));
      c.close();
    }});
    fetchMock.mockResolvedValueOnce(new Response(stream, { headers: { "content-type": "text/event-stream" } }));
    const r = await relay(relayReq());
    const result = await r.text();
    expect(result).toContain('"content":"hi"');
    expect(result).toContain("PROVIDER_STREAM_ERROR");
    expect(result).not.toContain(key);
    expect(result).not.toContain(privateText);
    expect(result).not.toContain("must not forward");
  });

  it.each(["openai","anthropic","gemini","custom","groq","ollama"] as const)(
    "maps connection and chat errors at gateway entry for %s", async provider => {
      fetchMock.mockImplementation(async () => errBody());
      const cfg = { provider, apiKey: key, baseUrl: "https://fixture.example/v1" };
      const r = await testProviderConnection(cfg);
      expect(r.success).toBe(false);
      expect(r.message).toMatch(/rejected.*401/);
      await expect(sendChatCompletion(cfg, [{ role: "user", content: "hi" }], [])).rejects.toThrow(/rejected.*401/);
      expect(JSON.stringify(r)).not.toContain(key);
      expect(JSON.stringify(r)).not.toContain(privateText);
    }
  );

  it("omits credential-shaped or echoed Gemini suggestions; still returns legitimate models", async () => {
    const customKey = "synthetic-arbitrary-name";
    fetchMock.mockResolvedValueOnce(Response.json({ models: [{name: "models/" + customKey}, {name: "models/fixture-model"}] }));
    const r = await testConnection(req("/api/ai/test-connection", { provider: "gemini", apiKey: customKey, model: "missing" }));
    const json = await r.json();
    expect(json.availableModels).toEqual(["fixture-model"]);
    expect(JSON.stringify(json)).not.toContain(customKey);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("does not reflect invalid request fields on the connection route", async () => {
    const r = await testConnection(req("/api/ai/test-connection", { provider: key, apiKey: key }));
    expect(r.status).toBe(400);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).not.toContain(key);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("defaults caller keys to the official origin, and server keys only to the configured endpoint", async () => {
    vi.stubEnv("OPENAI_BASE_URL","https://configured.example/tenant-a");
    vi.stubEnv("OPENAI_API_KEY","synthetic-server-key");
    fetchMock.mockImplementation(async () => Response.json({ data: [] }));
    await testProviderConnection({ provider: "openai", apiKey: key });
    await testProviderConnection({ provider: "openai" });
    for (const baseUrl of ["https://api.openai.com", "https://configured.example/tenant-b"]) {
      expect((await testProviderConnection({ provider: "openai", baseUrl })).success).toBe(false);
    }
    const urls = fetchMock.mock.calls.map(([u]) => u);
    expect(urls).toEqual(["https://api.openai.com/v1/models", "https://configured.example/tenant-a/v1/models"]);
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer " + key);
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get("authorization")).toBe("Bearer synthetic-server-key");
  });

  it("preserves a genuine dev-local server fallback, never treating caller input as one", async () => {
    vi.stubEnv("OPENAI_BASE_URL", "http://localhost:8111");
    vi.stubEnv("OPENAI_API_KEY","synthetic-server-key");
    fetchMock.mockImplementation(async () => Response.json({ data: [] }));
    const cfg = detectServerFallbackProviderConfig()!;
    expect((await testProviderConnection(cfg)).success).toBe(true);
    expect((await testProviderConnection({ ...cfg })).success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("browser client discards a raw custom endpoint error and does not follow redirects", async () => {
    fetchMock.mockResolvedValueOnce(errBody(401));
    await expect(callByokModel({ provider: "custom", apiKey: key, baseUrl: "https://fixture.example", prompt:"hi" }))
      .rejects.toThrow(/^Unauthorized: the provider rejected the API key\. \(HTTP 401\)$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "error", credentials: "omit", cache: "no-store" });
  });

  it("normalizes a direct Gemini SDK exception and preserves the AbortError contract", async () => {
    sdkMock.mockRejectedValueOnce(Object.assign(new Error(key + privateText), { status: 429 }));
    const request = () => callByokModel({ provider: "gemini", apiKey: key, prompt: "hi" });
    await expect(request()).rejects.toThrow(/^The provider is rate-limited or out of quota\. \(HTTP 429\)$/);
    sdkMock.mockRejectedValueOnce(new DOMException(key + privateText, "AbortError"));
    await expect(request()).rejects.toMatchObject({ name: "AbortError", message: "The provider request was cancelled." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects remote plaintext or URL credentials before using the explicit key", async () => {
    for (const baseUrl of ["http://remote.example", "https://fixture.example?q=fixture", "https://name@fixture.example"]) {
      await expect(callByokModel({ provider: "custom", apiKey: key, baseUrl, prompt:"hi" })).rejects.toThrow(/base URL/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
