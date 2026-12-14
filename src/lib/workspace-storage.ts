type Owner = "guest" | "demo" | `account:${string}`;
type BrowserStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Bind once per document. A late autosave must never follow an account change.
let owner: Owner | null = null;
let invalidated = false;

export function bindWorkspace(next: Owner): boolean {
  if (typeof window === "undefined" || invalidated) return false;
  if (owner && owner !== next) return false;
  owner = next;
  return true;
}

export function invalidateWorkspace() {
  invalidated = true;
  owner = null;
}

export function workspaceInvalidated() {
  return invalidated;
}

// Only non-content counters are shared across tabs for an account.
export function usageStorageKey() {
  return owner ? scopedKey(owner, "ai-usage") : null;
}

export function isDemoWorkspace() {
  return owner === "demo";
}

export function isGuestWorkspace() {
  return owner === "guest";
}

// The old source can belong to anyone, even when a migration flag is set.
// Never read, rename or delete it. Only dedicated guest collections predate v2.
function scopedKey(scope: Owner, key: string) {
  if (scope === "guest") {
    if (key === "resumeforge_typst_source") return "resumeforge_guest_source_v2";
    if (key === "resumeforge_guest_jobs" || key === "resumeforge_guest_evidence") return key;
  }
  return `rf:v2:${scope}:${key}`;
}

function store(kind: "local" | "session" | "migration"): BrowserStore {
  function target(key: string): [Storage, string] | null {
    if (!owner) return null;
    const scope = kind === "migration" ? "guest" : owner;
    const account = scope.startsWith("account:");
    if (account && /^resumeforge_(guest_|has_guest_|migration_|draft_migrated|demo_)/.test(key)) return null;
    // Keep account edits tab-local. Saved masters are loaded from Postgres.
    const storage = kind === "session" || account ? window.sessionStorage : window.localStorage;
    return [storage, scopedKey(scope, key)];
  }
  return {
    getItem(key) {
      try {
        const entry = target(key);
        return entry ? entry[0].getItem(entry[1]) : null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      const entry = target(key);
      if (entry) entry[0].setItem(entry[1], value);
    },
    removeItem(key) {
      const entry = target(key);
      if (entry) entry[0].removeItem(entry[1]);
    },
  };
}

export const workspaceStorage = store("local");
export const workspaceSession = store("session");
// Only the import prompt may inspect a guest draft while signed in.
export const guestMigrationStorage = store("migration");
