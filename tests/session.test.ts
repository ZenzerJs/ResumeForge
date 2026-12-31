import { describe, it, expect, afterEach } from "vitest";
import {
  createSessionToken,
  getTrustedRequestOrigin,
  isPublicPath,
  cookieSecure,
  originAllowed,
  passwordsMatch,
  resolveResetRedirectOrigin,
  verifySessionToken,
} from "@/lib/security/session";

describe("session helpers", () => {
  it("creates and verifies a signed session token", async () => {
    const token = await createSessionToken("user-test-id");
    expect(token).toBeTruthy();
    expect(await verifySessionToken(token)).toBe(true);
    expect(await verifySessionToken("uid=x|exp=1.not-a-signature")).toBe(false);
  });

  it("matches the access password", () => {
    expect(passwordsMatch(process.env.APP_ACCESS_SECRET || "vitest-local-secret")).toBe(true);
    expect(passwordsMatch("wrong-password")).toBe(false);
  });

  it("treats wasm and typst font assets as public paths", () => {
    expect(isPublicPath("/wasm/typst_ts_web_compiler_bg.wasm")).toBe(true);
    expect(isPublicPath("/fonts/typst/NewCM10-Regular.otf")).toBe(true);
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/privacy")).toBe(true);
    expect(isPublicPath("/api/jobs")).toBe(false);
  });

  it("forces the Secure cookie flag in production and ignores x-forwarded-proto", () => {
    const env = process.env as { NODE_ENV?: string; NEXT_PUBLIC_APP_URL?: string };
    const previousEnv = env.NODE_ENV;
    const previousUrl = env.NEXT_PUBLIC_APP_URL;

    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    expect(cookieSecure(new Request("http://localhost/api/auth/login"))).toBe(false);

    env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
    expect(cookieSecure(new Request("http://localhost/api/auth/login"))).toBe(true);

    env.NEXT_PUBLIC_APP_URL = "not a url";
    expect(cookieSecure()).toBe(false);
    delete env.NEXT_PUBLIC_APP_URL;
    expect(cookieSecure()).toBe(false);

    env.NODE_ENV = previousEnv;
    if (previousUrl === undefined) delete env.NEXT_PUBLIC_APP_URL;
    else env.NEXT_PUBLIC_APP_URL = previousUrl;
  });

  it("allows mutations when Origin matches the Host header even if the server bound 0.0.0.0", () => {
    const request = new Request("http://0.0.0.0:3005/api/resumes/save-master", {
      method: "POST",
      headers: {
        origin: "http://localhost:3005",
        host: "localhost:3005",
      },
    });
    expect(originAllowed(request)).toBe(true);
  });

  it("rejects mutations from a different origin", () => {
    const request = new Request("http://0.0.0.0:3005/api/resumes/save-master", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        host: "localhost:3005",
      },
    });
    expect(originAllowed(request)).toBe(false);
  });

  it.each([
    "null",
    "",
    "not-a-url",
    "http://localhost.attacker.example:3005",
    "http://127.0.0.1.attacker.example:3005",
    "http://0.0.0.0.attacker.example:3005",
    "http://[::1]:3006",
    "https://localhost:3005",
    "ftp://localhost:3005",
  ])("rejects invalid or foreign origin %s", (origin) => {
    expect(originAllowed(new Request("http://localhost:3005/api/auth/login", {
      method: "POST",
      headers: { origin, host: "localhost:3005" },
    }))).toBe(false);
  });

  it.each(["http://127.0.0.1:3005", "http://[::1]:3005", "http://0.0.0.0:3005"])(
    "allows exact loopback alias %s on the same port",
    (origin) => {
      expect(originAllowed(new Request("http://localhost:3005/api/auth/login", {
        method: "POST",
        headers: { origin, host: "localhost:3005" },
      }))).toBe(true);
    }
  );

  it("validates HTTPS origins behind a trusted forwarding proxy and ignores spoofed forwarded headers otherwise", () => {
    const prevTrust = process.env.TRUST_PROXY;
    const prevVercel = process.env.VERCEL;
    delete process.env.TRUST_PROXY;
    delete process.env.VERCEL;

    try {
      expect(
        originAllowed(
          new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3000",
              origin: "https://evil.example",
              "x-forwarded-host": "evil.example",
              "x-forwarded-proto": "https",
            },
          })
        )
      ).toBe(false);

      process.env.TRUST_PROXY = "true";
      expect(
        originAllowed(
          new Request("http://internal:3000/api/auth/login", {
            method: "POST",
            headers: {
              origin: "https://resumeforge.example",
              "x-forwarded-host": "resumeforge.example",
              "x-forwarded-proto": "https",
            },
          })
        )
      ).toBe(true);
    } finally {
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });

  it("validates Referer when Origin is absent and permits non-browser requests", () => {
    expect(originAllowed(new Request("http://localhost:3005/api/auth/login"))).toBe(true);
    expect(originAllowed(new Request("http://localhost:3005/api/auth/login", {
      headers: { referer: "null" },
    }))).toBe(false);
    expect(originAllowed(new Request("http://localhost:3005/api/auth/login", {
      headers: { referer: "http://localhost:3005/login" },
    }))).toBe(true);
  });
});

