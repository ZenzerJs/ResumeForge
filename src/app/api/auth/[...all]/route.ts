import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/better-auth";
import { isDemoMode } from "@/lib/demo-mode";

const handler = toNextJsHandler(auth);

function resolveCallbackOrigin(request: Request): string {
  const forwardedHost = (request.headers.get("x-forwarded-host") || "")
    .split(",")[0]
    .trim();
  const host = forwardedHost || (request.headers.get("host") || "").split(",")[0].trim();
  if (host) {
    const forwardedProto = (request.headers.get("x-forwarded-proto") || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    const fallbackProto = new URL(request.url).protocol.replace(":", "");
    const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : fallbackProto;
    return `${proto}://${host}`;
  }
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  if (isDemoMode()) {
    const pathname = new URL(request.url).pathname;
    if (
      pathname.startsWith("/api/auth/callback/") ||
      pathname === "/api/auth/magic-link/verify"
    ) {
      return NextResponse.redirect(`${resolveCallbackOrigin(request)}/login?error=demo_disabled`);
    }
  }
  return handler.GET(request);
}

export async function POST(request: Request) {
  if (isDemoMode()) {
    const pathname = new URL(request.url).pathname;
    if (pathname !== "/api/auth/sign-out") {
      return NextResponse.json(
        {
          success: false,
          error: "Authentication mutations are disabled in the public demo.",
          code: "DEMO_SIGNUP_DISABLED",
        },
        { status: 403 }
      );
    }
  }
  return handler.POST(request);
}
