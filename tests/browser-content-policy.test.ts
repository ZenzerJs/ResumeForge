import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appContentPolicy } from "../src/lib/security/content-policy";
import { middleware } from "../src/middleware";

function scriptSources(policy: string | null) {
  return policy?.match(/(?:^|; )script-src ([^;]+)/)?.[1].split(" ") ?? [];
}

afterEach(() => vi.unstubAllEnvs());

describe("browser script content policy", () => {
  it("does not allow arbitrary inline, string eval, or blob scripts in production pages or workers", () => {
    for (const policy of [appContentPolicy(false), appContentPolicy(false, "example")]) {
      const sources = scriptSources(policy);
      for (const token of ["'unsafe-inline'", "'unsafe-eval'", "blob:", "*", "https:"]) {
        expect(sources).not.toContain(token);
      }
      expect(sources).toContain("'wasm-unsafe-eval'");
      expect(policy).toContain("script-src-attr 'none'");
    }
    expect(scriptSources(appContentPolicy(true))).toContain("'unsafe-eval'");
  });

  it("replaces supplied request policies and forwards a fresh matching nonce for every page", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const run = () => middleware(new NextRequest("https://resume.example/settings", {
      headers: { "content-security-policy": "script-src 'nonce-test'", "x-nonce": "test" },
    }));
    const [first, second] = await Promise.all([run(), run()]);
    const policy = first.headers.get("content-security-policy");
    expect(scriptSources(policy).some((s) => /^'nonce-[A-Za-z0-9+/]+=*'$/.test(s))).toBe(true);
    expect(policy).not.toContain("'nonce-test'");
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
    expect(second.headers.get("content-security-policy")).not.toBe(policy);
    expect(first.headers.get("cache-control")).toContain("no-store");
  });
});
