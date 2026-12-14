import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isDemoMode } from "@/lib/demo-mode";
import { getConfiguredSocialProviders } from "@/lib/auth/providers-config";
import { ensureAuthUserForLegacyUser } from "@/lib/auth/user-sync";
import { attachBetterAuthSession } from "@/lib/auth/session-bridge";
import { isAuthEmailAvailable } from "@/lib/email/send-auth-email";
import { hasLegacySessionCookie, invalidateSessionVersionCache, requireUserId } from "@/lib/security/auth-request";
import { hashPassword, verifyPassword } from "@/lib/security/passwords";
import { buildSessionCookie, cookieSecure, createSessionToken } from "@/lib/security/session";

const PasswordUpdateSchema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(200, "New password is too long."),
});

const UnlinkProviderSchema = z.object({
  providerId: z.enum(["google", "github", "linkedin"]),
});

async function loadSecuritySnapshot(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, passwordHash: true },
  });
  if (!user) return null;

  await ensureAuthUserForLegacyUser(user);

  const [authUser, accounts] = await Promise.all([
    prisma.authUser.findUnique({
      where: { id: user.id },
      select: { email: true, emailVerified: true },
    }),
    prisma.account.findMany({
      where: { userId: user.id },
      select: { id: true, providerId: true, createdAt: true, password: true },
    }),
  ]);

  const credentialAccount = accounts.find((acc) => acc.providerId === "credential");
  const hasPassword = Boolean(
    credentialAccount?.password?.startsWith("scrypt:") || user.passwordHash.startsWith("scrypt:")
  );
  const connectedProviders = accounts
    .filter((acc) => acc.providerId !== "credential")
    .map((acc) => ({
      id: acc.id,
      providerId: acc.providerId,
      createdAt: acc.createdAt,
    }));

  return {
    user,
    credentialAccount,
    hasPassword,
    connectedProviders,
    payload: {
      email: authUser?.email ?? user.email,
      emailVerified: Boolean(authUser?.emailVerified),
      hasPassword,
      connectedProviders,
      availableProviders: getConfiguredSocialProviders(),
      emailDelivery: isAuthEmailAvailable(),
    },
  };
}

export async function GET(request: Request) {
  const gated = await requireUserId(request);
  if (gated instanceof NextResponse) return gated;

  try {
    const snapshot = await loadSecuritySnapshot(gated);
    if (!snapshot) {
      return NextResponse.json({ success: false, error: "Account not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: snapshot.payload });
  } catch {
    return NextResponse.json(
      { success: false, error: "Unable to load security settings" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (isDemoMode()) {
    return NextResponse.json(
      {
        success: false,
        error: "Password changes are disabled in the public demo.",
        code: "DEMO_SIGNUP_DISABLED",
      },
      { status: 403 }
    );
  }

  const gated = await requireUserId(request);
  if (gated instanceof NextResponse) return gated;

  const raw = await request.json().catch(() => ({}));
  const parsed = PasswordUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || "Invalid password update payload.",
      },
      { status: 400 }
    );
  }

  try {
    const snapshot = await loadSecuritySnapshot(gated);
    if (!snapshot) {
      return NextResponse.json({ success: false, error: "Account not found" }, { status: 404 });
    }

    if (snapshot.hasPassword) {
      const current = parsed.data.currentPassword ?? "";
      const activeHash =
        snapshot.credentialAccount?.password && snapshot.credentialAccount.password.startsWith("scrypt:")
          ? snapshot.credentialAccount.password
          : snapshot.user.passwordHash;
      const matches = Boolean(current) && (await verifyPassword(current, activeHash));
      if (!matches) {
        return NextResponse.json(
          { success: false, error: "Current password is incorrect." },
          { status: 400 }
        );
      }
    }

    const usedLegacyCookie = await hasLegacySessionCookie(request);
    const hadBetterAuthCookie = (request.headers.get("cookie") || "").includes("better-auth.");
    const newHash = await hashPassword(parsed.data.newPassword);

    const updatedUser = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: snapshot.user.id },
        data: {
          passwordHash: newHash,
          sessionVersion: { increment: 1 },
        },
        select: { id: true, sessionVersion: true },
      });

      await tx.session.deleteMany({
        where: { userId: snapshot.user.id },
      });

      if (snapshot.credentialAccount) {
        await tx.account.update({
          where: { id: snapshot.credentialAccount.id },
          data: { password: newHash },
        });
      } else {
        await tx.account.create({
          data: {
            id: crypto.randomUUID(),
            accountId: snapshot.user.id,
            providerId: "credential",
            userId: snapshot.user.id,
            password: newHash,
          },
        });
      }

      return u;
    });
    invalidateSessionVersionCache(snapshot.user.id);

    const response = NextResponse.json({
      success: true,
      message: snapshot.hasPassword ? "Password updated." : "Password set successfully.",
      data: { hasPassword: true },
    });

    if (usedLegacyCookie) {
      const refreshed = await createSessionToken(
        updatedUser.id,
        Date.now(),
        updatedUser.sessionVersion
      );
      if (refreshed) {
        response.headers.set("Set-Cookie", buildSessionCookie(refreshed, cookieSecure(request)));
      }
    }

    if (hadBetterAuthCookie) {
      await attachBetterAuthSession(
        request,
        response,
        { ...snapshot.user, passwordHash: newHash },
        parsed.data.newPassword
      );
    }

    return response;
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to update password." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (isDemoMode()) {
    return NextResponse.json(
      {
        success: false,
        error: "Account linking is disabled in the public demo.",
        code: "DEMO_SIGNUP_DISABLED",
      },
      { status: 403 }
    );
  }

  const gated = await requireUserId(request);
  if (gated instanceof NextResponse) return gated;

  const raw = await request.json().catch(() => ({}));
  const parsed = UnlinkProviderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid provider specified." },
      { status: 400 }
    );
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: gated },
        select: { id: true, passwordHash: true },
      });
      if (!user) return { status: 404 as const, error: "Account not found" };

      const accounts = await tx.account.findMany({
        where: { userId: user.id },
        select: { id: true, providerId: true, password: true },
      });
      const credentialAccount = accounts.find((acc) => acc.providerId === "credential");
      const hasPassword = Boolean(
        credentialAccount?.password?.startsWith("scrypt:") ||
          user.passwordHash.startsWith("scrypt:")
      );
      const oauthAccounts = accounts.filter((acc) => acc.providerId !== "credential");
      const target = oauthAccounts.find((acc) => acc.providerId === parsed.data.providerId);
      if (!target) {
        return {
          status: 404 as const,
          error: "That provider is not connected to your account.",
        };
      }
      if (!hasPassword && oauthAccounts.length <= 1) {
        return {
          status: 400 as const,
          error: "Set a password or link another provider before disconnecting your only sign-in method.",
        };
      }

      await tx.account.deleteMany({
        where: {
          userId: user.id,
          providerId: parsed.data.providerId,
        },
      });
      return { status: 200 as const };
    });

    if (outcome.status !== 200) {
      return NextResponse.json(
        { success: false, error: outcome.error },
        { status: outcome.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Provider disconnected.",
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to disconnect provider." },
      { status: 500 }
    );
  }
}
