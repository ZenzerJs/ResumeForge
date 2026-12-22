import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/forgot-password",
  useSearchParams: () => new URLSearchParams("token=test-reset-token"),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

import { prisma } from "@/lib/prisma";
import { resetMockStore } from "@/lib/db-mock";
import { hashPassword, verifyPassword } from "@/lib/security/passwords";
import { UsernameSchema } from "@/lib/security/usernames";
import { isPublicPath } from "@/lib/security/session";
import { demoAllowsMutation } from "@/lib/demo-mode";
import { resetRateLimitsForTests } from "@/lib/security/rate-limit";
import { middleware } from "@/middleware";
import { getRequestUserId } from "@/lib/security/auth-request";
import {
  auth,
  hasConfiguredBetterAuthSecret,
  resolveBetterAuthBaseUrl,
} from "@/lib/auth/better-auth";
import { GET as betterAuthGET, POST as betterAuthPOST } from "@/app/api/auth/[...all]/route";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { mapAuthErrorCode } from "@/components/auth/login-form";
import {
  getConfiguredSocialProviders,
  getPublicAuthCapabilities,
} from "@/lib/auth/providers-config";
import {
  buildUsernameBase,
  ensureAuthUserForLegacyUser,
  ensureLegacyUserForAuthUser,
  generateUniqueUsername,
  syncPasswordChangeToLegacyUser,
} from "@/lib/auth/user-sync";
import { POST as forgotPasswordPOST } from "@/app/api/auth/forgot-password/route";
import {
  DELETE as securityDELETE,
  GET as securityGET,
  POST as securityPOST,
} from "@/app/api/auth/security/route";
import { GET as providersGET } from "@/app/api/auth/providers/route";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import {
  AccountSecuritySection,
  unwrapSecuritySnapshot,
} from "@/components/settings/account-security-section";
import { authedRequest, createTestUser } from "./helpers/auth";

const ORIGINAL_ENV = { ...process.env };

