import { cache } from "react";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getRequestUserId } from "@/lib/security/auth-request";
import type { SessionPayload } from "@/components/auth/session-user";

const publicSelect = { id: true, email: true, username: true } as const;

/**
 * Resolve the current authenticated user once per SSR request.
 * Safe during static generation or when the database is unavailable: falls back to guest.
 */
export const getServerSessionPayload = cache(async (): Promise<SessionPayload> => {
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
    return { data: null, guest: true };
  }
});

export const getServerUserId = cache(async (): Promise<string | null> => {
  const payload = await getServerSessionPayload();
  return payload.data?.id ?? null;
});
