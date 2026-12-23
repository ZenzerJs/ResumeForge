export type AuthMode = "signin" | "signup";

const AUTH_PAGE_TITLE_SUFFIX = "ResumeForge";

export function normalizeAuthModeParam(
  requestedMode: string | string[] | null | undefined
): string | null {
  if (Array.isArray(requestedMode)) {
    return requestedMode[0] ?? null;
  }
  return requestedMode ?? null;
}

export function resolveEffectiveAuthMode(
  requestedMode: string | string[] | null | undefined,
  signupEnabled: boolean
): AuthMode {
  if (!signupEnabled) return "signin";
  return normalizeAuthModeParam(requestedMode) === "signup" ? "signup" : "signin";
}

export function getAuthPageTitle(mode: AuthMode): string {
  return mode === "signup" ? "Create Account" : "Sign In";
}

export function getAuthDocumentTitle(mode: AuthMode): string {
  return `${getAuthPageTitle(mode)} | ${AUTH_PAGE_TITLE_SUFFIX}`;
}
