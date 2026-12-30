import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  saveKey,
  getKey,
  removeKey,
  getActiveConfig,
  resolveClientProviderConfig,
  markProviderConnectionStatus,
  lockForLogout,
  prepareClientProviderUse,
  BYOK_UPDATED_EVENT,
  __resetByokVaultForTests,
} from "@/lib/byok-vault";
import { callByokModel } from "@/lib/ai-provider";

function createMockIndexedDb(options?: { failWriteTx?: boolean }) {
  const stores: Record<string, Map<string, unknown>> = {
    keys: new Map(),
    secrets: new Map(),
  };
  let keyPutCount = 0;

  interface MockIdbRequest<T> {
    result: T | undefined;
    error: unknown;
    onsuccess: ((event: { target: MockIdbRequest<T> }) => void) | null;
    onerror: ((event: { target: MockIdbRequest<T> }) => void) | null;
    onupgradeneeded?: ((event: { target: MockIdbRequest<T> }) => void) | null;
    onblocked?: ((event: { target: MockIdbRequest<T> }) => void) | null;
  }

  interface MockIdbTx {
    error: unknown;
    oncomplete: ((event: { target: MockIdbTx }) => void) | null;
    onerror: ((event: { target: MockIdbTx }) => void) | null;
    onabort: ((event: { target: MockIdbTx }) => void) | null;
    objectStore: (storeName: string) => {
      get: (key: string) => MockIdbRequest<unknown>;
      getAllKeys: () => MockIdbRequest<string[]>;
      put: (value: unknown, key?: string) => MockIdbRequest<string | undefined>;
      delete: (key: string) => MockIdbRequest<undefined>;
    };
  }

  function makeReq<T>(getter: () => T): MockIdbRequest<T> {
    const req: MockIdbRequest<T> = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      try {
        req.result = getter();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.error = err;
        req.onerror?.({ target: req });
      }
    });
    return req;
  }

  const fakeDb = {
    objectStoreNames: {
      contains: (name: string) => name === "keys" || name === "secrets",
    },
    createObjectStore: vi.fn(),
    close: vi.fn(),
    transaction: (_storeNames: string[], mode: string) => {
      const tx: MockIdbTx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (storeName: string) => ({
          get: (key: string) => makeReq(() => stores[storeName].get(key)),
          getAllKeys: () => makeReq(() => Array.from(stores[storeName].keys())),
          put: (value: unknown, key?: string) => {
            if (mode === "readwrite" && options?.failWriteTx) {
              throw new Error("Simulated IDB write failure");
            }
            const resolvedKey =
              key ?? (value as { provider?: string } | null | undefined)?.provider;
            if (storeName === "keys") keyPutCount += 1;
            stores[storeName].set(String(resolvedKey), value);
            return makeReq(() => resolvedKey);
          },
          delete: (key: string) => {
            stores[storeName].delete(String(key));
            return makeReq(() => undefined);
          },
        }),
      };
      setTimeout(() => {
        tx.oncomplete?.({ target: tx });
      }, 5);
      return tx;
    },
  };

  const idb = {
    open: vi.fn(() => {
      const req: MockIdbRequest<typeof fakeDb> = {
        result: fakeDb,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      });
      return req;
    }),
  };

  return { idb, stores, getKeyPutCount: () => keyPutCount };
}

