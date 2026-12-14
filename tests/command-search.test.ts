import { afterEach, expect, it, vi } from "vitest";
import { searchCommands } from "@/components/navigation/command-search";

const state = vi.hoisted(() => ({ guest: true, storage: new Map<string, string>() }));
vi.mock("@/lib/workspace-storage", () => ({
  workspaceStorage: { getItem: (key: string) => state.storage.get(key) },
  workspaceInvalidated: () => false,
  isGuestWorkspace: () => state.guest,
  isDemoWorkspace: () => false,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  state.storage.clear();
  state.guest = true;
});

it("searches only active local labels and organizations without network access", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  state.storage.set("resumeforge_guest_jobs", JSON.stringify([
    { id: "J1", company: "Acme", roleTitle: "Engineer" },
    { id: "J2", company: "Acme", status: "ARCHIVED" },
    { id: "J3", rawDescription: "Acme" },
    { id: "../J4", roleTitle: "Acme" },
  ]));
  state.storage.set("resumeforge_guest_evidence", JSON.stringify([
    { id: "E1", title: "Acme launch" },
    { id: "E2", title: "Acme", status: "archived" },
    { id: "E3", verifiedSummary: "Acme" },
  ]));
  const results = await searchCommands("ACME", new AbortController().signal, false);
  expect(results.map(item => item.href)).toEqual(["/tailor?jobId=J1&tab=job-info", "/library?evidenceId=E1"]);
  expect(fetch).not.toHaveBeenCalled();
});

it("builds trusted editor destinations and ignores stale or malformed responses", async () => {
  state.guest = false;
  const controller = new AbortController();
  vi.stubGlobal("fetch", async () => Response.json({ items: [
    { id: "V1", title: "Role", kind: "variant", href: "/other" },
    { id: "R1", title: "Master", kind: "resume" },
    { id: "invalid/id", title: "Broken", kind: "job" },
    { id: "E1", title: "Other", kind: "unknown" },
  ] }));
  expect((await searchCommands("r", controller.signal, true)).map(item => item.href))
    .toEqual(["/editor?variantId=V1", "/editor?resumeId=R1"]);
  const pending = searchCommands("r", controller.signal, true);
  controller.abort();
  expect(await pending).toEqual([]);
});
