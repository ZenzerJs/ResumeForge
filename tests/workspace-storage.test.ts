import { afterEach, expect, it, vi } from "vitest";

const source = "resumeforge_typst_source";
function memory() {
  const entries = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => entries.set(key, value)),
    removeItem: vi.fn((key: string) => entries.delete(key)),
  };
}

async function newDocument() {
  vi.resetModules();
  return import("@/lib/workspace-storage");
}

afterEach(() => vi.unstubAllGlobals());

it("does not fall back to another store when browser storage is blocked", async () => {
  const localStorage = memory();
  localStorage.setItem(source, "malformed {");
  vi.stubGlobal("window", {
    localStorage,
    get sessionStorage() { throw new DOMException("Storage unavailable", "SecurityError"); },
  });
  const doc = await newDocument();
  doc.bindWorkspace("account:blocked");
  expect(doc.workspaceStorage.getItem(source)).toBeNull();
  expect(() => doc.workspaceStorage.setItem(source, "account edit")).toThrow("Storage unavailable");
  expect(localStorage.getItem).not.toHaveBeenCalled();
  expect(localStorage.getItem(source)).toBe("malformed {");
});

it("rejects contradictory session payloads without unlocking a draft", async () => {
  const localStorage = memory();
  vi.stubGlobal("window", { localStorage });
  const doc = await newDocument();
  const { fetchSessionPayload } = await import("@/components/auth/session-user");
  for (const payload of [
    { success: false, guest: true, data: null },
    { guest: true, data: { id: "a" } },
    { guest: false, data: null },
    { data: { id: " " } },
    null,
  ]) {
    vi.stubGlobal("fetch", async (url: string) => Response.json(
      url === "/api/demo-config" ? { demoMode: false } : payload
    ));
    expect((await fetchSessionPayload()).error).toBe(true);
    doc.workspaceStorage.setItem(source, "unexpected");
  }
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it("quarantines legacy sources regardless of flags and blocks unresolved or stale writes", async () => {
  const localStorage = memory();
  vi.stubGlobal("window", { localStorage });
  localStorage.setItem(source, "ambiguous");
  localStorage.setItem("resumeforge_has_guest_draft", "true");
  const doc = await newDocument();
  doc.workspaceStorage.setItem(source, "pending");
  expect(doc.workspaceStorage.getItem(source)).toBeNull();
  expect(localStorage.getItem).not.toHaveBeenCalled();
  expect(doc.bindWorkspace("guest")).toBe(true);
  expect(doc.workspaceStorage.getItem(source)).toBeNull();
  doc.workspaceStorage.setItem(source, "new");
  doc.invalidateWorkspace();
  expect(doc.bindWorkspace("account:b")).toBe(false);
  doc.workspaceStorage.setItem(source, "late");
  expect(doc.guestMigrationStorage.getItem(source)).toBeNull();
  expect(localStorage.getItem("resumeforge_guest_source_v2")).toBe("new");
  expect(localStorage.getItem(source)).toBe("ambiguous");
});

it("keeps guest imports explicit and separates account, practice, job, chat and demo state", async () => {
  const localStorage = memory();
  vi.stubGlobal("window", { localStorage, sessionStorage: memory() });
  localStorage.setItem("resumeforge_guest_source_v2", "guest");
  localStorage.setItem("resumeforge_guest_jobs", "guest jobs");
  const a = await newDocument();
  a.bindWorkspace("account:a");
  expect(a.workspaceStorage.getItem(source)).toBeNull();
  expect(a.guestMigrationStorage.getItem(source)).toBe("guest");
  expect(a.workspaceStorage.getItem("resumeforge_guest_jobs")).toBeNull();
  a.workspaceStorage.removeItem("resumeforge_guest_jobs");
  expect(localStorage.getItem("resumeforge_guest_jobs")).toBe("guest jobs");
  a.workspaceStorage.setItem(source, "edited");
  a.workspaceStorage.setItem("resumeforge_dsa_draft_v1:p", "answer");
  a.workspaceSession.setItem("resumeforge_active_job_id", "job");
  a.workspaceSession.setItem("chat", "messages");
  expect(a.bindWorkspace("account:b")).toBe(false);
  expect(a.workspaceStorage.getItem(source)).toBe("edited");
  expect(localStorage.setItem).toHaveBeenCalledTimes(2);
  for (const scope of ["account:b", "demo", "guest"] as const) {
    const next = await newDocument();
    next.bindWorkspace(scope);
    expect(next.workspaceStorage.getItem(source)).toBe(scope === "guest" ? "guest" : null);
    expect(next.workspaceStorage.getItem("resumeforge_dsa_draft_v1:p")).toBeNull();
    expect(next.workspaceSession.getItem("resumeforge_active_job_id")).toBeNull();
    expect(next.workspaceSession.getItem("chat")).toBeNull();
  }
});
