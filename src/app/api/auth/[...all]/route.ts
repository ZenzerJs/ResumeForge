import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { auth, hasConfiguredBetterAuthSecret } from "@/lib/auth/better-auth";
import { isDemoMode } from "@/lib/demo-mode";
import {
  getTrustedRequestOrigin,
  hasConfiguredOriginAllowlist,
} from "@/lib/security/session";

const handler = toNextJsHandler(auth);

const ORIGIN_SENSITIVE_AUTH_POST_PATHS = new Set([
  "/api/auth/request-password-reset",
  "/api/auth/sign-in/magic-link",
  "/api/auth/send-verification-email",
  "/api/auth/sign-in/social",
]);

function secretMissingResponse(): NextResponse | null {
  if (process.env.NODE_ENV === "production" && !hasConfiguredBetterAuthSecret()) {
    return NextResponse.json(
      { success: false, error: "Server authentication secret is not configured." },
      { status: 503 }
    );
  }
  return null;
}

export async function GET(request: Request) {
  const missing = secretMissingResponse();
  if (missing) return missing;

  if (isDemoMode()) {
    const pathname = new URL(request.url).pathname;
    if (
      pathname.startsWith("/api/auth/callback/") ||
      pathname === "/api/auth/magic-link/verify"
    ) {
      const trustedOrigin = getTrustedRequestOrigin(request);
      if (trustedOrigin) {
        return NextResponse.redirect(`${trustedOrigin}/login?error=demo_disabled`);
      }
      return new Response(null, {
        status: 307,
        headers: { Location: "/login?error=demo_disabled" },
      });
    }
  }
  return handler.GET(request);
}

export async function POST(request: Request) {
  const missing = secretMissingResponse();
  if (missing) return missing;

  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/auth/sign-up/email") {
    return NextResponse.json(
      { success: false, error: "Use /api/auth/signup to create an account." },
      { status: 405 }
    );
  }
  if (pathname === "/api/auth/change-password") {
    return NextResponse.json(
      { success: false, error: "Use /api/auth/security to update your password." },
      { status: 405 }
    );
  }

  if (isDemoMode() && pathname !== "/api/auth/sign-out") {
    return NextResponse.json(
      {
        success: false,
        error: "Authentication mutations are disabled in the public demo.",
        code: "DEMO_SIGNUP_DISABLED",
      },
      { status: 403 }
    );
  }

  if (
    process.env.NODE_ENV === "production" &&
    ORIGIN_SENSITIVE_AUTH_POST_PATHS.has(pathname) &&
    !hasConfiguredOriginAllowlist()
  ) {
    return NextResponse.json(
      {
        success: false,
        error: "Server application origin is not configured.",
      },
      { status: 503 }
    );
  }

  return handler.POST(request);
}
