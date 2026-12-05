import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/better-auth";
import { isDemoMode } from "@/lib/demo-mode";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  if (isDemoMode()) {
    const pathname = new URL(request.url).pathname;
    if (
      pathname.startsWith("/api/auth/callback/") ||
      pathname === "/api/auth/magic-link/verify"
    ) {
      return NextResponse.redirect(new URL("/login?error=demo_disabled", request.url));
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