describe("Better Auth SSO, Password Recovery & Account Security", () => {
  beforeEach(() => {
    resetMockStore();
    resetRateLimitsForTests();
    process.env = { ...ORIGINAL_ENV, DEMO_MODE: "false" };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
  });

  describe("providers-config", () => {
    it("exposes boolean-only capability flags when providers are configured vs unset", () => {
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GITHUB_CLIENT_ID;
      delete process.env.GITHUB_CLIENT_SECRET;
      delete process.env.LINKEDIN_CLIENT_ID;
      delete process.env.LINKEDIN_CLIENT_SECRET;

      expect(getConfiguredSocialProviders()).toEqual({
        google: false,
        github: false,
        linkedin: false,
      });

      process.env.GOOGLE_CLIENT_ID = "google-id";
      process.env.GOOGLE_CLIENT_SECRET = "google-secret";
      process.env.GITHUB_CLIENT_ID = "gh-id";
      // Missing GITHUB_CLIENT_SECRET keeps github false
      process.env.LINKEDIN_CLIENT_ID = "li-id";
      process.env.LINKEDIN_CLIENT_SECRET = "li-secret";

      const caps = getPublicAuthCapabilities();
      expect(caps.providers).toEqual({
        google: true,
        github: false,
        linkedin: true,
      });
      expect(caps.signupEnabled).toBe(true);
      expect(caps.passwordResetEnabled).toBe(true);
      expect(JSON.stringify(caps)).not.toContain("google-secret");
      expect(JSON.stringify(caps)).not.toContain("li-secret");
    });

    it("disables SSO, signup, magic link, and reset in DEMO_MODE=true", async () => {
      process.env.DEMO_MODE = "true";
      process.env.GOOGLE_CLIENT_ID = "google-id";
      process.env.GOOGLE_CLIENT_SECRET = "google-secret";

      const res = await providersGET();
      const json = await res.json();
      expect(json.demoMode).toBe(true);
      expect(json.signupEnabled).toBe(false);
      expect(json.providers).toEqual({ google: false, github: false, linkedin: false });
      expect(json.passwordResetEnabled).toBe(false);
      expect(json.magicLinkEnabled).toBe(false);
    });
  });

  describe("user-sync & AuthUser.id === User.id invariant", () => {
    it("generates valid unique usernames on collision", async () => {
      expect(UsernameSchema.safeParse(buildUsernameBase("123 Jane.Doe+test@example.com")).success).toBe(
        true
      );

      await prisma.user.create({
        data: {
          id: "existing-id",
          email: "existing@resumeforge.test",
          username: "janedoe",
          passwordHash: "hash",
        },
      });

      const first = await generateUniqueUsername("Jane Doe");
      expect(first).not.toBe("janedoe");
      expect(UsernameSchema.safeParse(first).success).toBe(true);
    });

    it("enforces AuthUser.id === User.id in both sync directions", async () => {
      const synced = await ensureLegacyUserForAuthUser({
        id: "sso-user-123",
        email: "SSO.User@Example.COM",
        name: "SSO User",
      });
      expect(synced.id).toBe("sso-user-123");
      expect(synced.email).toBe("sso.user@example.com");

      const legacy = await prisma.user.create({
        data: {
          id: "legacy-user-456",
          email: "legacy@example.com",
          username: "legacyuser",
          passwordHash: await hashPassword("OriginalPass123!"),
        },
      });
      await ensureAuthUserForLegacyUser(legacy);

      const mirroredAuthUser = await prisma.authUser.findUnique({
        where: { id: legacy.id },
      });
      const mirroredCred = await prisma.account.findFirst({
        where: { userId: legacy.id, providerId: "credential" },
      });
      expect(mirroredAuthUser?.id).toBe(legacy.id);
      expect(mirroredCred?.password?.startsWith("scrypt:")).toBe(true);

      const nextHash = await hashPassword("UpdatedPass123!");
      await syncPasswordChangeToLegacyUser(legacy.id, nextHash);
      const reloaded = await prisma.user.findUnique({ where: { id: legacy.id } });
      expect(reloaded?.passwordHash).toBe(nextHash);
      expect(reloaded?.sessionVersion).toBe(1);
    });
  });

  describe("POST /api/auth/forgot-password & password reset flow", () => {
    it("returns anti-enumeration 200 for unknown emails without leaking account state", async () => {
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
      const res = await forgotPasswordPOST(
        new Request("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "nobody@example.com" }),
        })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(infoSpy).not.toHaveBeenCalled();
    });

    it("mirrors a legacy User, triggers Better Auth reset link, and updates password + sessionVersion on reset", async () => {
      const { user } = await createTestUser("recover-me@example.com");
      let capturedUrl = "";
      vi.spyOn(console, "info").mockImplementation((msg: unknown) => {
        const text = String(msg ?? "");
        const match = text.match(/url=(https?:\/\/\S+)/);
        if (match) capturedUrl = match[1]!;
      });

      const res = await forgotPasswordPOST(
        new Request("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: user.email }),
        })
      );
      expect(res.status).toBe(200);
      expect(capturedUrl).toContain("/reset-password");

      const verifications = await prisma.verification.findMany({});
      expect(verifications.length).toBe(1);
      const token = verifications[0]!.identifier.replace(/^reset-password:/, "");
      expect(token.length).toBeGreaterThan(8);

      await auth.api.resetPassword({
        body: {
          newPassword: "NewStrongPassword123!",
          token,
        },
        headers: new Headers(),
      });

      const updatedUser = await prisma.user.findUnique({ where: { id: user.id } });
      expect(updatedUser).not.toBeNull();
      expect(updatedUser!.sessionVersion).toBe(1);
      expect(await verifyPassword("NewStrongPassword123!", updatedUser!.passwordHash)).toBe(true);
    });

    it("blocks forgot-password in DEMO_MODE=true and validates email format", async () => {
      const invalidRes = await forgotPasswordPOST(
        new Request("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "not-an-email" }),
        })
      );
      expect(invalidRes.status).toBe(400);

      process.env.DEMO_MODE = "true";
      const demoRes = await forgotPasswordPOST(
        new Request("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "user@example.com" }),
        })
      );
      expect(demoRes.status).toBe(403);
    });
  });

  describe("/api/auth/security (password change/set & SSO disconnect lockout guard)", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await securityGET(new Request("http://localhost:3000/api/auth/security"));
      expect(res.status).toBe(401);
    });

    it("verifies currentPassword when changing password and bumps sessionVersion", async () => {
      const { user, cookie } = await createTestUser("pw-change@example.com");

      const wrongRes = await securityPOST(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: "wrong-password",
              newPassword: "BrandNewPassword123!",
            }),
          },
          cookie
        )
      );
      expect(wrongRes.status).toBe(400);

      const okRes = await securityPOST(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: "test-password-ok",
              newPassword: "BrandNewPassword123!",
            }),
          },
          cookie
        )
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("set-cookie")).toContain("rf_session=");

      const updated = await prisma.user.findUnique({ where: { id: user.id } });
      expect(updated?.sessionVersion).toBe(1);
      expect(await verifyPassword("BrandNewPassword123!", updated!.passwordHash)).toBe(true);
    });

    it("allows SSO-only users to set a password and protects against unlinking the only sign-in method", async () => {
      const synced = await ensureLegacyUserForAuthUser({
        id: "sso-only-user",
        email: "sso-only@example.com",
        name: "SSO Only",
      });
      await prisma.authUser.create({
        data: {
          id: synced.id,
          email: synced.email,
          name: "SSO Only",
          emailVerified: true,
        },
      });
      await prisma.account.create({
        data: {
          id: "acc-google-1",
          accountId: "google-sub-1",
          providerId: "google",
          userId: synced.id,
        },
      });

      const { createSessionToken, getSessionCookieName } = await import("@/lib/security/session");
      const token = await createSessionToken(synced.id);
      const cookie = `${getSessionCookieName()}=${encodeURIComponent(token!)}`;

      const getRes = await securityGET(
        authedRequest("http://localhost:3000/api/auth/security", { method: "GET" }, cookie)
      );
      const getJson = await getRes.json();
      expect(getJson.data.hasPassword).toBe(false);
      expect(getJson.data.emailVerified).toBe(true);
      expect(getJson.data.connectedProviders).toHaveLength(1);

      // Unlinking sole OAuth provider without a password must fail
      const blockedUnlink = await securityDELETE(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerId: "google" }),
          },
          cookie
        )
      );
      expect(blockedUnlink.status).toBe(400);

      // Set a password without currentPassword
      const setPwRes = await securityPOST(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ newPassword: "SsoBackupPassword1!" }),
          },
          cookie
        )
      );
      expect(setPwRes.status).toBe(200);
      const refreshedCookie = setPwRes.headers.get("set-cookie")!.split(";")[0]!;

      // Now unlinking Google succeeds cleanly
      const allowedUnlink = await securityDELETE(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ providerId: "google" }),
          },
          refreshedCookie
        )
      );
      expect(allowedUnlink.status).toBe(200);
    });

    it("unwraps { success, data } envelope cleanly and revokes Better Auth sessions on password change", async () => {
      const { user, cookie } = await createTestUser("revoke-ba@example.com");
      await ensureLegacyUserForAuthUser({
        id: user.id,
        email: user.email,
        name: user.username,
      });
      await prisma.authUser.upsert({
        where: { id: user.id },
        update: {},
        create: {
          id: user.id,
          email: user.email,
          name: user.username,
          emailVerified: false,
        },
      });
      await prisma.session.create({
        data: {
          id: "ba-sess-other-device",
          token: "ba-other-device-token",
          userId: user.id,
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });

      const unwrapped = unwrapSecuritySnapshot({
        success: true,
        data: {
          email: user.email,
          emailVerified: false,
          hasPassword: true,
          connectedProviders: [],
          availableProviders: { google: true, github: false, linkedin: false },
          emailDelivery: true,
        },
      });
      expect(unwrapped?.connectedProviders).toEqual([]);
      expect(unwrapped?.availableProviders.google).toBe(true);
      expect(unwrapSecuritySnapshot({ success: true })).toBeNull();

      const res = await securityPOST(
        authedRequest(
          "http://localhost:3000/api/auth/security",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: "test-password-ok",
              newPassword: "RotatedPassword123!",
            }),
          },
          cookie
        )
      );
      expect(res.status).toBe(200);

      const remainingSessions = await prisma.session.findMany({
        where: { userId: user.id },
      });
      expect(remainingSessions).toHaveLength(0);
    });

    it("rejects stale Better Auth cookies immediately after password reset without cache lag", async () => {
      const { user } = await createTestUser("cache-revoked@example.com");
      await ensureLegacyUserForAuthUser({
        id: user.id,
        email: user.email,
        name: user.username,
      });

      await forgotPasswordPOST(
        new Request("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: user.email }),
        })
      );

      const signInRes = await auth.api.signInEmail({
        body: { email: user.email, password: "test-password-ok" },
        headers: new Headers({ host: "localhost:3000" }),
        asResponse: true,
      });
      expect(signInRes.ok).toBe(true);
      const rawCookies = signInRes.headers.getSetCookie();
      const cookieHeader = rawCookies.map((c) => c.split(";")[0]).join("; ");

      const beforeResetUid = await getRequestUserId(
        new Request("http://localhost:3000/api/resumes", {
          headers: { cookie: cookieHeader },
        })
      );
      expect(beforeResetUid).toBe(user.id);

      const verifications = await prisma.verification.findMany({});
      const resetToken = verifications[0]!.identifier.replace(/^reset-password:/, "");
      await auth.api.resetPassword({
        body: { newPassword: "ResetPasswordNow123!", token: resetToken },
        headers: new Headers({ host: "localhost:3000" }),
      });

      const afterResetUid = await getRequestUserId(
        new Request("http://localhost:3000/api/resumes", {
          headers: { cookie: cookieHeader },
        })
      );
      expect(afterResetUid).toBeNull();
    });
  });

  describe("middleware, public paths & demo mode", () => {
    it("marks /forgot-password and /reset-password public and enforces 403 on auth mutations in demo", async () => {
      expect(isPublicPath("/forgot-password")).toBe(true);
      expect(isPublicPath("/reset-password")).toBe(true);
      expect(isPublicPath("/api/auth/callback/google")).toBe(true);

      process.env.DEMO_MODE = "true";
      expect(demoAllowsMutation("/api/auth/sign-out")).toBe(true);
      expect(demoAllowsMutation("/api/auth/forgot-password")).toBe(true);
      expect(demoAllowsMutation("/api/auth/security")).toBe(true);
      expect(demoAllowsMutation("/api/auth/migrate-guest-drafts")).toBe(false);
      expect(demoAllowsMutation("/api/auth/me")).toBe(false);

      const mwForgot = await middleware(
        new NextRequest("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
        })
      );
      expect(mwForgot.status).toBe(200);

      const routeForgot = await forgotPasswordPOST(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "alex@example.com" }),
        })
      );
      expect(routeForgot.status).toBe(403);

      const routeBetterPost = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "alex@example.com" }),
        })
      );
      expect(routeBetterPost.status).toBe(403);

      const demoCallback = await betterAuthGET(
        new Request("http://localhost:3000/api/auth/callback/google?code=123", {
          headers: {
            host: "127.0.0.1:3000",
            "x-forwarded-host": "evil.example",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(demoCallback.status).toBe(307);
      expect(demoCallback.headers.get("location")).toBe(
        "http://127.0.0.1:3000/login?error=demo_disabled"
      );

      // B2: DEMO_MODE=true login must not create Better Auth Session rows in Postgres
      const { user: demoLoginUser } = await createTestUser("demo-no-ba@example.com");
      const demoLoginRes = await loginPOST(
        new Request("http://127.0.0.1:3000/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: demoLoginUser.email,
            password: "test-password-ok",
          }),
        })
      );
      expect(demoLoginRes.status).toBe(200);
      expect(await prisma.session.findMany({ where: { userId: demoLoginUser.id } })).toHaveLength(
        0
      );

      expect(mapAuthErrorCode("INVALID_TOKEN")).toContain("expired or is invalid");
      expect(mapAuthErrorCode("invalid_token")).toContain("expired or is invalid");
      expect(mapAuthErrorCode("OAuthAccountNotLinked")).toContain("already registered");
    });

    it("blocks unverified legacy hijack, native sign-up/change-password, missing prod secrets, and isolates auth rate limits", async () => {
      // F1 & F7: native POST /api/auth/sign-up/email and /change-password return 405
      const nativeSignup = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/sign-up/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "victim@example.com",
            password: "Password123!",
            name: "Attacker",
          }),
        })
      );
      expect(nativeSignup.status).toBe(405);

      const nativeChangePw = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword: "a", newPassword: "Password123!" }),
        })
      );
      expect(nativeChangePw.status).toBe(405);

      // F1 hook guard: unverified AuthUser creation matching a pre-existing legacy User must not hijack it
      const { user: legacyVictim } = await createTestUser("legacy-victim@example.com");
      const ctx = await auth.$context;
      const createdHijack = await ctx.internalAdapter.createUser(
        {
          email: legacyVictim.email,
          name: "Attacker",
          emailVerified: false,
        },
        undefined as never
      );
      expect(createdHijack).toBeNull();
      expect(
        await prisma.authUser.findUnique({ where: { email: legacyVictim.email } })
      ).toBeNull();

      // F2: fail closed in production when secrets are missing/too short
      const mutableEnv = process.env as {
        NODE_ENV?: string;
        BETTER_AUTH_SECRET?: string;
        APP_ACCESS_SECRET?: string;
      };
      delete mutableEnv.BETTER_AUTH_SECRET;
      delete mutableEnv.APP_ACCESS_SECRET;
      expect(hasConfiguredBetterAuthSecret()).toBe(false);

      mutableEnv.NODE_ENV = "production";
      const failClosedAll = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "a@example.com" }),
        })
      );
      expect(failClosedAll.status).toBe(503);

      const failClosedForgot = await forgotPasswordPOST(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: "a@example.com" }),
        })
      );
      expect(failClosedForgot.status).toBe(503);

      const failClosedCookie = await getRequestUserId(
        new Request("http://127.0.0.1:3000/api/resumes", {
          headers: { cookie: "better-auth.session_token=forged-token" },
        })
      );
      expect(failClosedCookie).toBeNull();
    });

    it("rate limits /api/auth/forgot-password, /security, and /sign-in/social independently of /login", async () => {
      for (let i = 0; i < 100; i++) {
        const res = await middleware(
          new NextRequest("http://localhost:3000/api/auth/forgot-password", {
            method: "POST",
          })
        );
        expect(res.status).toBe(200);
      }
      const blocked = await middleware(
        new NextRequest("http://localhost:3000/api/auth/forgot-password", {
          method: "POST",
        })
      );
      expect(blocked.status).toBe(429);

      // Separate bucket per endpoint: /api/auth/login must NOT be starved by /forgot-password
      const loginStillAllowed = await middleware(
        new NextRequest("http://localhost:3000/api/auth/login", {
          method: "POST",
        })
      );
      expect(loginStillAllowed.status).toBe(200);

      // New rate-limited auth paths also enforce 429
      for (const pathName of ["/api/auth/security", "/api/auth/sign-in/social"]) {
        for (let i = 0; i < 100; i++) {
          expect(
            (
              await middleware(
                new NextRequest(`http://localhost:3000${pathName}`, { method: "POST" })
              )
            ).status
          ).toBe(200);
        }
        expect(
          (
            await middleware(
              new NextRequest(`http://localhost:3000${pathName}`, { method: "POST" })
            )
          ).status
        ).toBe(429);
      }
    });
  });

  describe("SSR Smoke Tests for Recovery & Security UI", () => {
    it("renders ForgotPasswordForm, ResetPasswordForm, and AccountSecuritySection cleanly", () => {
      const forgotHtml = renderToStaticMarkup(React.createElement(ForgotPasswordForm));
      expect(forgotHtml).toContain("Reset your password");
      expect(forgotHtml).toContain("Send reset link");

      const resetHtml = renderToStaticMarkup(React.createElement(ResetPasswordForm));
      expect(resetHtml).toContain("Choose a new password");
      expect(resetHtml).toContain("Update Password");

      const secHtml = renderToStaticMarkup(
        React.createElement(AccountSecuritySection, {
          sessionUser: { id: "u1", email: "user@example.com", username: "userone" },
        })
      );
      expect(secHtml).toContain("account-security-section");
      expect(secHtml).toContain("Security &amp; Sign-In Methods");

      const loginFormSource = fs.readFileSync(
        path.resolve("src/components/auth/login-form.tsx"),
        "utf8"
      );
      expect(loginFormSource.match(/data-testid="sso-providers-section"/g)?.length).toBe(1);
    });
  });

  describe("canonical origin allowlist & anti-poisoning guards", () => {
    it("redirects demo-mode magic-link/verify and OAuth callbacks to relative path when unconfigured in production", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      env.DEMO_MODE = "true";
      env.TRUST_PROXY = "true";
      env.BETTER_AUTH_SECRET = "prod-secret-at-least-16-chars";
      delete env.NEXT_PUBLIC_APP_URL;
      delete env.BETTER_AUTH_URL;
      delete env.ALLOWED_HOSTS;

      const magicVerify = await betterAuthGET(
        new Request("http://127.0.0.1:3000/api/auth/magic-link/verify?token=abc", {
          headers: { host: "canary-host.invalid" },
        })
      );
      expect(magicVerify.status).toBe(307);
      expect(magicVerify.headers.get("location")).toBe("/login?error=demo_disabled");

      const oauthCallback = await betterAuthGET(
        new Request("http://127.0.0.1:3000/api/auth/callback/google?code=123", {
          headers: {
            "x-forwarded-host": "forwarded-canary.invalid",
            "x-forwarded-proto": "https",
          },
        })
      );
      expect(oauthCallback.status).toBe(307);
      expect(oauthCallback.headers.get("location")).toBe("/login?error=demo_disabled");

      // When canonical origin IS configured, redirects use canonical origin instead of forged Host
      env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
      const configuredRedirect = await betterAuthGET(
        new Request("http://127.0.0.1:3000/api/auth/magic-link/verify?token=abc", {
          headers: { host: "canary-host.invalid" },
        })
      );
      expect(configuredRedirect.status).toBe(307);
      expect(configuredRedirect.headers.get("location")).toBe(
        "https://resumeforge.app/login?error=demo_disabled"
      );
    });

    it("fails closed with 503 on production forgot-password and Better Auth link routes when unconfigured", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      env.DEMO_MODE = "false";
      env.TRUST_PROXY = "true";
      env.BETTER_AUTH_SECRET = "prod-secret-at-least-16-chars";
      env.RESEND_API_KEY = "re_test_key";
      env.EMAIL_FROM = "ResumeForge <auth@resumeforge.app>";
      delete env.NEXT_PUBLIC_APP_URL;
      delete env.BETTER_AUTH_URL;
      delete env.ALLOWED_HOSTS;

      const forgotRes = await forgotPasswordPOST(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            host: "canary-host.invalid",
          },
          body: JSON.stringify({ email: "user@example.com" }),
        })
      );
      expect(forgotRes.status).toBe(503);
      expect((await forgotRes.json()).error).toContain("origin");

      const magicLinkRes = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            host: "canary-host.invalid",
          },
          body: JSON.stringify({ email: "user@example.com" }),
        })
      );
      expect(magicLinkRes.status).toBe(503);
      expect((await magicLinkRes.json()).error).toContain("origin");

      const resetRes = await betterAuthPOST(
        new Request("http://127.0.0.1:3000/api/auth/request-password-reset", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            host: "canary-host.invalid",
          },
          body: JSON.stringify({ email: "user@example.com" }),
        })
      );
      expect(resetRes.status).toBe(503);
      expect((await resetRes.json()).error).toContain("origin");
    });

    it("overwrites forged Host and X-Forwarded-Host before calling auth.api.requestPasswordReset", async () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      env.DEMO_MODE = "false";
      env.TRUST_PROXY = "true";
      env.BETTER_AUTH_SECRET = "prod-secret-at-least-16-chars";
      env.RESEND_API_KEY = "re_test_key";
      env.EMAIL_FROM = "ResumeForge <auth@resumeforge.app>";
      env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
      delete env.BETTER_AUTH_URL;
      delete env.ALLOWED_HOSTS;

      const spy = vi
        .spyOn(auth.api, "requestPasswordReset")
        .mockResolvedValue({ status: true, message: "ok" } as never);

      const res = await forgotPasswordPOST(
        new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            host: "canary-host.invalid",
            "x-forwarded-host": "forwarded-canary.invalid",
            "x-forwarded-proto": "http",
          },
          body: JSON.stringify({ email: "user@example.com" }),
        })
      );

      expect(res.status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
      const callArg = spy.mock.calls[0]?.[0] as {
        body: { email: string; redirectTo: string };
        headers: Headers;
      };
      expect(callArg.body.redirectTo).toBe("https://resumeforge.app/reset-password");
      expect(callArg.headers.get("host")).toBe("resumeforge.app");
      expect(callArg.headers.get("x-forwarded-host")).toBe("resumeforge.app");
      expect(callArg.headers.get("x-forwarded-proto")).toBe("https");
    });

    it("never leaves resolveBetterAuthBaseUrl unrestricted in production", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      delete env.BETTER_AUTH_URL;
      delete env.NEXT_PUBLIC_APP_URL;
      delete env.ALLOWED_HOSTS;

      const unconfigured = resolveBetterAuthBaseUrl();
      expect(unconfigured).toEqual({
        allowedHosts: ["unconfigured.invalid"],
        protocol: "https",
      });

      env.NEXT_PUBLIC_APP_URL = "https://resumeforge.app";
      expect(resolveBetterAuthBaseUrl()).toBe("https://resumeforge.app");

      env.ALLOWED_HOSTS = "*.vercel.app";
      expect(resolveBetterAuthBaseUrl()).toBe("https://resumeforge.app");

      env.ALLOWED_HOSTS = "https://preview-123.vercel.app";
      expect(resolveBetterAuthBaseUrl()).toEqual({
        allowedHosts: ["resumeforge.app", "preview-123.vercel.app"],
        fallback: "https://resumeforge.app",
        protocol: "https",
      });
    });
  });
});
