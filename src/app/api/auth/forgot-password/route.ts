import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth, hasConfiguredBetterAuthSecret } from "@/lib/auth/better-auth";
import { ensureAuthUserForLegacyUser } from "@/lib/auth/user-sync";
import { isDemoMode } from "@/lib/demo-mode";
import { isAuthEmailAvailable } from "@/lib/email/send-auth-email";
import { normalizeEmail } from "@/lib/security/passwords";
import { resolveResetRedirectOrigin } from "@/lib/security/session";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(200),
});

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production" && !hasConfiguredBetterAuthSecret()) {
    return NextResponse.json(
      { success: false, error: "Server authentication secret is not configured." },
      { status: 503 }
    );
  }
  if (isDemoMode()) {
    return NextResponse.json(
      {
        success: false,
        error: "Password reset is disabled in the public demo.",
        code: "DEMO_SIGNUP_DISABLED",
      },
      { status: 403 }
    );
  }

  if (!isAuthEmailAvailable()) {
    return NextResponse.json(
      {
        success: false,
        error: "Email delivery is not configured on this server. Contact your administrator.",
      },
      { status: 503 }
    );
  }

  const origin = resolveResetRedirectOrigin(request);
  if (!origin) {
    return NextResponse.json(
      {
        success: false,
        error: "Server application origin is not configured.",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = ForgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || "Please enter a valid email address.",
      },
      { status: 400 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const parsedOrigin = new URL(origin);
  const redirectTo = `${parsedOrigin.origin}/reset-password`;
  const forwardedHeaders = new Headers(request.headers);
  forwardedHeaders.set("host", parsedOrigin.host);
  forwardedHeaders.set("x-forwarded-host", parsedOrigin.host);
  forwardedHeaders.set("x-forwarded-proto", parsedOrigin.protocol.replace(":", ""));

  try {
    const legacyUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, username: true, passwordHash: true },
    });
    if (legacyUser) {
      await ensureAuthUserForLegacyUser(legacyUser);
    }

    await auth.api.requestPasswordReset({
      body: { email, redirectTo },
      headers: forwardedHeaders,
    });
  } catch {
    // Preserve anti-enumeration: never expose whether the email exists or error details.
  }

  return NextResponse.json({
    success: true,
    message: "If an account exists for that email, we've sent a password reset link.",
  });
}
