import { expect, test, type Page } from "@playwright/test";
import { approveReview, mockPatchReview, reviewDialog } from "./fixtures/patch-review";
import { mockReviewWorkspace } from "./fixtures/review-workspace";

const posting = "Software Engineer at Dockside. Develop TypeScript systems for shipments.";
const feedback = (page: Page) => page.getByTestId("get-ai-feedback-btn");
const overview = (page: Page) => page.getByTestId("overview-commentary");

async function extract(page: Page, description: string) {
  await page.getByTestId("jd-textarea").fill(description);
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId("req-skill-TypeScript")).toBeVisible();
  await page.getByTestId("tailor-tab-3-pane").click();
  await expect(feedback(page)).toBeEnabled();
}

async function delayFirstReview(page: Page) {
  await mockReviewWorkspace(page);
  const pending = Promise.withResolvers<void>();
  const delivered = Promise.withResolvers<void>();
  const sends: { description: string; model: string; evidenceRevision: string }[] = [];
  await page.route("**/api/ai/qualitative-review", async route => {
    const { rawDescription, providerConfig, evidenceRevision } = route.request().postDataJSON();
    const index = sends.push({ description: rawDescription, model: providerConfig.model, evidenceRevision });
    if (index === 1) await pending.promise;
    await route.fulfill({ json: { success: true, data: {
      overviewCommentary: `Feedback for request ${index}`,
      categoryFeedbacks: [], bulletFeedbacks: [], jdContextAdjustment: 0,
      adjustmentReasoning: [], detectedAntiPatterns: [], nextStepsAdvice: [],
    } } });
    if (index === 1) delivered.resolve();
  });
  await page.goto("/tailor");
  await extract(page, posting);
  await feedback(page).dblclick();
  await approveReview(page);
  await expect.poll(() => sends.length).toBe(1);
  await expect(feedback(page)).toBeDisabled();
  return {
    sends,
    release: async () => {
      pending.resolve();
      await delivered.promise;
    },
  };
}

test("RF-06 double-click sends once and feedback reopens only with unchanged model and evidence", async ({ page }) => {
  const { sends, release } = await delayFirstReview(page);
  await page.evaluate(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated-draft", newValue: "updated" }));
  });
  await expect(feedback(page)).toBeDisabled();
  await release();
  await expect(overview(page)).toHaveText("Feedback for request 1");
  await feedback(page).click();
  await expect(page.locator(":focus").getByTestId("qualitative-review-panel")).toBeVisible();
  await expect(reviewDialog(page)).toBeHidden();
  await expect(overview(page)).toHaveText("Feedback for request 1");
  expect(sends).toHaveLength(1);

  await page.evaluate(() => {
    const key = "resumeforge_ai_settings";
    const newValue = JSON.stringify({ provider: "ollama", model: "mistral" });
    localStorage.setItem(key, newValue);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
  });
  await expect(overview(page)).toHaveCount(0);
  await feedback(page).click();
  await approveReview(page);
  await expect(overview(page)).toHaveText("Feedback for request 2");
  expect(sends.map(send => send.model)).toEqual(["llama3", "mistral"]);

  const reevaluated = page.waitForResponse("**/api/ats/evaluate");
  const revision = await page.evaluate(() => {
    const value = String(Date.now());
    localStorage.setItem("resumeforge_evidence_revision", value);
    window.dispatchEvent(new CustomEvent("resumeforge:evidence-changed"));
    return value;
  });
  await reevaluated;
  await expect(overview(page)).toHaveCount(0);
  await feedback(page).click();
  await approveReview(page);
  await expect(overview(page)).toHaveText("Feedback for request 3");
  expect(sends[2].evidenceRevision).toBe(revision);
});

test("RF-06 late feedback cannot replace a review for edited job text with the same skills", async ({ page }) => {
  const { sends, release } = await delayFirstReview(page);
  const edited = posting.replace("shipments", "invoices");
  await page.getByTestId("tailor-tab-job-info").click();
  await extract(page, edited);
  await feedback(page).click();
  await approveReview(page);
  await expect(overview(page)).toHaveText("Feedback for request 2");
  await release();
  await feedback(page).click();
  await expect(overview(page)).toHaveText("Feedback for request 2");
  expect(sends.map(send => send.description)).toEqual([posting, edited]);
});

test("RF-06 failed regeneration keeps accepted suggestions and discloses the full retry before sending again", async ({ page }) => {
  await mockReviewWorkspace(page);
  let sends = 0;
  const after = "Used TypeScript to build HarborLedger.";
  await page.route("**/api/ai/generate-patches", route => {
    sends++;
    if (sends === 1) {
      return route.fulfill({ json: { success: true, data: { verified: [{
        id: "patch-example", operation: "MODIFY_BULLET", targetSection: "Experience",
        before: "Built HarborLedger with TypeScript.", after,
        rationale: "Emphasize TypeScript.", confidence: 0.9, evidenceIds: ["example"],
      }], gaps: [] } } });
    }
    return route.fulfill({ json: { success: false, error: "Synthetic failure" } });
  });
  await mockPatchReview(page);
  await page.goto("/editor");
  await expect(page.getByTestId("doc-badge-master")).toBeVisible();
  await page.getByTestId("expand-ai-sidebar-btn").click();
  await page.getByTestId("ai-tab-tailor").click();
  await page.getByPlaceholder(/Paste the job posting/).fill(posting);
  const generate = page.getByRole("button", { name: "Generate Suggestions" });
  const apply = page.getByRole("button", { name: "Apply 1 accepted" });
  await generate.click();
  await approveReview(page);
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(apply).toBeEnabled();
  await generate.click();
  await expect(reviewDialog(page)).toContainText(/full set/i);
  expect(sends).toBe(1);
  await approveReview(page);
  await expect(page.getByText("Could not generate patches. Please try again.")).toBeVisible();
  await expect(page.getByTestId("panel-ai")).toContainText(after);
  await expect(apply).toBeEnabled();
  await generate.click();
  await expect(reviewDialog(page)).toContainText(/full set/i);
  await reviewDialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(generate).toBeEnabled();
  await expect(apply).toBeEnabled();
  expect(sends).toBe(2);
});
