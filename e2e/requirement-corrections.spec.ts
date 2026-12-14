import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

const posting = "You must submit a portfolio and build interactive prototypes. Figma is a plus. No coding experience required.";

async function extractAsGuest(page: Page) {
  const unexpected: string[] = [];
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    if (request.method() === "GET") {
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
      if (url.pathname === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    }
    unexpected.push(request.method() + " " + url.pathname);
    return route.abort();
  });

  await page.goto("/tailor?new=1");
  await page.getByLabel("Company", { exact: true }).fill("Example Studio");
  await page.getByLabel("Role", { exact: true }).fill("Product Design Intern");
  await page.getByTestId("jd-textarea").fill(posting);
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId(/^req-skill-portfolio$/i)).toBeVisible();
  await expect(page.getByTestId("req-skill-Prototyping")).toBeVisible();
  await expect(page.getByTestId("req-skill-Figma")).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]jobId=guest-job-/);
  return unexpected;
}

async function review(page: Page) {
  const details = page.locator("details").filter({ hasText: "Review sources and corrections" });
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  await expect(details.getByLabel("Classification for Figma")).toBeVisible();
  return details;
}

test("RF-11-3 guest keeps a preferred-to-required correction after Re-Scan and reopening", async ({ page }) => {
  const unexpected = await extractAsGuest(page);
  const details = await review(page);
  const figma = details.getByLabel("Classification for Figma");
  await expect(figma).toHaveValue("preferred");
  await expect(details.getByLabel(/Classification for portfolio/i)).toHaveValue("required");
  await expect(details.getByLabel("Classification for Prototyping")).toHaveValue("required");
  await expect(details.getByLabel(/Classification for coding/i)).toHaveValue("excluded");
  await expect(details).toContainText("interactive prototypes");
  await figma.selectOption("required");
  await expect(page.getByTestId("req-skill-Figma")).toBeVisible();
  await page.getByRole("button", { name: "Re-Scan", exact: true }).click();
  await expect(figma).toHaveValue("required");
  await expect(details.getByText(/Manual correction/i)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("jd-textarea")).toHaveValue(posting);
  await expect(page.getByTestId("req-skill-Figma")).toBeVisible();
  await review(page);
  await expect(figma).toHaveValue("required");
  await expect(details.getByText(/Manual correction/i)).toBeVisible();
  expect(unexpected).toEqual([]);
});

test("RF-11-3 adding a manual requirement in Breakdown survives Re-Scan and reload", async ({ page }) => {
  const unexpected = await extractAsGuest(page);
  const skill = "Motion studies";
  await page.getByTestId("job-subtab-structured").click();
  await page.getByTestId("add-user-requirement-input").fill(skill);
  await page.getByTestId("add-user-requirement-btn").click();
  const added = page.getByTestId("req-skill-" + skill);
  await expect(added).toBeVisible();
  await page.getByRole("button", { name: "Re-Scan", exact: true }).click();
  await expect(added).toBeVisible();
  await page.reload();
  await expect(added).toBeVisible();
  const details = await review(page);
  await expect(details.getByLabel("Classification for " + skill)).toHaveValue("required");
  await expect(details.getByText(/Manual correction/i)).toBeVisible();
  expect(unexpected).toEqual([]);
});