describe("canonical origin allowlist enforcement", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects forged Host and X-Forwarded-Host in production when unconfigured", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.TRUST_PROXY = "true";
    delete env.NEXT_PUBLIC_APP_URL;
    delete env.BETTER_AUTH_URL;
    delete env.ALLOWED_HOSTS;
    delete env.VERCEL;

    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/magic-link/verify", {
          headers: { host: "canary-host.invalid" },
        })
      )
    ).toBeNull();

    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/callback/google", {
          headers: {
            "x-forwarded-host": "forwarded-canary.invalid",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBeNull();

    expect(
      resolveResetRedirectOrigin(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { host: "canary-host.invalid" },
        })
      )
    ).toBeNull();
  });

  it("falls back to configured canonical origin when request Host or X-Forwarded-Host is untrusted", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.TRUST_PROXY = "true";
    env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
    delete env.BETTER_AUTH_URL;
    delete env.ALLOWED_HOSTS;

    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/magic-link/verify", {
          headers: { host: "canary-host.invalid" },
        })
      )
    ).toBe("https://resumeforge.app");

    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/callback/google", {
          headers: {
            host: "resumeforge.app",
            "x-forwarded-host": "forwarded-canary.invalid",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe("https://resumeforge.app");

    expect(
      resolveResetRedirectOrigin(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            host: "canary-host.invalid",
            "x-forwarded-host": "forwarded-canary.invalid",
          },
        })
      )
    ).toBe("https://resumeforge.app");
  });

  it("accepts X-Forwarded-Host only when proxy is trusted AND host matches ALLOWED_HOSTS", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.ALLOWED_HOSTS = "resumeforge.app, https://preview-123.vercel.app";
    delete env.NEXT_PUBLIC_APP_URL;
    delete env.BETTER_AUTH_URL;
    delete env.TRUST_PROXY;
    delete env.VERCEL;

    // Without TRUST_PROXY or VERCEL, X-Forwarded-Host is ignored even if allowlisted
    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/callback/google", {
          headers: {
            host: "127.0.0.1:3000",
            "x-forwarded-host": "preview-123.vercel.app",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBeNull();

    // With VERCEL=1, the explicitly configured preview origin is accepted
    env.VERCEL = "1";
    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/callback/google", {
          headers: {
            "x-forwarded-host": "preview-123.vercel.app",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe("https://preview-123.vercel.app");

    // A host absent from the exact list is not selected
    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/callback/google", {
          headers: {
            "x-forwarded-host": "attacker.com",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBeNull();
  });

  it("preserves loopback ergonomics in non-production", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "development";
    delete env.NEXT_PUBLIC_APP_URL;
    delete env.BETTER_AUTH_URL;
    delete env.ALLOWED_HOSTS;

    expect(
      getTrustedRequestOrigin(
        new Request("http://127.0.0.1:3000/api/auth/magic-link/verify", {
          headers: { host: "localhost:3000" },
        })
      )
    ).toBe("http://localhost:3000");
    expect(
      resolveResetRedirectOrigin(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
        })
      )
    ).toBe("http://127.0.0.1:3000");
  });

  it("rejects forged Host + matching Origin pairs in originAllowed when allowlist is configured", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.TRUST_PROXY = "true";
    env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
    env.ALLOWED_HOSTS = "https://preview-42.vercel.app";
    delete env.BETTER_AUTH_URL;

    // Forged Host + matching Origin must fail
    expect(
      originAllowed(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            host: "canary-host.invalid",
            origin: "https://canary-host.invalid",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe(false);

    // Forged X-Forwarded-Host + matching Origin must fail
    expect(
      originAllowed(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "x-forwarded-host": "forwarded-canary.invalid",
            origin: "https://forwarded-canary.invalid",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe(false);

    // Allowlisted canonical host + matching Origin passes
    expect(
      originAllowed(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            host: "resumeforge.app",
            origin: "https://resumeforge.app",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe(true);

    // Explicitly configured preview origin passes
    expect(
      originAllowed(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "x-forwarded-host": "preview-42.vercel.app",
            origin: "https://preview-42.vercel.app",
            "x-forwarded-proto": "https",
          },
        })
      )
    ).toBe(true);
  });
});
