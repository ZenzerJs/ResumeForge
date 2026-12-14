import { workspaceSession, workspaceStorage, isGuestWorkspace, isDemoWorkspace } from "@/lib/workspace-storage";
import { isValidContextId } from "./application-context";

const key = "resumeforge_recent_items";
const limit = 6;
type Kind = "job" | "variant";
type Recent = { kind: Kind; id: string; openedAt: number };
export type RecentTitle = Pick<Recent, "kind" | "id"> & { title: string };

function readRecent(): Recent[] {
  try {
    const rows: unknown = JSON.parse(workspaceSession.getItem(key) ?? "[]");
    if (!Array.isArray(rows)) return [];
    const valid: Recent[] = [];
    for (const row of rows) {
      if (!row || !["job", "variant"].includes(row.kind) || !isValidContextId(row.id) ||
          !Number.isSafeInteger(row.openedAt) || valid.some(r => r.kind === row.kind && r.id === row.id)) continue;
      valid.push({ kind: row.kind, id: row.id, openedAt: row.openedAt });
      if (valid.length === limit) break;
    }
    return valid;
  } catch { return []; }
}

export function recordRecent(kind: Kind, id: string) {
  if (!isValidContextId(id)) return;
  const previous = readRecent().filter(item => item.kind !== kind || item.id !== id);
  const next = [{ kind, id, openedAt: Date.now() }, ...previous].slice(0, limit);
  try {
    workspaceSession.setItem(key, JSON.stringify(next));
  } catch { /* Navigation must work without browser storage. */ }
}

export function clearRecent() {
  try {
    workspaceSession.removeItem(key);
    return !workspaceSession.getItem(key);
  } catch { return false; }
}

export async function resolveRecent(signal: AbortSignal): Promise<RecentTitle[]> {
  const refs = readRecent();
  if (!refs.length) return [];
  if (isGuestWorkspace() || isDemoWorkspace()) {
    const jobs = JSON.parse(workspaceStorage.getItem("resumeforge_guest_jobs") ?? "[]");
    if (!Array.isArray(jobs)) return [];
    return refs.flatMap(({ kind, id }) => {
      if (kind !== "job") return [];
      const job = jobs.find(row => row?.id === id && row.status !== "ARCHIVED");
      if (!job) return [];
      const role = typeof job.roleTitle === "string" ? job.roleTitle.trim() : "";
      const company = typeof job.company === "string" ? job.company.trim() : "";
      return [{ kind, id, title: role && company ? role + " (" + company + ")" : role || company || "Untitled job" }];
    });
  }
  const params = new URLSearchParams();
  for (const { kind, id } of refs) params.append(kind, id);
  const res = await fetch("/api/recent?" + params, { signal, cache: "no-store" });
  if (!res.ok) throw new Error("Recent items unavailable");
  const { items } = await res.json();
  if (!Array.isArray(items)) return [];
  return refs.flatMap(({ kind, id }) => {
    const row = items.find(item => item?.kind === kind && item.id === id);
    return typeof row?.title === "string" ? [{ kind, id, title: row.title }] : [];
  });
}
