import { lockForLogout } from "@/lib/byok-vault";

export type SessionUser = {
  id: string;
  email: string;
  username: string;
};

export type SessionPayload = {
  data?: SessionUser | null;
  guest?: boolean;
  error?: boolean;
};

export const SESSION_TTL_MS = 45_000;
export const FOCUS_REVALIDATE_MIN_MS = 30_000;
let inflight: Promise<SessionPayload> | null = null;
let cachedSession: SessionPayload | null = null;
let fetchedAt = 0;

export type DemoConfig = {
  demoMode: boolean;
  signupEnabled?: boolean;
  persistence?: string;
  ai?: string;
};

const DEMO_CONFIG_TTL_MS = 60_000;
const DEFAULT_DEMO_CONFIG: DemoConfig = { demoMode: false, signupEnabled: true };
let demoInflight: Promise<DemoConfig> | null = null;
let cachedDemoConfig: DemoConfig | null = null;
let demoFetchedAt = 0;

/** Seed client demo-config cache from SSR props (no-op on the server). */
export function seedDemoConfigCache(config: DemoConfig): void {
  if (typeof window === "undefined") return;
  cachedDemoConfig = config;
  demoInflight = Promise.resolve(config);
  demoFetchedAt = Date.now();
}

export function getCachedDemoConfig(): DemoConfig | null {
  if (typeof window === "undefined") return null;
  if (cachedDemoConfig && Date.now() - demoFetchedAt < DEMO_CONFIG_TTL_MS) {
    return cachedDemoConfig;
  }
  return null;
}

/** One shared /api/demo-config request across nav, shell, and workspace callers. */
export function fetchDemoConfig(): Promise<DemoConfig> {
  if (demoInflight && Date.now() - demoFetchedAt < DEMO_CONFIG_TTL_MS) return demoInflight;
  demoFetchedAt = Date.now();
  demoInflight = fetch("/api/demo-config")
    .then(async (res) => {
      const config = res.ok ? ((await res.json()) as DemoConfig) : DEFAULT_DEMO_CONFIG;
      cachedDemoConfig = config;
      return config;
    })
    .catch(() => DEFAULT_DEMO_CONFIG);
  return demoInflight;
}

export function resetDemoConfigCache(): void {
  demoInflight = null;
  cachedDemoConfig = null;
  demoFetchedAt = 0;
}

/** Seed client session cache from SSR props (no-op on the server). */
export function seedSessionCache(payload: SessionPayload): void {
  if (typeof window === "undefined") return;
  cachedSession = payload;
  inflight = Promise.resolve(payload);
  fetchedAt = Date.now();
}

export function getCachedSessionPayload(): SessionPayload | null {
  if (typeof window === "undefined") return null;
  if (cachedSession && Date.now() - fetchedAt < SESSION_TTL_MS) {
    return cachedSession;
  }
  return null;
}

export function invalidateSessionCache(): void {
  inflight = null;
  cachedSession = null;
  fetchedAt = 0;
}

/** One shared /api/auth/me request per TTL window (nav, banner, and shell all read it). */
export function fetchSessionPayload(options?: { forceRefresh?: boolean }): Promise<SessionPayload> {
  if (!options?.forceRefresh && inflight && Date.now() - fetchedAt < SESSION_TTL_MS) {
    return inflight;
  }
  fetchedAt = Date.now();
  const request = fetch("/api/auth/me")
    .then(async (res) => {
      if (!res.ok) {
        if (inflight === request) inflight = null;
        return { data: null, guest: false, error: true } as SessionPayload;
      }
      const payload = (await res.json()) as SessionPayload;
      cachedSession = payload;
      return payload;
    })
    .catch(() => {
      if (inflight === request) inflight = null;
      return { data: null, guest: false, error: true } as SessionPayload;
    });
  inflight = request;
  return request;
}

/** Throttled focus revalidation (>=30s) so tab switches don't hammer /api/auth/me. */
export function revalidateSessionOnFocus(): Promise<SessionPayload> | null {
  if (typeof window === "undefined") return null;
  if (Date.now() - fetchedAt < FOCUS_REVALIDATE_MIN_MS) {
    return null;
  }
  return fetchSessionPayload({ forceRefresh: true });
}

export async function fetchSessionUser(): Promise<SessionUser | null> {
  const json = await fetchSessionPayload();
  return json?.data ?? null;
}

export async function signOutAndRedirect(path = "/") {
  lockForLogout(true);
  invalidateSessionCache();
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    lockForLogout(false);
    window.location.assign(path);
  }
}

export function usernameInitial(username: string): string {
  const trimmed = username.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : "R";
}
