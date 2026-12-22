import crypto from "node:crypto";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { prisma } from "@/lib/prisma";
import { sendAuthEmail } from "@/lib/email/send-auth-email";
import { hashPassword, normalizeEmail, verifyPassword } from "@/lib/security/passwords";
import {
  ensureLegacyUserForAuthUser,
  syncPasswordChangeToLegacyUser,
} from "@/lib/auth/user-sync";
import {
  getConfiguredAllowedHosts,
  getConfiguredCanonicalOrigin,
  getExplicitAllowedHosts,
  isTrustedForwardingProxy,
} from "@/lib/security/session";

export type BetterAuthBaseUrlConfig =
  | string
  | {
      allowedHosts: string[];
      fallback?: string;
      protocol?: "http" | "https" | "auto";
    };

export function hasConfiguredBetterAuthSecret(): boolean {
  const explicit = process.env.BETTER_AUTH_SECRET?.trim();
  if (explicit && explicit.length >= 8) return true;
  const legacy = process.env.APP_ACCESS_SECRET?.trim();
  return Boolean(legacy && legacy.length >= 8);
}

function resolveBetterAuthSecret(): string {
  const explicit = process.env.BETTER_AUTH_SECRET?.trim();
  if (explicit && explicit.length >= 8) return explicit;
  const legacy = process.env.APP_ACCESS_SECRET?.trim();
  if (legacy && legacy.length >= 8) return legacy;
  if (process.env.NODE_ENV !== "production") {
    return "resumeforge-dev-better-auth-secret-change-me";
  }
  // Ephemeral fallback strictly for build-time static analysis; runtime routes fail closed via hasConfiguredBetterAuthSecret().
  return crypto.randomBytes(32).toString("hex");
}

export function resolveBetterAuthBaseUrl(): BetterAuthBaseUrlConfig {
  const explicitAllowedHosts = getExplicitAllowedHosts();
  const canonicalOrigin = getConfiguredCanonicalOrigin("auth");

  if (explicitAllowedHosts.length > 0) {
    const allowedHosts = new Set<string>(getConfiguredAllowedHosts());
    if (process.env.NODE_ENV !== "production") {
      allowedHosts.add("localhost:3000");
      allowedHosts.add("127.0.0.1:3000");
    }
    return {
      allowedHosts: [...allowedHosts],
      ...(canonicalOrigin ? { fallback: canonicalOrigin } : {}),
      protocol: process.env.NODE_ENV === "production" ? "https" : "auto",
    };
  }

  if (canonicalOrigin) {
    return canonicalOrigin;
  }

  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }

  // Never leave production baseURL unrestricted (undefined). A non-routable RFC 2606 allowlist
  // lets Next.js build cleanly while rejecting arbitrary Host headers at runtime (paired with
  // HTTP 503 guards in auth route handlers).
  return {
    allowedHosts: ["unconfigured.invalid"],
    protocol: "https",
  };
}

function buildTrustedOrigins(): string[] {
  const origins = new Set<string>();
  for (const raw of [process.env.BETTER_AUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed env origin
    }
  }
  for (const host of getExplicitAllowedHosts()) {
    origins.add(`https://${host}`);
    if (process.env.NODE_ENV !== "production") {
      origins.add(`http://${host}`);
    }
  }
  if (process.env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
  }
  return [...origins];
}

function buildSocialProviders() {
  const providers: Record<string, { clientId: string; clientSecret: string }> = {};
  if (process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    providers.google = {
      clientId: process.env.GOOGLE_CLIENT_ID.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET.trim(),
    };
  }
  if (process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()) {
    providers.github = {
      clientId: process.env.GITHUB_CLIENT_ID.trim(),
      clientSecret: process.env.GITHUB_CLIENT_SECRET.trim(),
    };
  }
  if (process.env.LINKEDIN_CLIENT_ID?.trim() && process.env.LINKEDIN_CLIENT_SECRET?.trim()) {
    providers.linkedin = {
      clientId: process.env.LINKEDIN_CLIENT_ID.trim(),
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET.trim(),
    };
  }
  return providers;
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret: resolveBetterAuthSecret(),
  baseURL: resolveBetterAuthBaseUrl(),
  trustedOrigins: buildTrustedOrigins(),
  advanced: {
    trustedProxyHeaders: isTrustedForwardingProxy(),
  },
  user: {
    // Matches Prisma model AuthUser (`prisma.authUser` delegate & `authuser` relation field)
    modelName: "authUser",
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 200,
    requireEmailVerification: false,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: hashPassword,
      verify: async ({ hash, password }) => verifyPassword(password, hash),
    },
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail({
        kind: "password-reset",
        to: user.email,
        actionUrl: url,
        recipientName: user.name,
      });
    },
    onPasswordReset: async ({ user }) => {
      const cred = await prisma.account.findFirst({
        where: { userId: user.id, providerId: "credential" },
        select: { password: true },
      });
      if (cred?.password) {
        await syncPasswordChangeToLegacyUser(user.id, cred.password);
      }
    },
  },
  emailVerification: {
    sendOnSignUp: false,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail({
        kind: "verify-email",
        to: user.email,
        actionUrl: url,
        recipientName: user.name,
      });
    },
  },
  socialProviders: buildSocialProviders(),
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "github", "linkedin"],
    },
  },
  session: {
    cookieCache: {
      enabled: false,
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const email = normalizeEmail(user.email);
          const existingLegacy = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
          });
          if (existingLegacy) {
            // Never bind an unverified account-creation or unverified OAuth profile to a pre-existing legacy User.
            if (user.emailVerified !== true) {
              return false;
            }
            return {
              data: {
                ...user,
                id: existingLegacy.id,
                email,
              },
            };
          }
          return {
            data: {
              ...user,
              email,
            },
          };
        },
        after: async (user) => {
          await ensureLegacyUserForAuthUser({
            id: user.id,
            email: user.email,
            name: user.name,
          });
        },
      },
    },
    account: {
      update: {
        after: async (account) => {
          if (
            account.providerId === "credential" &&
            typeof account.password === "string" &&
            account.password.startsWith("scrypt:")
          ) {
            await syncPasswordChangeToLegacyUser(account.userId, account.password);
          }
        },
      },
    },
  },
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendAuthEmail({
          kind: "magic-link",
          to: email,
          actionUrl: url,
        });
      },
    }),
    nextCookies(),
  ],
});
