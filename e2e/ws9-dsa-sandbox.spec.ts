import { test, expect } from "@playwright/test";

const twoSumSolution = `function twoSum(nums, target) {
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (map.has(diff)) {
      return [map.get(diff), i];
    }
    map.set(nums[i], i);
  }
  return [];
}`;

test.describe("WS9 In-Browser DSA Execution Sandbox", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/practice?tab=runner");
  });

  test("1. renders default problem Two Sum, constraints, and starter code", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Two Sum", level: 1 })).toBeVisible();

    const problemSelect = page.locator('[data-testid="dsa-problem-select"]');
    await expect(problemSelect).toBeVisible();
    await expect(problemSelect).toHaveValue("two-sum");

    // Constraints & description
    await expect(page.getByRole("heading", { name: "Constraints" })).toBeVisible();
    await expect(page.locator("body")).toContainText("Only one valid answer exists");

    // Starter code editor
    const editor = page.locator('[data-testid="dsa-code-editor"]');
    await expect(editor).toBeVisible();
    const code = await editor.inputValue();
    expect(code).toContain("function twoSum");
  });

  test("2. ranks and displays recommended problems with match reasons from JD", async ({ page }) => {
    await page.getByRole("button", { name: /Match with Job Description/i }).click();
    const jdInput = page.locator('[data-testid="dsa-jd-filter-input"]');
    await expect(jdInput).toBeVisible();

    await jdInput.fill(
      "Senior Distributed Systems Engineer with expertise in graph traversal, scheduling algorithms, and database key-value caching."
    );

    await page.click('[data-testid="dsa-jd-recommend-btn"]');

    const matchReasons = page.locator('[data-testid="dsa-match-reason"]');
    await expect(matchReasons.first()).toBeVisible({ timeout: 5000 });

    const reasonCount = await matchReasons.count();
    expect(reasonCount).toBeGreaterThanOrEqual(1);

    const firstReasonText = await matchReasons.first().textContent();
    expect(firstReasonText?.length).toBeGreaterThan(15);
  });

  test("3. reveals Tier 1 hint on clicking hint toggle", async ({ page }) => {
    const hintContent = page.locator('[data-testid="dsa-hint-content-0"]');
    await expect(hintContent).not.toBeVisible();

    const hintBtn = page.locator('[data-testid="dsa-hint-btn-0"]');
    await expect(hintBtn).toBeVisible();
    await hintBtn.click();

    await expect(hintContent).toBeVisible();
    await expect(hintContent).toContainText("complement");
  });

  test("4. executes valid solution for Two Sum and displays Accepted", async ({ page }) => {
    const editor = page.locator('[data-testid="dsa-code-editor"]');
    await editor.fill(twoSumSolution);

    await page.click('[data-testid="dsa-run-btn"]');

    const statusBadge = page.locator('[data-testid="dsa-execution-status"]');
    await expect(statusBadge).toContainText("Accepted", { timeout: 10000 });
    await expect(statusBadge).toContainText("4 / 4 Passed");
  });

  test("5. captures console.log stdout and displays Wrong Answer on incorrect output", async ({ page }) => {
    const wrongSolutionWithLog = `function twoSum(nums, target) {
  console.log("debug trace target is", target);
  return [0, 0];
}`;

    const editor = page.locator('[data-testid="dsa-code-editor"]');
    await editor.fill(wrongSolutionWithLog);

    await page.click('[data-testid="dsa-run-btn"]');

    const statusBadge = page.locator('[data-testid="dsa-execution-status"]');
    await expect(statusBadge).toContainText("Wrong Answer", { timeout: 10000 });

    const stdoutOutput = page.locator('[data-testid="dsa-stdout-output"]');
    await expect(stdoutOutput).toBeVisible();
    await expect(stdoutOutput).toContainText("debug trace target is 9");

    const actualOutput = page.locator('[data-testid="dsa-test-actual"]');
    await expect(actualOutput).toContainText("[0,0]");
  });

  test("6. executes TypeScript code inside sandboxed iframe and returns Accepted", async ({ page }) => {
    await page.locator('[data-testid="dsa-language-select"]').selectOption("typescript");

    const tsSolution = `
function twoSum(nums: number[], target: number): number[] {
  const seen = new Map<number, number>();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (seen.has(diff)) {
      return [seen.get(diff)!, i];
    }
    seen.set(nums[i], i);
  }
  return [];
}
`;
    await page.locator('[data-testid="dsa-code-editor"]').fill(tsSolution);
    await page.click('[data-testid="dsa-run-btn"]');

    const statusBadge = page.locator('[data-testid="dsa-execution-status"]');
    await expect(statusBadge).toContainText("Accepted", { timeout: 10000 });
    await expect(statusBadge).toContainText("4 / 4 Passed");
  });

  test("7. terminates infinite loop with Time Limit Exceeded and recovers on subsequent run", async ({ page }) => {
    const editor = page.locator('[data-testid="dsa-code-editor"]');
    await editor.fill(`function twoSum(nums, target) {\n  while (true) {}\n}`);
    await page.click('[data-testid="dsa-run-btn"]');

    const statusBadge = page.locator('[data-testid="dsa-execution-status"]');
    await expect(statusBadge).toContainText("Time Limit Exceeded", { timeout: 10000 });

    // Confirm sandbox iframe was cleaned up and subsequent valid run succeeds
    await expect(page.locator('iframe[sandbox="allow-scripts"]')).toHaveCount(0);

    await editor.fill(`
function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (seen.has(diff)) return [seen.get(diff), i];
    seen.set(nums[i], i);
  }
  return [];
}
`);
    await page.click('[data-testid="dsa-run-btn"]');
    await expect(statusBadge).toContainText("Accepted", { timeout: 10000 });
  });

  test("8. isolates submitted code from host DOM, Node globals, origin, and network", async ({ page }) => {
    const probeCode = `
function twoSum(nums, target) {
  let networkBlocked = false;
  try {
    if (typeof XMLHttpRequest === "function") {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", "/api/auth/me", false);
      xhr.send();
    } else {
      networkBlocked = true;
    }
  } catch (e) {
    networkBlocked = true;
  }
  console.log("ISOLATION:", JSON.stringify({
    origin: typeof self !== "undefined" ? self.origin : "none",
    win: typeof window,
    doc: typeof document,
    parent: typeof parent,
    proc: typeof process,
    req: typeof require,
    networkBlocked,
  }));
  return [0, 0];
}
`;
    await page.locator('[data-testid="dsa-code-editor"]').fill(probeCode);
    await page.click('[data-testid="dsa-run-btn"]');

    const statusBadge = page.locator('[data-testid="dsa-execution-status"]');
    await expect(statusBadge).toContainText("Wrong Answer", { timeout: 10000 });

    const stdout = page.locator('[data-testid="dsa-stdout-output"]');
    await expect(stdout).toContainText('"origin":"null"');
    await expect(stdout).toContainText('"win":"undefined"');
    await expect(stdout).toContainText('"doc":"undefined"');
    await expect(stdout).toContainText('"parent":"undefined"');
    await expect(stdout).toContainText('"proc":"undefined"');
    await expect(stdout).toContainText('"req":"undefined"');
    await expect(stdout).toContainText('"networkBlocked":true');
  });

  test("preserves drafts across tabs, problems, languages and reload and resets only the active draft", async ({ page }) => {
    const problem = page.getByRole("combobox", { name: "Select Problem" });
    const language = page.getByRole("combobox", { name: "Language" });
    const editor = page.getByRole("textbox", { name: "Solution code" });
    const starter = await editor.inputValue();
    await editor.fill(twoSumSolution);
    await language.selectOption("typescript");
    await expect(editor).toHaveValue(/function twoSum\(nums: number\[\]/);
    await editor.fill("");
    await language.selectOption("javascript");
    await expect(editor).toHaveValue(twoSumSolution);

    await problem.selectOption("valid-parentheses");
    await expect(editor).toHaveValue(/function isValid/);
    await editor.fill("// Parentheses draft");
    await page.getByRole("tab", { name: "Questions" }).click();
    await expect(page.getByRole("tab", { name: "Questions" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Code Runner" }).click();
    await expect(problem).toHaveValue("valid-parentheses");
    await expect(editor).toHaveValue("// Parentheses draft");
    await page.reload();
    await expect(editor).toHaveValue("// Parentheses draft");

    await problem.selectOption("two-sum");
    await expect(editor).toHaveValue(twoSumSolution);
    const reset = page.getByRole("button", { name: "Reset", exact: true });
    await reset.click();
    const dialog = page.getByRole("dialog", { name: "Reset this solution?" });
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(reset).toBeFocused();
    await expect(editor).toHaveValue(twoSumSolution);
    await reset.click();
    await dialog.getByRole("button", { name: "Reset code" }).click();
    await expect(editor).toHaveValue(starter);
    await page.reload();
    await expect(editor).toHaveValue(starter);
    await language.selectOption("typescript");
    await expect(editor).toHaveValue("");
    await language.selectOption("javascript");
    await problem.selectOption("valid-parentheses");
    await expect(editor).toHaveValue("// Parentheses draft");
  });

  test("keeps drafts in memory when storage writes are blocked", async ({ page }) => {
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("rf:v2:guest:resumeforge_dsa_draft_v1:")) {
          throw new DOMException("Storage unavailable", "QuotaExceededError");
        }
        return setItem.call(this, key, value);
      };
    });
    await page.reload();
    const editor = page.getByRole("textbox", { name: "Solution code" });
    const language = page.getByRole("combobox", { name: "Language" });
    await editor.fill(twoSumSolution);
    await language.selectOption("typescript");
    await expect(editor).toHaveValue(/function twoSum\(nums: number\[\]/);
    await language.selectOption("javascript");
    await expect(editor).toHaveValue(twoSumSolution);
    await page.getByRole("tab", { name: "Questions" }).click();
    await expect(page.getByRole("tab", { name: "Questions" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Code Runner" }).click();
    await expect(editor).toHaveValue(twoSumSolution);
  });

  test("clears in-flight execution when the mounted page URL selects a different problem", async ({ page }) => {
    const editor = page.getByRole("textbox", { name: "Solution code" });
    await editor.fill("function twoSum(nums, target) { while (true) {} }");
    await page.getByRole("button", { name: "Run Code" }).click();
    await expect(page.getByRole("button", { name: "Running…" })).toBeVisible();
    const sandbox = page.locator('iframe[sandbox="allow-scripts"]');
    await expect(sandbox).toHaveCount(1);

    await page.evaluate(() => {
      window.history.pushState(null, "", "/practice?tab=runner&problem=valid-parentheses");
    });
    await expect(page.getByRole("heading", { name: "Valid Parentheses", level: 1 })).toBeVisible();
    await expect(sandbox).toHaveCount(0);
    await expect(page.getByTestId("dsa-execution-status")).toContainText("to test your solution");
    await editor.fill("function isValid(s) { return false; }");
    await page.getByRole("button", { name: "Run Code" }).click();
    await expect(page.getByTestId("dsa-execution-status")).toContainText("Wrong Answer");
  });

  test.describe("mobile runner navigation", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("jumps to each section and allows keyboard travel in both directions from the editor", async ({ page }) => {
      const navigation = page.getByRole("navigation", { name: "Runner sections" });
      const editor = page.getByRole("textbox", { name: "Solution code" });
      const run = page.getByRole("button", { name: "Run Code" });
      const codeLink = navigation.getByRole("link", { name: "Code" });
      await expect(codeLink).toBeInViewport();
      await codeLink.tap();
      const codeHeading = page.getByRole("heading", { name: "Code", exact: true });
      await expect(codeHeading).toBeFocused();
      await expect(codeHeading).toBeInViewport();

      await editor.fill(twoSumSolution);
      await run.focus();
      await page.keyboard.press("Tab");
      await expect(editor).toBeFocused();
      await page.keyboard.press("Control+Enter");
      await expect(page.getByTestId("dsa-execution-status")).toContainText("Accepted");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: /Case 1/ })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(editor).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(run).toBeFocused();
      await expect(editor).toHaveValue(twoSumSolution);

      const resultsLink = navigation.getByRole("link", { name: "Results" });
      await resultsLink.focus();
      await page.keyboard.press("Enter");
      const resultsHeading = page.getByRole("heading", { name: "Results", exact: true });
      await expect(resultsHeading).toBeFocused();
      await expect(resultsHeading).toBeInViewport();

      await navigation.getByRole("link", { name: "Problem" }).tap();
      const problemHeading = page.getByRole("heading", { name: "Two Sum", exact: true });
      await expect(problemHeading).toBeFocused();
      await expect(problemHeading).toBeInViewport();
    });
  });
});
