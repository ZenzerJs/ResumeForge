import { bindWorkspace, invalidateWorkspace, workspaceInvalidated } from "@/lib/workspace-storage";

export type SessionUser = {
  id: string;
  email: string;
  username: string;
};

export type SessionPayload = {
  success?: boolean;
  data?: SessionUser | null;
  guest?: boolean;
  error?: boolean;
};

const SESSION_TTL_MS = 3000;
let inflight: Promise<SessionPayload> | null = null;
let fetchedAt = 0;

export type DemoConfig = {
  demoMode: boolean;
  signupEnabled?: boolean;
  persistence?: string;
  ai?: string;
};

const DEMO_CONFIG_TTL_MS = 30_000;
const DEFAULT_DEMO_CONFIG: DemoConfig = { demoMode: false, signupEnabled: true };
let demoInflight: Promise<DemoConfig> | null = null;
let demoFetchedAt = 0;

/** One shared /api/demo-config request across nav, shell, and workspace callers. */
export function fetchDemoConfig(): Promise<DemoConfig> {
  if (demoInflight && Date.now() - demoFetchedAt < DEMO_CONFIG_TTL_MS) return demoInflight;
  demoFetchedAt = Date.now();
  demoInflight = fetch("/api/demo-config")
    .then(async (res) => (res.ok ? ((await res.json()) as DemoConfig) : DEFAULT_DEMO_CONFIG))
    .catch(() => DEFAULT_DEMO_CONFIG);
  return demoInflight;
}

export function resetDemoConfigCache(): void {
  demoInflight = null;
  demoFetchedAt = 0;
}

export const SESSION_CHANGED = "resumeforge_session_changed";
const UNKNOWN: SessionPayload = { data: null, guest: false, error: true };
let pending = false;

export function leaveWorkspace(announce = false) {
  if (workspaceInvalidated()) return;
  window.dispatchEvent(new Event("resumeforge:leaving-workspace"));
  invalidateWorkspace();
  inflight = null;
  document.body.hidden = true;
  if (announce) {
    try {
      localStorage.setItem(SESSION_CHANGED, crypto.randomUUID());
    } catch {
      try {
        const channel = new BroadcastChannel(SESSION_CHANGED);
        channel.postMessage("changed");
        channel.close();
      } catch {
        // Focus revalidation still works if the browser blocks both channels.
      }
    }
  } else {
    window.location.reload();
  }
}

/** Share pending checks. Revalidate on focus without retargeting a mounted editor. */
export function fetchSessionPayload(refresh = false): Promise<SessionPayload> {
  if (workspaceInvalidated()) return Promise.resolve(UNKNOWN);
  if (inflight && (pending || (!refresh && Date.now() - fetchedAt < SESSION_TTL_MS))) return inflight;
  pending = true;
  const request = Promise.all([
    fetch("/api/auth/me", { cache: "no-store" }).then(async (res): Promise<SessionPayload> =>
      res.ok ? res.json() : UNKNOWN
    ).catch(() => UNKNOWN),
    typeof window === "undefined" ? DEFAULT_DEMO_CONFIG : fetchDemoConfig(),
  ]).then(([session, config]): SessionPayload => {
    if (inflight !== request) return UNKNOWN;
    pending = false;
    const id = session?.data?.id;
    const valid = session && !session.error && session.success !== false;
    const account = valid && !session.guest && typeof id === "string" && id.trim()
      ? `account:${encodeURIComponent(id)}` as const : null;
    const guest = valid && session.guest === true && session.data === null;
    if (!config.demoMode && !account && !guest) {
      inflight = null;
      return UNKNOWN;
    }
    if (typeof window !== "undefined" && !bindWorkspace(
      config.demoMode ? "demo" : account ?? "guest"
    )) {
      leaveWorkspace();
      return UNKNOWN;
    }
    fetchedAt = Date.now();
    return config.demoMode ? { data: null, guest: true } : session;
  });
  inflight = request;
  return request;
}

export async function fetchSessionUser(): Promise<SessionUser | null> {
  const json = await fetchSessionPayload();
  return json?.data ?? null;
}

export async function signOutAndRedirect(path = "/") {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    leaveWorkspace(true);
    window.location.assign(path);
  }
}

export function usernameInitial(username: string): string {
  const trimmed = username.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : "R";
}
