import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { invalidateSessionVersionCache, readCookie } from "@/lib/security/auth-request";
import { buildClearedSessionCookie, getSessionCookieName, readSessionToken } from "@/lib/security/session";
import { auth } from "@/lib/auth/better-auth";

export async function POST(request: Request): Promise<NextResponse>;
export async function POST(): Promise<NextResponse>;
export async function POST(request?: Request): Promise<NextResponse> {
  const extraSetCookies: string[] = [];
  if (request) {
    const session = await readSessionToken(readCookie(request, getSessionCookieName()));
    if (session) {
      await prisma.user.update({
        where: { id: session.userId },
        data: { sessionVersion: { increment: 1 } },
      }).catch(() => undefined);
      invalidateSessionVersionCache(session.userId);
    }

    const cookieHeader = request.headers.get("cookie") || "";
    if (cookieHeader.includes("better-auth.")) {
      try {
        const signOutRes = await auth.api.signOut({
          headers: request.headers,
          asResponse: true,
        });
        const setCookies =
          typeof signOutRes.headers.getSetCookie === "function"
            ? signOutRes.headers.getSetCookie()
            : [];
        extraSetCookies.push(...setCookies);
      } catch {
        // Ensure logout succeeds cleanly even if Better Auth session was already gone
      }
    }
  }
  const response = NextResponse.json({ success: true });
  response.headers.set("Set-Cookie", buildClearedSessionCookie());
  response.headers.set("Clear-Site-Data", '"cache"');
  for (const cookie of extraSetCookies) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}