describe("BYOK Vault & Router (WS6)", () => {
  const store: Record<string, string> = {};
  let account: string | null = "alice";
  function me() {
    return Response.json({ success: true, data: account ? { id: account } : null, guest: !account });
  }
  let mockIdb: ReturnType<typeof createMockIndexedDb>;

  beforeEach(() => {
    __resetByokVaultForTests();
    Object.keys(store).forEach((k) => delete store[k]);
    account = "alice";
    mockIdb = createMockIndexedDb();
    vi.stubGlobal("fetch", vi.fn(async () => me()));

    const mockStorage = {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, val: string) => {
        store[key] = String(val);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        Object.keys(store).forEach((k) => delete store[k]);
      },
      get length() {
        return Object.keys(store).length;
      },
      key: (idx: number) => Object.keys(store)[idx] ?? null,
    };

    vi.stubGlobal("window", { localStorage: mockStorage });
    vi.stubGlobal("localStorage", mockStorage);
    vi.stubGlobal("indexedDB", mockIdb.idb);
  });

  afterEach(() => {
    __resetByokVaultForTests();
    vi.unstubAllGlobals();
  });

  describe("Web Crypto AES-GCM IndexedDB Vault", () => {
    it("defaults to tab-only and only persists a non-extractable key + ciphertext with consent", async () => {
      await saveKey("openai", "fixture-tab");
      expect(mockIdb.stores.secrets.size).toBe(0);
      expect(await getKey("openai")).toBe("fixture-tab");
      __resetByokVaultForTests();
      expect(await getKey("openai")).toBeNull();
      await saveKey("openai", "fixture-durable", { remember: true });
      const row = [...mockIdb.stores.secrets.values()][0] as { key: CryptoKey; payload: string };
      expect(row.key.extractable).toBe(false);
      expect(row.payload).not.toContain("fixture-durable");
      expect(JSON.stringify(store)).not.toContain("fixture-durable");
      __resetByokVaultForTests();
      expect(await getKey("openai")).toBe("fixture-durable");
      await removeKey("openai");
      expect(await getKey("openai")).toBeNull();
      expect(mockIdb.stores.secrets.size).toBe(0);
    });

    it("locks on logout, expiry and account switch; never adopts old unscoped records", async () => {
      store.resumeforge_ai_settings = JSON.stringify({ apiKey: "fixture-legacy", provider: "openai" });
      store.rf_byok_key_openai = "old-ciphertext";
      expect(await getKey("openai")).toBeNull();
      expect(store.rf_byok_key_openai).toBe("old-ciphertext");
      expect(store.resumeforge_ai_settings).toContain("fixture-legacy");
      await saveKey("openai", "fixture-a", { remember: true });
      lockForLogout(true);
      expect(await getKey("openai")).toBeNull();
      account = null;
      lockForLogout(false);
      expect(await getKey("openai")).toBeNull();
      await saveKey("openai", "fixture-guest", { remember: true });
      account = "bob";
      expect(await getKey("openai")).toBeNull();
      await expect(saveKey("openai", "stale-draft", { expectedOwner: "account:alice" })).rejects.toThrow(/Session/);
      account = null;
      expect(await getKey("openai")).toBeNull();
      account = "alice";
      expect(await getKey("openai")).toBe("fixture-a");
    });

    it("does not interpret failed or contradictory auth as guest, or complete a lookup across a lock", async () => {
      account = null;
      await saveKey("gemini", "guest-fixture");
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ success: false, data: null, guest: true }));
      expect(await getKey("gemini")).toBeNull();
      vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
      expect(await getKey("gemini")).toBeNull();
      account = "alice";
      await saveKey("gemini", "fixture");
      let finish!: (value: Response) => void;
      vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const pending = getKey("gemini");
      lockForLogout(true); finish(me());
      expect(await pending).toBeNull();
    });

    it("denies reuse after endpoint or provider changes, including a call-time override", async () => {
      const original = "https://first.example/v1";
      await saveKey("openai", "fixture-origin", { baseUrl: original });
      expect(await getKey("openai", "https://FIRST.example:443/v1/")).toBe("fixture-origin");
      for (const other of ["https://other.example/v1", "https://first.example/v2", "http://first.example/v1", "https://first.example/v1?key=x"]) {
        expect(await getKey("openai", other)).toBeNull();
      }
      expect(await getKey("custom", original)).toBeNull();
      await expect(callByokModel({provider:"openai", baseUrl:"https://other.example/v1", prompt:"fixture"})).rejects.toThrow(/missing/);
      expect(vi.mocked(fetch).mock.calls.every(([url]) => url === "/api/auth/me")).toBe(true);
    });

    it("rechecks delayed AI work before dispatch and never substitutes a newer account or credential", async () => {
      await saveKey("gemini", "fixture-alice", {remember:true});
      const readA = await prepareClientProviderUse();
      expect(await readA!()).toMatchObject({apiKey:"fixture-alice"});
      account = "bob";
      await saveKey("gemini", "fixture-bob");
      await expect(readA!()).rejects.toThrow(/changed/);
      const readB = await prepareClientProviderUse();
      await removeKey("gemini");
      await expect(readB!()).rejects.toThrow(/changed/);
    });

    it("sets the proxy target to the same authorized endpoint as the retrieved credential", async () => {
      const baseUrl = "https://chosen.example/v1";
      await saveKey("openai", "fixture-bound", { baseUrl });
      const send = vi.mocked(fetch).mockImplementation(async url => url === "/api/auth/me" ? me() :
        Response.json({choices: [{message: {content:"ok"}}]}));
      await callByokModel({provider:"openai", baseUrl, prompt:"fixture"});
      const call = send.mock.calls.find(([url]) => url === "/api/ai/byok-proxy")!;
      expect(call[1]?.headers).toMatchObject({ "x-byok-target-url": baseUrl + "/chat/completions", "x-byok-auth": "Bearer fixture-bound" });
    });

    it("handles concurrent cold callers, interrupted logout recovery, and remote invalidation", async () => {
      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({provider:"openai"});
      store["resumeforge:byok-session-boundary"] = "logout:1:abandoned";
      expect((await Promise.all([getActiveConfig(), getActiveConfig()])).map(v => v.provider)).toEqual(["openai","openai"]);
      await saveKey("openai","tab-fixture");
      const slot = Object.keys(store).find(k => k.startsWith("resumeforge:byok-revision:"))!;
      store[slot] = "remote-replacement";
      expect(await getKey("openai")).toBeNull();
    });

    it("never persists a tab-only key without IndexedDB and reports a failed durable write", async () => {
      vi.stubGlobal("indexedDB", undefined);
      await saveKey("openai", "fixture");
      expect(await getKey("openai")).toBe("fixture");
      await expect(saveKey("openai", "fixture", {remember:true})).rejects.toThrow();
    });
    it("a blocked IndexedDB does not prevent fresh tab-only use or falsely confirm a durable deletion", async () => {
      vi.stubGlobal("indexedDB", {open: () => { throw new Error("blocked"); }});
      await saveKey("gemini", "tab-only");
      expect(await getKey("gemini")).toBe("tab-only");
      vi.stubGlobal("indexedDB", mockIdb.idb);
      await saveKey("gemini", "durable", {remember:true});
      vi.stubGlobal("indexedDB", {open: () => { throw new Error("blocked"); }});
      await expect(removeKey("gemini")).rejects.toThrow();
      await expect(saveKey("gemini", "replacement")).rejects.toThrow();
      expect(await getKey("gemini")).toBeNull();
      vi.stubGlobal("indexedDB", mockIdb.idb);
      await removeKey("gemini");
      expect(mockIdb.stores.secrets.size).toBe(0);
    });

    it("reports active config and hasKey accurately and truthfully", async () => {
      const defaultConfig = await getActiveConfig();
      expect(defaultConfig.provider).toBe("gemini");
      expect(defaultConfig.model).toBe("gemini-3.8-flash");
      expect(defaultConfig.hasKey).toBe(false);
      expect(defaultConfig.keyless).toBe(false);

      await saveKey("gemini", "AIzaSyTestKey");
      const configured = await getActiveConfig();
      expect(configured.hasKey).toBe(true);
      expect(configured.keyless).toBe(false);

      // Failed test/call clears active status for cloud provider
      markProviderConnectionStatus("gemini", false);
      const failedCloud = await getActiveConfig();
      expect(failedCloud.hasKey).toBe(false);
      expect(failedCloud.verified).toBe(false);

      // Saving a new key clears stale failure state
      await saveKey("gemini", "AQ.NewValidKey123456789012345");
      const replacedCloud = await getActiveConfig();
      expect(replacedCloud.hasKey).toBe(true);

      // Untested ollama/custom must not report hasKey: true
      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({ provider: "ollama" });
      const ollamaConfig = await getActiveConfig();
      expect(ollamaConfig.provider).toBe("ollama");
      expect(ollamaConfig.hasKey).toBe(false);
      expect(ollamaConfig.keyless).toBe(true);
      expect(ollamaConfig.verified).toBe(false);

      markProviderConnectionStatus("ollama", true);
      const verifiedOllama = await getActiveConfig();
      expect(verifiedOllama.hasKey).toBe(true);
      expect(verifiedOllama.keyless).toBe(false);
      expect(verifiedOllama.verified).toBe(true);

      markProviderConnectionStatus("ollama", false);
      const failedOllama = await getActiveConfig();
      expect(failedOllama.hasKey).toBe(false);
      expect(failedOllama.keyless).toBe(true);

      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({ provider: "custom", baseUrl: "https://custom.example/v1" });
      const customKeylessConfig = await getActiveConfig();
      expect(customKeylessConfig.provider).toBe("custom");
      expect(customKeylessConfig.hasKey).toBe(false);
      expect(customKeylessConfig.keyless).toBe(true);

      await saveKey("custom", "custom-bearer-token");
      const customKeyedUntested = await getActiveConfig();
      expect(customKeyedUntested.provider).toBe("custom");
      expect(customKeyedUntested.hasKey).toBe(false);
      expect(customKeyedUntested.keyless).toBe(true);

      markProviderConnectionStatus("custom", true);
      const customVerified = await getActiveConfig();
      expect(customVerified.hasKey).toBe(true);
      expect(customVerified.keyless).toBe(false);
      expect(customVerified.verified).toBe(true);
    });

    it("isolates baseUrl per provider and never passes ollama localhost URL to gemini or custom", async () => {
      await saveKey("gemini", "AQ.TestGeminiKey1234567890123");
      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({
        provider: "gemini",
        model: "gemini-2.5-flash",
        baseUrl: "http://localhost:11434",
        baseUrls: {
          ollama: "http://localhost:11434",
          openai: "https://proxy.example.com/v1",
        },
      });

      const geminiConfig = await resolveClientProviderConfig();
      expect(geminiConfig).toEqual({
        provider: "gemini",
        apiKey: "AQ.TestGeminiKey1234567890123",
        baseUrl: undefined,
        model: "gemini-2.5-flash",
      });

      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({
        provider: "custom",
        baseUrl: "http://localhost:11434",
      });
      const customConfig = await resolveClientProviderConfig();
      expect(customConfig?.baseUrl).toBeUndefined();

      await saveKey("openai", "sk-openai-test", {baseUrl: "https://proxy.example.com/v1"});
      store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({
        provider: "openai",
        baseUrls: {
          ollama: "http://localhost:11434",
          openai: "https://proxy.example.com/v1",
        },
      });
      const openaiConfig = await resolveClientProviderConfig();
      expect(openaiConfig?.baseUrl).toBe("https://proxy.example.com/v1");
    });

    it("dispatches resumeforge:byok-updated when connection status or keys change", async () => {
      const dispatchEvent = vi.fn();
      vi.stubGlobal("window", { localStorage: globalThis.localStorage, dispatchEvent });

      await saveKey("gemini", "AIzaSyEventTestKey");
      markProviderConnectionStatus("gemini", true);
      await removeKey("gemini");

      const eventNames = dispatchEvent.mock.calls.map((call) => call[0]?.type);
      expect(eventNames).toEqual([
        BYOK_UPDATED_EVENT,
        BYOK_UPDATED_EVENT,
        BYOK_UPDATED_EVENT,
      ]);
    });
  });

  describe("callByokModel execution helper", () => {
    it("throws clear error when required API key is missing", async () => {
      await expect(
        callByokModel({
          provider: "openai",
          prompt: "Hello",
          apiKey: "",
        })
      ).rejects.toThrow(/API key for provider 'openai' is missing/i);
    });

    it("calls OpenAI-compatible endpoint and parses structured JSON", async () => {
      const mockResponse = {
        choices: [
          {
            message: {
              content: JSON.stringify({ summary: "ATS Resume Match", score: 95 }),
            },
          },
        ],
      };

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => url === "/api/auth/me" ? me() : ({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      } as Response));

      const result = await callByokModel<{ summary: string; score: number }>({
        provider: "groq",
        apiKey: "gsk-mock-key",
        prompt: "Analyze resume",
        json: true,
      });

      expect(fetchSpy).toHaveBeenCalled();
      expect(result.provider).toBe("groq");
      expect(result.data).toEqual({ summary: "ATS Resume Match", score: 95 });
      fetchSpy.mockRestore();
    });

    it("supports streaming callbacks on token generation", async () => {
      const streamChunks = [
        'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":" world"}}]}\n\n',
        "data: [DONE]\n\n",
      ];

      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        start(controller) {
          for (const chunk of streamChunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => url === "/api/auth/me" ? me() : ({
        ok: true,
        status: 200,
        body: readable,
      } as unknown as Response));

      const tokens: string[] = [];
      const result = await callByokModel({
        provider: "groq",
        apiKey: "gsk-mock-key",
        prompt: "Say hello",
        onToken: (tok) => tokens.push(tok),
      });

      expect(tokens).toEqual(["Hello", " world"]);
      expect(result.text).toBe("Hello world");
      fetchSpy.mockRestore();
    });

    it("surfaces 'Sign in to use this provider, or switch to Gemini.' when guest calls OpenAI/Anthropic/Groq and receives 401 from proxy", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async url => url === "/api/auth/me" ? me() :
        new Response(
          JSON.stringify({
            error: {
              code: "AUTH_REQUIRED",
              message: "Sign in to use this provider, or switch to Gemini.",
            },
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
      );

      await expect(
        callByokModel({
          provider: "openai",
          apiKey: "sk-guest-key",
          prompt: "Test prompt",
        })
      ).rejects.toThrow("Sign in to use this provider, or switch to Gemini.");

      fetchSpy.mockRestore();
    });
  });

  it("uses updated default models for OpenAI and Anthropic when no custom model is saved", async () => {
    const store: Record<string, string> = {};
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
        clear: () => { for (const k of Object.keys(store)) delete store[k]; },
        key: (i: number) => Object.keys(store)[i] ?? null,
        get length() { return Object.keys(store).length; },
      },
      dispatchEvent: vi.fn(),
    });

    store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({ provider: "openai" });
    await saveKey("openai", "sk-openai-default");
    const openaiActive = await getActiveConfig();
    expect(openaiActive.model).toBe("gpt-4.1");
    const openaiResolved = await resolveClientProviderConfig();
    expect(openaiResolved?.model).toBe("gpt-4.1");

    store["resumeforge_ai_settings:v2:account:alice"] = JSON.stringify({ provider: "anthropic" });
    await saveKey("anthropic", "sk-ant-default");
    const anthropicActive = await getActiveConfig();
    expect(anthropicActive.model).toBe("claude-sonnet-4-20250514");
    const anthropicResolved = await resolveClientProviderConfig();
    expect(anthropicResolved?.model).toBe("claude-sonnet-4-20250514");
  });
});
