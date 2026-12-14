import { afterEach, describe, expect, it, vi } from "vitest";

type WorkspaceOwner = "guest" | "demo" | `account:${string}`;

function createStorageMock() {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => entries.set(key, value)),
    removeItem: vi.fn((key: string) => entries.delete(key)),
  };
}

function createBrowserStorage() {
  return {
    localStorage: createStorageMock(),
    sessionStorage: createStorageMock(),
  };
}

type BrowserStorage = ReturnType<typeof createBrowserStorage>;

async function bindNewDocument(browser: BrowserStorage, owner: WorkspaceOwner) {
  vi.resetModules();
  vi.stubGlobal("window", browser);
  const workspace = await import("@/lib/workspace-storage");
  expect(workspace.bindWorkspace(owner)).toBe(true);
  const progression = await import("@/lib/practice/progression");
  return { workspace, progression };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("RF-20 interview practice progression", () => {
  it("RF-20-1 records frozen-clock outcomes, applies review policy, orders review work, and never solves by opening a solution", async () => {
    const browser = createBrowserStorage();
    const { progression } = await bindNewDocument(browser, "account:alice-rf20-u");
    const now = "2026-01-01T12:00:00.000Z";

    const independent = progression.recordAttempt("independent-problem", {
      outcome: "independent",
      confidence: 3,
      usedHints: false,
      targetJobIds: ["job-a"],
    }, now);
    expect(independent).toMatchObject({
      problemId: "independent-problem",
      outcome: "independent",
      confidence: 3,
      usedHints: false,
      targetJobIds: ["job-a"],
      recordedAt: now,
      nextReviewAt: "2026-01-08T12:00:00.000Z",
    });

    const hinted = progression.recordAttempt("hinted-problem", {
      outcome: "with_hints",
      confidence: 2,
      usedHints: true,
    }, now);
    expect(hinted.nextReviewAt).toBe("2026-01-04T12:00:00.000Z");

    const retry = progression.recordAttempt("retry-problem", {
      outcome: "retry",
      confidence: 1,
      usedHints: true,
    }, now);
    expect(retry.nextReviewAt).toBe("2026-01-02T12:00:00.000Z");

    progression.recordSolutionOpened("solution-only-problem", { now });
    expect(progression.listAidViews("solution-only-problem")).toEqual([
      { problemId: "solution-only-problem", kind: "solution", openedAt: now },
    ]);
    expect(progression.getLatestAttemptForProblem("solution-only-problem")).toBeNull();
    expect(progression.getUniqueSolvedCount()).toBe(2);

    const ordered = progression.sortProblemsForReview(
      ["independent-problem", "hinted-problem", "fresh-problem", "retry-problem"],
      progression.listAttemptHistory(),
      "2026-01-05T12:00:00.000Z",
    );
    expect(ordered).toEqual([
      "retry-problem",
      "hinted-problem",
      "fresh-problem",
      "independent-problem",
    ]);

    progression.saveDraft("independent-problem", "python", "# draft");
    progression.resetDraft("independent-problem", "python");
    expect(progression.readDraft("independent-problem", "python", "starter")).toBe("starter");
    expect(progression.getLatestAttemptForProblem("independent-problem")?.outcome).toBe("independent");
    progression.resetAttemptHistory("independent-problem");
    expect(progression.getLatestAttemptForProblem("independent-problem")).toBeNull();
  });

  it("groups due review, verified-gap, and remaining practice suggestions without duplicates", async () => {
    const browser = createBrowserStorage();
    const { progression } = await bindNewDocument(browser, "account:alice-rf20-g");
    const { groupInterviewQuestions } = await import("@/components/interview/interview-hub");
    const question = (id: string, practiceProblemId: string, category: string) => ({
      id,
      practiceProblemId,
      title: practiceProblemId,
      track: "algorithms" as const,
      category,
      difficulty: "Medium" as const,
      companyTags: [],
      sourceSet: "Core 150 Patterns",
      rubricGuide: category,
    });

    progression.recordAttempt("review-problem", {
      outcome: "retry",
      confidence: 1,
      usedHints: true,
    }, "2026-03-01T12:00:00.000Z");

    const groups = groupInterviewQuestions([
      question("q-review", "review-problem", "Graphs"),
      question("q-gap", "gap-problem", "Dynamic Programming"),
      question("q-other", "other-problem", "Arrays"),
    ], {
      records: progression.listAttemptHistory(),
      now: new Date("2026-03-01T12:00:00.000Z"),
      focusSkill: "dynamic",
    });

    expect(groups.map((group) => group.id)).toEqual(["review", "targeted", "all"]);
    expect(groups[0].questions.map((question) => question.id)).toEqual(["q-review"]);
    expect(groups[1].questions.map((question) => question.id)).toEqual(["q-gap"]);
    expect(groups[2].questions.map((question) => question.id)).toEqual(["q-other"]);
  });

  it("RF-20-3 keeps one global solve for two target links and isolates history, drafts, and timers by workspace owner", async () => {
    const browser = createBrowserStorage();
    const alice = await bindNewDocument(browser, "account:alice-rf20-i");
    const first = "2026-02-01T09:00:00.000Z";
    const second = "2026-02-01T09:05:00.000Z";

    alice.progression.recordAttempt("two-sum", {
      outcome: "independent",
      confidence: 3,
      usedHints: false,
      targetJobIds: ["job-alpha"],
    }, first);
    alice.progression.recordAttempt("two-sum", {
      outcome: "independent",
      confidence: 2,
      usedHints: false,
      targetJobIds: ["job-beta"],
    }, second);

    expect(alice.progression.getUniqueSolvedCount()).toBe(1);
    expect(alice.progression.getPracticeProgressSummary()).toEqual({
      solvedCount: 1,
      targetProblemLinks: {
        "job-alpha": ["two-sum"],
        "job-beta": ["two-sum"],
      },
    });

    alice.progression.saveDraft("two-sum", "javascript", "// alice two-sum draft");
    alice.progression.startTimer("two-sum", "javascript", first);
    alice.progression.pauseTimer("two-sum", "javascript", "2026-02-01T09:00:02.500Z");
    expect(alice.progression.readDraft("two-sum", "javascript", "starter")).toBe("// alice two-sum draft");
    expect(alice.progression.getTimerElapsedMs(
      alice.progression.readTimer("two-sum", "javascript"),
      second,
    )).toBe(2500);

    const bob = await bindNewDocument(browser, "account:bob-rf20-i");
    expect(bob.progression.listAttemptHistory()).toEqual([]);
    expect(bob.progression.readDraft("two-sum", "javascript", "starter")).toBe("starter");
    expect(bob.progression.readTimer("two-sum", "javascript")).toBeNull();
    expect(bob.progression.getPracticeProgressSummary()).toEqual({
      solvedCount: 0,
      targetProblemLinks: {},
    });

    const guest = await bindNewDocument(browser, "guest");
    expect(guest.progression.listAttemptHistory()).toEqual([]);
    expect(guest.progression.readDraft("two-sum", "javascript", "starter")).toBe("starter");
    expect(guest.progression.readTimer("two-sum", "javascript")).toBeNull();
  });
});
