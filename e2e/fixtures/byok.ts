import { expect, type Page } from "@playwright/test";

// Exercise the actual browser vault; never seed tokens in Web Storage.
// Back to Tailor is a client navigation, so guests do not need durable storage.
export async function configureTailorFixture(
  page: Page,
  options: { jobId?: string; provider?: "gemini" | "openai" } = {},
) {
  const query = new URLSearchParams({ from: "tailor", tab: "job-info" });
  if (options.jobId) query.set("jobId", options.jobId);
  await page.goto(`/settings?${query}`);
  await expect(page.locator("#test-connection-btn")).toBeEnabled();
  const provider = options.provider ?? "gemini";
  await page.selectOption("#provider-select", provider);
  const input = page.locator("#api-key-input");
  const fixture = "synthetic-e2e-key-not-for-provider-use";
  await input.fill(fixture);
  await page.getByTestId("save-key-btn").click();
  await expect(input).toHaveValue("");
  await expect(page.getByTestId("clear-key-btn")).toBeVisible();
  await page.route("**/api/ai/test-connection", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.provider).toBe(provider);
    expect(body.apiKey).toBe(fixture);
    await route.fulfill({ json: { success: true, message: "Synthetic test fixture", latencyMs: 1 } });
  }, { times: 1 });
  await page.locator("#test-connection-btn").click();
  await expect(page.locator("#test-result-banner")).toContainText("Connection Verified");
  await page.getByTestId("settings-back-to-tailor-link").click();
  await expect(page).toHaveURL(/\/tailor(?:\?|$)/, { timeout: 30_000 });
}
