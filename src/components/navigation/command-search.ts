import { buildEditorHref, buildTailorHref, isValidContextId } from "@/lib/tailor/application-context";
import { isGuestWorkspace, isDemoWorkspace, workspaceStorage, workspaceInvalidated } from "@/lib/workspace-storage";

export type Command = { title: string; href: string; group: string; context?: string };
export type LeaveGuard = { message: string; save?: () => boolean };

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function localMatches(key: string, kind: "job" | "evidence", query: string) {
  const rows = JSON.parse(workspaceStorage.getItem(key) ?? "[]");
  if (!Array.isArray(rows)) return [];
  const matches = [];
  for (const row of rows) {
    if (!isValidContextId(row?.id) || text(row.status).toLowerCase() === "archived") continue;
    const title = text(kind === "job" ? row.roleTitle : row.title);
    const context = text(kind === "job" ? row.company : row.organization);
    if (!(title + " " + context).toLowerCase().includes(query)) continue;
    matches.push({ kind, id: row.id, title: title || context, context: title ? context : "" });
    if (matches.length === 3) break;
  }
  return matches;
}

export async function searchCommands(query: string, signal: AbortSignal, signedIn: boolean): Promise<Command[]> {
  if (workspaceInvalidated() || !query.trim()) return [];
  let items: unknown;
  if (isGuestWorkspace() || isDemoWorkspace()) {
    const term = query.trim().toLowerCase();
    items = [
      ...localMatches("resumeforge_guest_jobs", "job", term),
      ...localMatches("resumeforge_guest_evidence", "evidence", term),
    ];
  } else if (signedIn) {
    const response = await fetch("/api/command-search", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }), cache: "no-store", signal,
    });
    if (!response.ok) throw new Error("Search unavailable");
    items = (await response.json()).items;
  }
  if (signal.aborted || workspaceInvalidated() || !Array.isArray(items)) return [];
  const commands: Command[] = [];
  for (const row of items) {
    if (!isValidContextId(row?.id) || !text(row.title)) continue;
    const item = { title: text(row.title), context: text(row.context) };
    switch (row.kind) {
      case "job":
        commands.push({ ...item, group: "Jobs", href: buildTailorHref({ jobId: row.id, tab: "job-info" }) });
        break;
      case "evidence":
        commands.push({ ...item, group: "Evidence", href: "/library?evidenceId=" + encodeURIComponent(row.id) });
        break;
      case "variant":
        commands.push({ ...item, group: "Variants", href: buildEditorHref({ variantId: row.id }) });
        break;
      case "resume":
        commands.push({ ...item, group: "Resumes", href: buildEditorHref({ resumeId: row.id }) });
    }
  }
  return commands;
}
