import { cache } from "react";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getRequestUserId } from "@/lib/security/auth-request";
import type { SessionPayload } from "@/components/auth/session-user";

const publicSelect = { id: true, email: true, username: true } as const;

/**
 * Resolves the current session server-side once per request.
 * Returns null on unexpected server/DB lookup errors so the client does not
 * cache a transient error as a real guest session and can retry /api/auth/me.
 */
export const getServerSessionPayload = cache(async (): Promise<SessionPayload | null> => {
  try {
    const hdrs = await headers();
    const cookieHeader = hdrs.get("cookie");
    if (!cookieHeader) {
      return { data: null, guest: true };
    }

    const request = new Request("http://localhost", { headers: hdrs });
    const userId = await getRequestUserId(request);
    if (!userId) {
      return { data: null, guest: true };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: publicSelect,
    });
    if (!user) {
      return { data: null, guest: true };
    }

    return { data: user, guest: false };
  } catch {
    return null;
  }
});

export const getServerUserId = cache(async (): Promise<string | null> => {
  const payload = await getServerSessionPayload();
  return payload?.data?.id ?? null;
});
