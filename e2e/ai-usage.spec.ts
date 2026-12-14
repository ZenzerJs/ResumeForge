import { expect, test } from "@playwright/test";
import { approveReview } from "./fixtures/patch-review";
import { mockReviewWorkspace } from "./fixtures/review-workspace";

test("RF-35 rates follow the selected model without a key", async ({ page }) => {
  await page.goto("/settings");
  const usage = page.locator("#ai-usage");
  await expect(usage.getByLabel("Monthly limit")).toBeVisible();
  await page.locator("#provider-select").selectOption("openai");
  const model = page.locator("#model-input");
  if (!await model.isVisible()) await page.getByTestId("advanced-settings-disclosure").locator("summary").click();
  await model.fill("gpt-4.1");
  await expect(usage).toContainText("$2 input");
  await model.fill("gpt-4.1-mini");
  await expect(usage).toContainText(/\$0\.40? input/);
  await expect(page.getByTestId("api-key-input")).toHaveValue("");
});

test("RF-35 warns on a counted attempt, blocks a retry and clears history without resetting the cap", async ({ page }) => {
  await mockReviewWorkspace(page);
  let attempts = 0;
  await page.route("**/api/ai/qualitative-review", route => {
    attempts++;
    return route.fulfill({
      status: 502,
      headers: { "x-rf-input-tokens": "765", "x-rf-output-tokens": "123" },
      json: { success: false, failureKind: "validation" },
    });
  });
  await page.goto("/settings");
  const usage = page.locator("#ai-usage");
  await usage.getByLabel("Warn after").fill("1");
  await usage.getByLabel("Monthly limit").fill("1");
  await usage.getByRole("button", { name: "Save limits" }).click();
  await expect(usage.getByRole("status")).toHaveText("Limits saved in this browser.");

  await page.goto("/tailor");
  await page.getByTestId("jd-textarea").fill("Software Engineer at Dockside. Develop TypeScript systems for shipments.");
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId("req-skill-TypeScript")).toBeVisible();
  await page.getByTestId("tailor-tab-3-pane").click();
  const feedback = page.getByTestId("get-ai-feedback-btn");
  await feedback.click();
  await approveReview(page);
  await expect(page.getByText(/reached your monthly AI request warning/)).toBeVisible();
  await page.getByRole("alert").getByRole("button", { name: "Dismiss" }).click();
  const score = page.getByTestId("ats-score-panel");
  await expect(score).toContainText("The provider returned unreadable feedback");
  await feedback.click();
  await approveReview(page);
  await expect(score).toContainText("Monthly AI request limit reached. Use manual editing or the no-key match score.");
  expect(attempts).toBe(1);

  await page.goto("/settings");
  const row = usage.getByRole("listitem");
  await expect(row).toContainText("765 input / 123 output tokens reported for 1 of 1");
  await expect(row).toContainText("Estimated cost Unknown");
  page.once("dialog", dialog => dialog.accept());
  await usage.getByRole("button", { name: "Clear history" }).click();
  await expect(usage.getByRole("status")).toContainText("Local history cleared");
  await page.reload();
  await expect(usage.getByLabel("Monthly limit")).toHaveValue("1");
  await expect(usage).toContainText("1 / 1 requests");
  await expect(row).toHaveCount(0);
});
