import { DEFAULT_GEMINI_MODEL } from "@/lib/ai/model-defaults";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindWorkspace, usageStorageKey } from "@/lib/workspace-storage";
import {
  clearUsageHistory, fetchWithUsage, readUsage, setBudget, UsageLimitError, withUsage,
} from "@/lib/ai/usage";

const config = { provider: "openai", model: "gpt-4.1" };
const measured = () => new Response(null, {
  headers: { "x-rf-input-tokens": "50", "x-rf-output-tokens": "12" },
});

function createLocks() {
  const queues = new Map<string, Promise<void>>();
  return {
    request<T>(name: string, callback: () => T) {
      const result = (queues.get(name) ?? Promise.resolve()).then(callback);
      queues.set(name, result.then(() => {}, () => {}));
      return result;
    },
  };
}

function pendingRequest() {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>(resolve => { finish = resolve; });
  let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const done = withUsage(config, () => {
    start();
    return response;
  });
  return { started, done, finish };
}

describe("browser AI usage", () => {
  let notices: string[];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
    const values = new Map<string, string>();
    const browser = Object.assign(new EventTarget(), {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
      },
    });
    notices = [];
    browser.addEventListener("rf-usage-notice", event => notices.push((event as CustomEvent).detail));
    vi.stubGlobal("window", browser);
    vi.stubGlobal("navigator", { locks: createLocks() });
    expect(bindWorkspace("account:usage-test")).toBe(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("reserves the last slot before dispatch and warns only at the threshold", async () => {
    await setBudget(1, 2);
    await withUsage(config, async () => measured());
    const pending = pendingRequest();
    const extra = vi.fn(async () => measured());
    const blocked = withUsage(config, extra);
    await pending.started;
    await expect(blocked).rejects.toThrow(UsageLimitError);
    expect(extra).not.toHaveBeenCalled();
    expect(notices).toEqual([expect.stringMatching(/warning/i), expect.stringMatching(/limit/i)]);
    pending.finish(measured());
    await pending.done;
    expect(readUsage()).toMatchObject({
      requests: 2, rows: [{ requests: 2, measured: 2, input: 100, output: 24 }],
    });
  });

  it("counts a timeout and its retry, measuring only the successful response", async () => {
    const timeout = new DOMException("Timed out", "TimeoutError");
    await expect(withUsage(config, async () => { throw timeout; })).rejects.toBe(timeout);
    await withUsage(config, async () => measured());
    expect(readUsage()).toMatchObject({
      requests: 2, rows: [{ requests: 2, measured: 1, input: 50, output: 12 }],
    });
  });

  it("releases a coalesced duplicate without recording its tokens", async () => {
    await setBudget(null, 1);
    const duplicate = measured();
    duplicate.headers.set("x-rf-coalesced", "1");
    await withUsage(config, async () => duplicate);
    expect(readUsage()).toMatchObject({ requests: 0, rows: [] });
    await withUsage(config, async () => measured());
    expect(readUsage().requests).toBe(1);
  });

  it("keeps reservations but discards late details after clearing history", async () => {
    await withUsage(config, async () => measured());
    const pending = pendingRequest();
    await pending.started;
    await clearUsageHistory();
    pending.finish(measured());
    await pending.done;
    expect(readUsage()).toMatchObject({ requests: 2, rows: [] });
  });

  it("carries settings across UTC months and ignores the previous month's completion", async () => {
    await setBudget(1, 1);
    const pending = pendingRequest();
    await pending.started;
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
    expect(readUsage()).toMatchObject({ month: "2027-01", requests: 0, warning: 1, limit: 1 });
    await withUsage(config, async () => measured());
    pending.finish(measured());
    await pending.done;
    expect(readUsage()).toMatchObject({
      requests: 1, rows: [{ date: "2027-01-01", requests: 1, input: 50 }],
    });
  });

  it.each(["getItem", "setItem"] as const)("fails closed when storage blocks %s", async method => {
    vi.spyOn(window.localStorage, method).mockImplementation(() => { throw new Error("Disabled"); });
    const send = vi.fn(async () => measured());
    await expect(withUsage(config, send)).rejects.toThrow(UsageLimitError);
    expect(send).not.toHaveBeenCalled();
  });

  it("retains a recognized default even without a published rate", async () => {
    await withUsage({ provider: "gemini", model: DEFAULT_GEMINI_MODEL }, async () => measured());
    expect(readUsage().rows[0].model).toBe(DEFAULT_GEMINI_MODEL);
  });

  it("keeps private config, request and response data out of storage", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("private-result")));
    await fetchWithUsage({
      provider: "private-provider", model: "private-model", baseUrl: "https://private-host.invalid",
    }, "/private-path", { headers: { authorization: "private-header" }, body: "private-body" });
    expect(readUsage().rows[0]).toMatchObject({ provider: "custom", model: "Other" });
    expect(window.localStorage.getItem(usageStorageKey()!)).not.toContain("private");
  });

  it.each([
    ["https://api.openai.com", "gpt-4.1"],
    ["https://api.openai.com.example.org", "Other"],
  ])("checks the endpoint before pricing %s", async (baseUrl, model) => {
    await withUsage({ ...config, baseUrl }, async () => measured());
    expect(readUsage().rows[0].model).toBe(model);
  });
});
