import { expect, test } from "@playwright/test";

test("pages the Practice catalog and loads the selected rubric", async ({ page }) => {
  await page.goto("/practice");
  const cards = page.getByTestId("interview-hub-problem-card");
  await expect(cards).toHaveCount(24);
  await page.getByTestId("interview-hub-load-more").click();
  await expect(cards).toHaveCount(48);
  await cards.first().click();
  await expect(page.getByRole("dialog")).toContainText("Two Sum");
  const rubric = page.getByTestId("interview-hub-rubric-guide");
  await expect(rubric).toContainText(/hash/i);
});

test("switches from a deep-linked runner problem to a different catalog", async ({ page }) => {
  await page.goto("/practice?tab=runner&problem=two-sum");
  const select = page.getByTestId("dsa-problem-select");
  await expect(select).toHaveValue("two-sum");
  await select.selectOption("valid-palindrome");
  await expect(select).toHaveValue("valid-palindrome");
  await expect(page.getByRole("heading", { name: "Valid Palindrome", exact: true })).toBeVisible();
  await expect(page.getByTestId("dsa-code-editor")).toHaveValue(/isPalindrome/);
});
