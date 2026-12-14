export function resolvePostLoginRedirect(
  searchParams?: { get: (name: string) => string | null } | null,
  redirectTo?: string
): string {
  let paramTarget: string | null = null;
  if (searchParams) {
    paramTarget =
      searchParams.get("next") ||
      searchParams.get("redirect") ||
      searchParams.get("returnUrl") ||
      searchParams.get("callbackUrl");
  }

  if (!paramTarget && typeof window !== "undefined" && window.location.search) {
    try {
      const sp = new URLSearchParams(window.location.search);
      paramTarget =
        sp.get("next") ||
        sp.get("redirect") ||
        sp.get("returnUrl") ||
        sp.get("callbackUrl");
    } catch {}
  }

  const rawTarget = paramTarget || redirectTo || "/";

  let decoded = "/";
  try {
    decoded = decodeURIComponent(rawTarget);
  } catch {
    decoded = rawTarget;
  }

  if (
    /[\u0000-\u001f\u007f]/.test(decoded) ||
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    decoded.startsWith("/\\")
  ) {
    return "/";
  }
  try {
    const parsed = new URL(decoded, "https://resumeforge.invalid");
    if (parsed.origin !== "https://resumeforge.invalid") {
      return "/";
    }
  } catch {
    return "/";
  }
  return rawTarget;
}
