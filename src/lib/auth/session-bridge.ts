import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/better-auth";
import { ensureAuthUserForLegacyUser } from "@/lib/auth/user-sync";

export async function attachBetterAuthSession(
  request: Request,
  response: NextResponse,
  user: { id: string; email: string; username: string; passwordHash: string },
  plainPassword: string
): Promise<void> {
  try {
    await ensureAuthUserForLegacyUser(user);
    const signInRes = await auth.api.signInEmail({
      body: {
        email: user.email,
        password: plainPassword,
      },
      headers: request.headers,
      asResponse: true,
    });
    if (!signInRes.ok) return;
    const setCookies =
      typeof signInRes.headers.getSetCookie === "function"
        ? signInRes.headers.getSetCookie()
        : [];
    for (const cookie of setCookies) {
      response.headers.append("Set-Cookie", cookie);
    }
  } catch {
    // Non-fatal during legacy coexistence; rf_session remains valid
  }
}
