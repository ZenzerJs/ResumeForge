import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionCookieName, readSessionToken, type SessionPayload } from "@/lib/security/session";

export const GUEST_SAVE_ERROR = "Sign in to save your work.";

export function guestSaveResponse() {
  return NextResponse.json(
    { success: false, error: GUEST_SAVE_ERROR, code: "GUEST_READ_ONLY" },
    { status: 401 }
  );
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") || "";
  const parts = header.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) === name) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return null;
}

const SESSION_VERSION_TTL_MS = 20_000;
const SESSION_VERSION_CACHE_MAX = 5_000;
const sessionVersionCache = new Map<string, { version: number; expiresAt: number }>();

export function invalidateSessionVersionCache(userId?: string): void {
  if (userId) {
    sessionVersionCache.delete(userId);
  } else {
    sessionVersionCache.clear();
  }
}

function setCachedSessionVersion(userId: string, version: number, now: number): void {
  if (sessionVersionCache.size >= SESSION_VERSION_CACHE_MAX && !sessionVersionCache.has(userId)) {
    const oldestKey = sessionVersionCache.keys().next().value;
    if (oldestKey !== undefined) {
      sessionVersionCache.delete(oldestKey);
    }
  }
  sessionVersionCache.set(userId, { version, expiresAt: now + SESSION_VERSION_TTL_MS });
}

export async function sessionIsCurrent(session: SessionPayload | null): Promise<SessionPayload | null> {
  if (!session) return null;
  const now = Date.now();
  const cached = sessionVersionCache.get(session.userId);
  if (cached && cached.expiresAt > now) {
    if (cached.version === session.sessionVersion) {
      return session;
    }
    if (session.sessionVersion < cached.version) {
      return null;
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { sessionVersion: true },
  });
  if (!user) {
    sessionVersionCache.delete(session.userId);
    return null;
  }
  setCachedSessionVersion(session.userId, user.sessionVersion, now);
  if (user.sessionVersion !== session.sessionVersion) return null;
  return session;
}

export async function hasLegacySessionCookie(request: Request): Promise<boolean> {
  const token = readCookie(request, getSessionCookieName());
  if (!token) return false;
  const session = await sessionIsCurrent(await readSessionToken(token));
  return Boolean(session?.userId);
}

export async function getRequestUserId(request: Request): Promise<string | null> {
  const token = readCookie(request, getSessionCookieName());
  const session = await sessionIsCurrent(await readSessionToken(token));
  if (session?.userId) return session.userId;

  const cookieHeader = request.headers.get("cookie") || "";
  if (!cookieHeader.includes("better-auth.")) {
    return null;
  }

  try {
    const { auth, hasConfiguredBetterAuthSecret } = await import("@/lib/auth/better-auth");
    if (process.env.NODE_ENV === "production" && !hasConfiguredBetterAuthSecret()) {
      return null;
    }
    const betterSession = await auth.api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    });
    const authUser = betterSession?.user;
    if (!authUser?.id) return null;

    const existing = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { id: true },
    });
    if (existing) return existing.id;

    const { ensureLegacyUserForAuthUser } = await import("@/lib/auth/user-sync");
    const synced = await ensureLegacyUserForAuthUser({
      id: authUser.id,
      email: authUser.email,
      name: authUser.name,
    });
    return synced.id;
  } catch {
    return null;
  }
}

export async function requireUserId(request: Request): Promise<string | NextResponse> {
  const userId = await getRequestUserId(request);
  if (!userId) return guestSaveResponse();
  return userId;
}
