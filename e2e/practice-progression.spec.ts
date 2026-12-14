import { expect, test } from "@playwright/test";

test.describe("RF-20 interview practice progression", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/practice?tab=runner&problem=two-sum");
  });

  test("RF-20-2 preserves per-language drafts and timers across reload while reset keeps confirmed attempt history semantics", async ({ page }) => {
    const language = page.getByTestId("dsa-language-select");
    const editor = page.getByTestId("dsa-code-editor");
    const timerValue = page.getByTestId("dsa-timer-value");

    await language.selectOption("python");
    await expect(editor).toHaveValue(/def twoSum/);
    const pythonStarter = await editor.inputValue();
    const pythonDraft = "# RF-20 python draft";
    await editor.fill(pythonDraft);
    await page.getByTestId("dsa-timer-start").click();
    await page.waitForTimeout(1100);
    await page.getByTestId("dsa-timer-pause").click();
    await expect(timerValue).not.toHaveText("00:00");
    const pythonTimer = (await timerValue.textContent())?.trim() || "";

    await language.selectOption("javascript");
    await expect(editor).toHaveValue(/function twoSum/);
    const javascriptStarter = await editor.inputValue();
    const javascriptDraft = "// RF-20 javascript draft";
    await editor.fill(javascriptDraft);
    await page.getByTestId("dsa-timer-start").click();
    await page.waitForTimeout(1100);
    await page.getByTestId("dsa-timer-pause").click();
    await expect(timerValue).not.toHaveText("00:00");
    const javascriptTimer = (await timerValue.textContent())?.trim() || "";

    await page.reload();
    await expect(editor).toHaveValue(javascriptDraft);
    await expect(timerValue).toHaveText(javascriptTimer);

    await language.selectOption("python");
    await expect(editor).toHaveValue(pythonDraft);
    await expect(timerValue).toHaveText(pythonTimer);

    await language.selectOption("javascript");
    await expect(editor).toHaveValue(javascriptDraft);
    await expect(timerValue).toHaveText(javascriptTimer);
    expect(pythonStarter).not.toBe(javascriptStarter);

    await page.getByTestId("dsa-confidence-high").click();
    await page.getByTestId("dsa-outcome-independent").click();
    await expect(page.getByTestId("dsa-latest-outcome")).toContainText("Solved independently");
    await expect(page.getByTestId("dsa-latest-outcome")).toContainText("Confidence: High");
    await expect(page.getByTestId("dsa-next-review")).toContainText("Next review:");
    await expect(page.getByTestId("dsa-global-solved-count")).toHaveText("1 solved");

    await page.getByTestId("dsa-reset-btn").click();
    await page.getByRole("dialog", { name: "Reset this solution?" }).getByRole("button", { name: "Reset code" }).click();
    await expect(editor).toHaveValue(javascriptStarter);
    await expect(page.getByTestId("dsa-latest-outcome")).toContainText("Solved independently");
    await expect(page.getByTestId("dsa-global-solved-count")).toHaveText("1 solved");

    await page.getByTestId("dsa-clear-history-btn").click();
    const cancelClearDialog = page.getByRole("dialog", { name: "Clear attempt history?" });
    await cancelClearDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("dsa-latest-outcome")).toContainText("Solved independently");

    await page.getByTestId("dsa-clear-history-btn").click();
    await page.getByRole("dialog", { name: "Clear attempt history?" }).getByRole("button", { name: "Clear history" }).click();
    await expect(page.getByTestId("dsa-latest-outcome")).toContainText("No outcome recorded yet");
    await expect(page.getByTestId("dsa-global-solved-count")).toHaveText("0 solved");
  });
});
