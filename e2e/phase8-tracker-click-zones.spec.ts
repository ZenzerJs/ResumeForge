import { test, expect, type BrowserContext } from "@playwright/test";

test.describe("Task 8.3 & Task 8.6: Tracker Card Click-Zone & Unified Actions E2E Tests", () => {
  test.beforeEach(async ({ page, request }) => {
    const created = await request.post("/api/jobs", {
      data: {
        company: "Playwright E2E Corp",
        roleTitle: "Senior Automation Engineer",
        rawDescription: "TypeScript, Playwright, CI/CD, Next.js",
        personal: true,
      },
    });
    expect(created.ok()).toBeTruthy();
    const json = await created.json();
    const patch = await request.patch(`/api/jobs/${json.data.id}`, {
      data: { notes: "Apply Link: https://example.com/jobs/12345" },
    });
    expect(patch.ok()).toBeTruthy();

    await page.goto("/tracker");
    await page.waitForSelector("[data-testid^='tracker-job-card-']", { timeout: 15000 });
  });

  test("1. Clicking card row selects job for detail (does NOT open apply URL)", async ({
    page,
    context,
  }) => {
    const cardWithLink = page
      .locator("[data-testid^='tracker-job-card-']")
      .filter({ has: page.locator("a[data-testid^='open-original-btn-']") })
      .first();
    await expect(cardWithLink).toBeVisible();

    let popupTriggered = false;
    const pageListener = () => {
      popupTriggered = true;
    };
    context.on("page", pageListener);

    await cardWithLink.locator("h3").first().click();
    await expect(page.locator("[data-testid='job-detail-pane']")).toBeVisible();

    context.off("page", pageListener);
    expect(popupTriggered).toBe(false);
  });

  test("2. Clicking Tailor Resume does NOT open external popup", async ({ page, context }) => {
    const cardWithLink = page
      .locator("[data-testid^='tracker-job-card-']")
      .filter({ has: page.locator("a[data-testid^='open-original-btn-']") })
      .first();
    await expect(cardWithLink).toBeVisible();

    let popupTriggered = false;
    const pageListener = () => {
      popupTriggered = true;
    };
    context.on("page", pageListener);

    const tailorBtn = cardWithLink.locator("a:has-text('Tailor Resume')").first();
    await tailorBtn.click();
    await page.waitForURL(/\/tailor\?jobId=/, { timeout: 10000 });

    context.off("page", pageListener);
    expect(popupTriggered).toBe(false);
  });

  test("3. Open Posting icon opens external applyUrl in new tab", async ({ page, context }) => {
    const openBtn = page.locator("a[data-testid^='open-original-btn-']").first();
    await expect(openBtn).toBeVisible();

    const popupPromise = context.waitForEvent("page", { timeout: 5000 });
    await openBtn.click();
    const popup = await popupPromise;
    expect(popup).toBeDefined();
    await popup.close();
  });

  test("4. Generate/Open Cover Letter in detail navigates to /tailor with jobId", async ({
    page,
  }) => {
    const card = page.locator("[data-testid^='tracker-job-card-']").first();
    await card.click();
    await expect(page.locator("[data-testid='job-detail-pane']")).toBeVisible();

    const coverBtn = page
      .locator(
        "[data-testid^='generate-cover-letter-btn-'], [data-testid^='open-cover-letter-btn-']",
      )
      .first();
    await expect(coverBtn).toBeVisible();

    await coverBtn.click();
    await page.waitForURL(/\/tailor\?jobId=/, { timeout: 10000 });
    expect(page.url()).toContain("jobId=");
    await expect(page.locator("[data-testid='active-job-header-banner']")).toBeVisible();
  });

  test("5. UI-08: JobListRow uses dedicated selection button and TrackerFeed location filter exposes ARIA combobox", async ({
    page,
  }) => {
    const firstCard = page.locator("[data-testid^='tracker-job-card-']").first();
    // Card container must NOT carry role="button" wrapping sibling interactive controls
    await expect(firstCard).not.toHaveAttribute("role", "button");

    const selectBtn = firstCard.locator("[data-testid^='job-select-btn-']").first();
    await expect(selectBtn).toBeVisible();
    await selectBtn.focus();
    await page.keyboard.press("Enter");
    await expect(selectBtn).toHaveAttribute("aria-pressed", "true");

    // Sibling controls remain directly reachable as siblings
    await expect(firstCard.locator("[data-testid^='job-status-select-']")).toBeVisible();
    await expect(firstCard.locator("[data-testid^='tailor-resume-btn-']")).toBeVisible();

    // Location combobox ARIA attributes & keyboard selection
    const locationInput = page.locator("[data-testid='tracker-location-filter']");
    await expect(locationInput).toHaveAttribute("role", "combobox");
    await locationInput.focus();
    await expect(locationInput).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(locationInput).toHaveAttribute("aria-activedescendant", /tracker-location-listbox-option-1/);
    await page.keyboard.press("Enter");
    await expect(locationInput).toHaveAttribute("aria-expanded", "false");
    expect((await locationInput.inputValue()).length).toBeGreaterThan(0);

    // Escape closes opened listbox cleanly (ArrowDown reopens while already focused)
    await page.keyboard.press("ArrowDown");
    await expect(locationInput).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(locationInput).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("Discover plan", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("demo saves survive reload and open the exact local job while Apply Link opens the posting", async ({
    baseURL,
    browser,
    context,
    page,
  }) => {
    const listing = {
      id: "discover-observatory-901",
      externalId: "901",
      source: "GREENHOUSE",
      companyName: "Example Observatory",
      title: "Observatory Platform Engineer",
      location: "Toronto, ON",
      workplaceType: "REMOTE",
      isCanadianEligible: true,
      description: "Build monitoring systems with TypeScript and PostgreSQL.",
      descriptionHtml: "",
      applyUrl: "https://example.com/jobs/901",
      postedAt: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      trackedJob: { id: "public-catalog-job", status: "SAVED" },
    };
    const stubFeed = async (browserContext: BrowserContext) => {
      await browserContext.route("**/api/demo-config", (route) => route.fulfill({ json: { demoMode: true } }));
      await browserContext.route("**/api/connectors/jobs?*", (route) => route.fulfill({
        json: { success: true, data: [listing], meta: { total: 1, totalPages: 1 } },
      }));
    };
    await stubFeed(context);
    await context.route(listing.applyUrl, (route) => route.fulfill({ body: "Fictional job posting" }));

    const staleTab = await context.newPage();
    // Model a second save submitted before a tab sees the storage update.
    await staleTab.addInitScript(() => {
      window.addEventListener("storage", (event) => event.stopImmediatePropagation());
    });
    await staleTab.goto("/tracker/feed");
    const staleSave = staleTab.getByTestId(`promote-btn-${listing.id}`);
    await expect(staleSave).toBeEnabled();

    await page.goto("/tracker/feed");
    const card = page.getByTestId(`job-card-${listing.id}`);
    const save = card.getByRole("button", { name: "Save to Tracker" });
    const openInTailor = card.getByRole("link", { name: "Open in Tailor" });
    await expect(save).toBeEnabled();
    await expect(openInTailor).toHaveCount(0);
    await card.getByRole("button", { name: listing.title }).click();

    const preview = page.getByRole("dialog");
    await expect(preview.getByRole("heading", { name: listing.title })).toBeVisible();
    await expect(page).toHaveURL(/\/tracker\/feed/);
    await preview.getByRole("button", { name: "Save to Tracker" }).click();
    await expect(preview.getByRole("link", { name: "Open in Tailor" })).toBeVisible();
    await page.keyboard.press("Escape");

    await staleSave.click();
    const savedRows = await page.evaluate((listingId) => {
      const rows = JSON.parse(localStorage.getItem("resumeforge_guest_jobs") ?? "[]");
      return rows.filter((row: { ingestedJobId?: string }) => row.ingestedJobId === listingId);
    }, listing.id);
    expect(savedRows).toEqual([expect.objectContaining({ company: listing.companyName, roleTitle: listing.title })]);
    const tailorPath = `/tailor?jobId=${encodeURIComponent(savedRows[0].id)}`;
    await expect(staleTab.getByTestId(`in-tracker-btn-${listing.id}`)).toHaveAttribute("href", tailorPath);
    await staleTab.close();

    await page.reload();
    await expect(openInTailor).toHaveAttribute("href", tailorPath);
    const popupOpened = context.waitForEvent("page");
    await card.getByRole("link", { name: "Apply Link" }).click();
    const popup = await popupOpened;
    await expect(popup).toHaveURL(listing.applyUrl);
    await popup.close();
    await expect(page).toHaveURL(/\/tracker\/feed/);

    await openInTailor.click();
    await expect(page).toHaveURL(tailorPath);
    await expect(page.getByTestId("active-job-header-banner")).toContainText(listing.title);
    await page.goBack();
    await expect(openInTailor).toHaveAttribute("href", tailorPath);

    const freshContext = await browser.newContext({ baseURL });
    try {
      await stubFeed(freshContext);
      const freshPage = await freshContext.newPage();
      await freshPage.goto("/tracker/feed");
      await expect(freshPage.getByTestId(`promote-btn-${listing.id}`)).toBeEnabled();
    } finally {
      await freshContext.close();
    }
  });
});
