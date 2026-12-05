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
import { auth } from "@/lib/auth/better-auth";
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
import { AccountSecuritySection } from "@/components/settings/account-security-section";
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
  });

  describe("middleware, public paths & demo mode", () => {
    it("marks /forgot-password and /reset-password public and allows /api/auth/sign-out in demo", () => {
      expect(isPublicPath("/forgot-password")).toBe(true);
      expect(isPublicPath("/reset-password")).toBe(true);
      expect(isPublicPath("/api/auth/callback/google")).toBe(true);

      process.env.DEMO_MODE = "true";
      expect(demoAllowsMutation("/api/auth/sign-out")).toBe(true);
      expect(demoAllowsMutation("/api/auth/forgot-password")).toBe(false);
    });

    it("rate limits /api/auth/forgot-password", async () => {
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
});
