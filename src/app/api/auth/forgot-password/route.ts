import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth/better-auth";
import { ensureAuthUserForLegacyUser } from "@/lib/auth/user-sync";
import { isDemoMode } from "@/lib/demo-mode";
import { isAuthEmailAvailable } from "@/lib/email/send-auth-email";
import { normalizeEmail } from "@/lib/security/passwords";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(200),
});

function resolveResetRedirectOrigin(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.BETTER_AUTH_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall back to request headers
    }
  }
  const forwardedHost = (request.headers.get("x-forwarded-host") || "")
    .split(",")[0]
    .trim();
  const forwardedProto = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim();
  if (forwardedHost) {
    const proto = forwardedProto === "https" ? "https" : "http";
    return `${proto}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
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
  const origin = resolveResetRedirectOrigin(request);
  const redirectTo = `${origin}/reset-password`;
  const forwardedHeaders = new Headers(request.headers);
  if (!forwardedHeaders.get("host")) {
    forwardedHeaders.set("host", new URL(origin).host);
  }
  if (!forwardedHeaders.get("x-forwarded-proto")) {
    forwardedHeaders.set("x-forwarded-proto", new URL(origin).protocol.replace(":", ""));
  }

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
