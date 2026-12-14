import { beforeEach, expect, it, vi } from "vitest";
import { clearRecent, recordRecent, resolveRecent } from "@/lib/tailor/recent-items";

const { session, jobs } = vi.hoisted(() => ({
  session: new Map<string, string>(),
  jobs: new Map<string, string>(),
}));
vi.mock("@/lib/workspace-storage", () => ({
  workspaceSession: {
    getItem: (key: string) => session.get(key),
    setItem: (key: string, value: string) => session.set(key, value),
    removeItem: (key: string) => session.delete(key),
  },
  workspaceStorage: { getItem: (key: string) => jobs.get(key) },
  isGuestWorkspace: () => true,
  isDemoWorkspace: () => false,
}));

const resolve = () => resolveRecent(new AbortController().signal);
const refs = () => JSON.parse(session.get("resumeforge_recent_items") ?? "[]");
beforeEach(() => {
  session.clear();
  jobs.clear();
});

it("orders distinct references by last visit and stores no titles", () => {
  recordRecent("variant", "R2");
  recordRecent("job", "J1");
  recordRecent("variant", "R2");
  expect(refs()).toEqual([
    { kind: "variant", id: "R2", openedAt: expect.any(Number) },
    { kind: "job", id: "J1", openedAt: expect.any(Number) },
  ]);
  for (let i = 2; i <= 9; i++) recordRecent("job", "J" + i);
  expect(refs()).toHaveLength(6);
  expect(refs()[5].id).toBe("J4");
});

it("resolves current titles, omits archived or removed jobs and clears only history", async () => {
  const key = "resumeforge_guest_jobs";
  const job = { id: "J1", roleTitle: "Engineer", status: "APPLIED" };
  jobs.set(key, JSON.stringify([job]));
  recordRecent("job", job.id);
  expect((await resolve())[0].title).toBe("Engineer");
  job.roleTitle = "Lead";
  jobs.set(key, JSON.stringify([job]));
  expect((await resolve())[0].title).toBe("Lead");
  jobs.set(key, JSON.stringify([{ ...job, status: "ARCHIVED" }]));
  expect(await resolve()).toEqual([]);
  jobs.clear();
  expect(await resolve()).toEqual([]);
  jobs.set(key, JSON.stringify([job]));
  expect(clearRecent()).toBe(true);
  expect(await resolve()).toEqual([]);
  expect(jobs.get(key)).toBe(JSON.stringify([job]));
});

it("tolerates invalid history and unavailable session storage", async () => {
  session.set("resumeforge_recent_items", "{");
  expect(await resolve()).toEqual([]);
  const write = vi.spyOn(session, "set").mockImplementationOnce(() => { throw new Error("quota"); });
  expect(() => recordRecent("job", "J1")).not.toThrow();
  write.mockRestore();
});
