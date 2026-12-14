import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifyJobFreshness,
  extractJobIntelligence,
  readJobIntelligenceCorrections,
  reconcilePostingIdentity,
  saveJobIntelligenceCorrection,
} from "@/lib/jobs/job-intelligence";
import { bindWorkspace } from "@/lib/workspace-storage";

function createStorageMock() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("RF-07 · Job intelligence", () => {
  beforeEach(() => {
    const browser = Object.assign(new EventTarget(), {
      localStorage: createStorageMock(),
      sessionStorage: createStorageMock(),
    });
    vi.stubGlobal("window", browser);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("RF-07-1 · keeps J3 and J4 distinct, merges tracking copies of /101, and labels remote residency restrictions accurately", () => {
    const reconciled = reconcilePostingIdentity([
      {
        id: "j3",
        company: "Northwind",
        roleTitle: "Backend Engineer",
        applyUrl: "https://boards.greenhouse.io/northwind/jobs/101",
      },
      {
        id: "j3-tracking",
        company: "Northwind",
        roleTitle: "Backend Engineer",
        applyUrl:
          "https://boards.greenhouse.io/northwind/jobs/101?utm_source=linkedin&gh_src=share123",
      },
      {
        id: "j4",
        company: "Northwind",
        roleTitle: "Backend Engineer",
        applyUrl: "https://boards.greenhouse.io/northwind/jobs/102",
      },
    ]);

    expect(reconciled.canonicalKeyById.get("j3")).toBe(
      reconciled.canonicalKeyById.get("j3-tracking")
    );
    expect(reconciled.canonicalKeyById.get("j3")).not.toBe(
      reconciled.canonicalKeyById.get("j4")
    );
    expect(reconciled.mergedGroups).toHaveLength(2);
    expect(reconciled.mergedGroups[0]?.memberIds).toEqual(["j3", "j3-tracking"]);
    expect(reconciled.mergedGroups[1]?.memberIds).toEqual(["j4"]);

    const intel = extractJobIntelligence({
      jobId: "j-remote",
      rawDescription:
        "Remote — must reside in Canada. Build distributed PostgreSQL services. Docker is nice to have.",
      requiredSkills: ["PostgreSQL"],
      preferredSkills: ["Docker"],
      missingSkills: ["PostgreSQL"],
      now: new Date("2026-12-13T00:00:00Z"),
    });

    expect(intel.workMode).toBe("remote");
    expect(intel.residencyRestricted).toBe(true);
    expect(intel.workplaceLabel).toBe("Remote · Residency restricted");
    expect(intel.workplaceExcerpt).toContain("must reside in Canada");
    expect(intel.constraints.some((c) => c.category === "residency")).toBe(true);
  });

  it("RF-07-2 · assigns distinct states to expired, unreachable, and undated fixtures without closing on timeout", () => {
    const now = new Date("2026-12-13T00:00:00Z");

    const expired = classifyJobFreshness({
      postedDate: "2026-09-01T00:00:00Z",
      capturedAt: "2026-09-01T00:00:00Z",
      lastCheckedAt: "2026-12-13T00:00:00Z",
      fetchStatus: "ok",
      now,
      maxAgeDays: 60,
    });
    const timeoutUnreachable = classifyJobFreshness({
      postedDate: "2026-12-10T00:00:00Z",
      capturedAt: "2026-12-10T00:00:00Z",
      lastCheckedAt: "2026-12-13T00:00:00Z",
      fetchStatus: "timeout",
      now,
    });
    const undated = classifyJobFreshness({
      postedDate: null,
      capturedAt: "2026-12-10T00:00:00Z",
      lastCheckedAt: "2026-12-13T00:00:00Z",
      fetchStatus: "ok",
      now,
    });
    const active = classifyJobFreshness({
      postedDate: "2026-12-10T00:00:00Z",
      capturedAt: "2026-12-10T00:00:00Z",
      lastCheckedAt: "2026-12-13T00:00:00Z",
      fetchStatus: "ok",
      now,
    });

    expect(expired.state).toBe("expired");
    expect(expired.isClosed).toBe(false);
    expect(classifyJobFreshness({ fetchStatus: "closed" }).isClosed).toBe(true);
    expect(expired.canAccessSavedApplication).toBe(true);

    expect(timeoutUnreachable.state).toBe("unreachable");
    expect(timeoutUnreachable.isClosed).toBe(false);
    expect(timeoutUnreachable.canAccessSavedApplication).toBe(true);

    expect(undated.state).toBe("undated");
    expect(undated.isClosed).toBe(false);
    expect(undated.canAccessSavedApplication).toBe(true);

    expect(active.state).toBe("active");
    expect(active.lastCheckedLabel).toBe("2026-12-13 00:00 UTC");
  });

  it("does not convert negated remote or hybrid work into a remote job", () => {
    for (const [rawDescription, expected] of [["Hybrid with remote days", "Hybrid"], ["On-site, not remote", "On-site"]]) {
      expect(extractJobIntelligence({ jobId: "j", rawDescription }).workplaceLabel).toBe(expected);
    }
  });

  it("RF-07-3 · keeps user requirement corrections scoped to the current viewer record only", async () => {
    const aliceStore = createStorageMock();

    // Viewer Alice
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        localStorage: aliceStore,
        sessionStorage: aliceStore,
      })
    );
    // Use unique workspace owner names so bindWorkspace succeeds cleanly per test context
    expect(bindWorkspace("account:alice-rf07")).toBe(true);
    saveJobIntelligenceCorrection("j1", "PostgreSQL", "not_required");

    const aliceCorrections = readJobIntelligenceCorrections("j1");
    expect(aliceCorrections).toEqual({ PostgreSQL: "not_required" });

    const aliceIntel = extractJobIntelligence({
      jobId: "j1",
      rawDescription: "Build APIs with Python and PostgreSQL.",
      requiredSkills: ["Python", "PostgreSQL"],
      missingSkills: ["PostgreSQL"],
      corrections: aliceCorrections,
    });
    expect(aliceIntel.constraints.map((c) => c.label)).toEqual(["Python"]);

    // Rebind a new document to a different account with the same browser storage.
    vi.resetModules();
    const workspace = await import("@/lib/workspace-storage");
    expect(workspace.bindWorkspace("account:bob-rf07")).toBe(true);
    const bob = await import("@/lib/jobs/job-intelligence");
    const bobCorrections = bob.readJobIntelligenceCorrections("j1");
    expect(bobCorrections).toEqual({});
    const bobIntel = extractJobIntelligence({
      jobId: "j1",
      rawDescription: "Build APIs with Python and PostgreSQL.",
      requiredSkills: ["Python", "PostgreSQL"],
      missingSkills: ["PostgreSQL"],
      corrections: bobCorrections,
    });
    expect(bobIntel.constraints.map((c) => c.label)).toEqual(["Python", "PostgreSQL"]);
  });
});
