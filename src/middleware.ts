import { NextRequest, NextResponse } from "next/server";
import { clientKey, rateLimit, type RateLimitNamespace } from "@/lib/security/rate-limit";
import { isMutationMethod, isPublicPath, originAllowed } from "@/lib/security/session";
import { demoAllowsMutation, isDemoMode } from "@/lib/demo-mode";
import { appContentPolicy } from "@/lib/security/content-policy";

function continueRequest(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    process.env.NODE_ENV !== "production" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_vercel/") ||
    ["/practice/sandbox", "/manifest.webmanifest", "/sitemap.xml", "/robots.txt",
      "/icon", "/apple-icon", "/opengraph-image", "/favicon.ico"].includes(pathname)
  ) return NextResponse.next();

  // Next reads the nonce from the *request* CSP to tag its inline hydration scripts.
  // Overwrite (never trust) the incoming policy and keep nonce-bearing responses out of shared caches.
  const policy = appContentPolicy(false, btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))));
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const HEAVY_ENDPOINT_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  "/api/jobs/bulk-import": { limit: 10, windowMs: 60_000 },
  "/api/jobs/hydrate": { limit: 10, windowMs: 60_000 },
  "/api/resumes/upload-pdf": { limit: 10, windowMs: 60_000 },
  "/api/jobs/extract": { limit: 15, windowMs: 60_000 },
  "/api/connectors/sync": { limit: 5, windowMs: 60_000 },
  "/api/cover-letters/generate": { limit: 10, windowMs: 60_000 },
  "/api/jobs/sync-pittcsc": { limit: 5, windowMs: 60_000 },
};

const HEAVY_ENDPOINT_NAMESPACES: Record<string, RateLimitNamespace> = {
  "/api/jobs/bulk-import": "heavy:/api/jobs/bulk-import",
  "/api/jobs/hydrate": "heavy:/api/jobs/hydrate",
  "/api/resumes/upload-pdf": "heavy:/api/resumes/upload-pdf",
  "/api/jobs/extract": "heavy:/api/jobs/extract",
  "/api/connectors/sync": "heavy:/api/connectors/sync",
  "/api/cover-letters/generate": "heavy:/api/cover-letters/generate",
  "/api/jobs/sync-pittcsc": "heavy:/api/jobs/sync-pittcsc",
};

const FETCH_FULLTEXT_LIMIT = {
  namespace: "heavy:/api/jobs/[id]/fetch-fulltext" as RateLimitNamespace,
  limit: 15,
  windowMs: 60_000,
};

const RATE_LIMITED_AUTH_PATHS = new Set([
  "/api/auth/signup",
  "/api/auth/login",
  "/api/auth/forgot-password",
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
  "/api/auth/sign-in/magic-link",
  "/api/auth/sign-in/email",
  "/api/auth/sign-in/social",
  "/api/auth/sign-up/email",
  "/api/auth/send-verification-email",
  "/api/auth/security",
]);

function isFetchFulltextPath(pathname: string): boolean {
  return /^\/api\/jobs\/[^/]+\/fetch-fulltext$/.test(pathname);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    isDemoMode() &&
    pathname.startsWith("/api/") &&
    isMutationMethod(request.method) &&
    !demoAllowsMutation(pathname)
  ) {
    return NextResponse.json(
      { success: false, error: "This public demo keeps changes in your browser.", code: "GUEST_READ_ONLY" },
      { status: 401 }
    );
  }
  if (isPublicPath(pathname)) {
    if (pathname.startsWith("/api/auth/") && isMutationMethod(request.method)) {
      if (!originAllowed(request)) {
        return NextResponse.json({ success: false, error: "Invalid request origin" }, { status: 403 });
      }
      const authLimit =
        process.env.NODE_ENV === "test" ||
        process.env.APP_ACCESS_SECRET === "playwright-test-secret"
          ? 100
          : 10;
      if (
        RATE_LIMITED_AUTH_PATHS.has(pathname) &&
        !rateLimit(`${clientKey(request, "auth")}:${pathname}`, authLimit, 60_000)
      ) {
        return NextResponse.json({ success: false, error: "Too many sign-in attempts" }, { status: 429 });
      }
    }
    return continueRequest(request);
  }

  if (isMutationMethod(request.method) && !originAllowed(request)) {
    return NextResponse.json({ success: false, error: "Invalid request origin" }, { status: 403 });
  }

  const heavyConfig = HEAVY_ENDPOINT_LIMITS[pathname];
  if (pathname.startsWith("/api/ai/")) {
    if (!rateLimit(clientKey(request, "ai"), 20, 60_000)) {
      return NextResponse.json({ success: false, error: "Too many AI requests" }, { status: 429 });
    }
  } else if (pathname.startsWith("/api/demo/")) {
    if (!rateLimit(clientKey(request, "demo-ai"), 8, 60_000)) {
      return NextResponse.json({ success: false, error: "Too many demo AI requests" }, { status: 429 });
    }
  } else if (heavyConfig) {
    const heavyNs = HEAVY_ENDPOINT_NAMESPACES[pathname];
    if (!rateLimit(clientKey(request, heavyNs), heavyConfig.limit, heavyConfig.windowMs)) {
      return NextResponse.json({ success: false, error: "Too many requests" }, { status: 429 });
    }
  } else if (isFetchFulltextPath(pathname)) {
    if (
      !rateLimit(
        clientKey(request, FETCH_FULLTEXT_LIMIT.namespace),
        FETCH_FULLTEXT_LIMIT.limit,
        FETCH_FULLTEXT_LIMIT.windowMs
      )
    ) {
      return NextResponse.json({ success: false, error: "Too many requests" }, { status: 429 });
    }
  } else if (pathname.startsWith("/api/companies/") && pathname.endsWith("/dossier/generate")) {
    if (!rateLimit(clientKey(request, "heavy:dossier-generate"), 10, 60_000)) {
      return NextResponse.json({ success: false, error: "Too many requests" }, { status: 429 });
    }
  }

  return continueRequest(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|wasm/|fonts/|workers/|landing/|studio/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|wasm|mjs|woff2?|ttf|otf)$).*)",
    // A browser can navigate to a missing static-looking URL (e.g. /missing.svg).
    // Its HTML 404 still needs a nonce; ordinary asset requests keep their caching.
    { source: "/:path*", has: [{ type: "header", key: "sec-fetch-dest", value: "document" }] },
  ],
};
