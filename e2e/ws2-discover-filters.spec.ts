import { test, expect } from "@playwright/test";

test.describe("WS2 — Discover Page Filters, Geocoding & Blended Sorting", () => {
  test("2.1 Discover feed renders interactive filters and blended sorting options", async ({
    page,
  }) => {
    await page.goto("/tracker/feed");

    const searchInput = page.getByTestId("discover-search-input");
    await expect(searchInput).toBeVisible();

    const citySelect = page.getByTestId("discover-city-select");
    await expect(citySelect).toBeVisible();

    // Default city is ALL, so radius select is not mounted yet
    await expect(page.getByTestId("discover-radius-select")).not.toBeVisible();

    // Select Toronto
    await citySelect.selectOption("toronto");

    // Radius select appears
    const radiusSelect = page.getByTestId("discover-radius-select");
    await expect(radiusSelect).toBeVisible();
    await radiusSelect.selectOption("50");

    // Check Sort Select (primary filter row)
    const sortSelect = page.getByTestId("discover-sort-select");
    await expect(sortSelect).toBeVisible();
    await sortSelect.selectOption("blended");

    // Open "More filters" popover for secondary filters (Salary, Canada Only)
    await page.getByRole("button", { name: /more filters/i }).click();

    // Check Salary Select
    const salarySelect = page.getByTestId("discover-salary-select");
    await expect(salarySelect).toBeVisible();

    // Check Canada Only toggle
    const canadaToggle = page.getByTestId("discover-canadian-toggle");
    await expect(canadaToggle).toBeVisible();
  });
});

test.describe("Discover plan", () => {
  test.use({ hasTouch: true });

  test("the demo feed gives navigation its full row at 390px and supports scrolling at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/demo-config", (route) => route.fulfill({ json: { demoMode: true } }));
    await page.route("**/api/connectors/jobs?*", (route) => route.fulfill({
      json: { success: true, data: [], meta: { total: 0, totalPages: 1 } },
    }));
    await page.goto("/tracker/feed");

    await expect(page.getByText("Preloaded public feed")).toBeVisible();
    await expect(page.getByTestId("sync-connectors-btn")).toHaveCount(0);
    const destinations = ["feed", "all", "applied", "saved", "outcomes"].map((name) =>
      page.getByTestId(`tracker-tab-${name}`),
    );
    for (const destination of destinations) {
      await expect(destination).toBeInViewport({ ratio: 1 });
    }

    await page.setViewportSize({ width: 320, height: 740 });
    await expect(page.getByTestId("tracker-sub-nav-scroll-fade")).toBeVisible();
    const row = await page.getByTestId("tracker-page-title").locator("xpath=..").boundingBox();
    if (!row) throw new Error("Tracker navigation is missing");
    const cdp = await page.context().newCDPSession(page);
    const y = row.y + row.height / 2;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: row.x + row.width - 20, y }],
    });
    for (const distance of [40, 75, 110]) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: row.x + row.width - 20 - distance, y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect(destinations.at(-1)!).toBeInViewport({ ratio: 1 });

    await destinations[0].focus();
    for (const [index, destination] of destinations.entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      await expect(destination).toBeFocused();
      // Allow fractional-pixel rounding at the edge of the scroll container.
      await expect(destination).toBeInViewport({ ratio: 0.99 });
    }
  });

  test("an account can sync from the Discover header and receives sync failures", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/demo-config", (route) => route.fulfill({ json: { demoMode: false } }));
    await page.route("**/api/auth/me", (route) => route.fulfill({
      json: { data: { id: "fixture-viewer", email: "viewer@example.test", username: "viewer" } },
    }));
    await page.route("**/api/connectors/jobs?*", (route) => route.fulfill({
      json: { success: true, data: [], meta: { total: 0, totalPages: 1 } },
    }));
    // Keep the loading state observable until the request has been checked.
    let finishSync!: () => void;
    const syncPending = new Promise<void>((resolve) => { finishSync = resolve; });
    await page.route("**/api/connectors/sync", async (route) => {
      await syncPending;
      await route.fulfill({ status: 500, json: { success: false, error: "Connector sync failed" } });
    });
    await page.goto("/tracker/feed");

    const header = page.getByRole("heading", { name: "Discovered Jobs" }).locator("xpath=ancestor::header");
    const sync = header.getByTestId("sync-connectors-btn");
    await expect(page.getByTestId("tracker-tab-outcomes")).toBeInViewport({ ratio: 1 });
    try {
      await sync.click();
      await expect(sync).toHaveText("Syncing Feeds…");
      await expect(sync).toBeDisabled();
    } finally {
      finishSync();
    }
    await expect(page.getByTestId("discover-notification")).toHaveText("Connector sync failed");
    await expect(sync).toBeEnabled();
  });

  test("keeps owned saved links and recovery after a failed session check", async ({ page }) => {
    const sharedListing = {
      source: "GREENHOUSE",
      companyName: "Example Observatory",
      location: "Toronto, ON",
      description: "Build a monitoring tool.",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    await page.route("**/api/demo-config", (route) => route.fulfill({ json: { demoMode: false } }));
    await page.route("**/api/auth/me", (route) => route.fulfill({ status: 503 }));
    await page.route("**/api/connectors/jobs?*", (route) => {
      const search = new URL(route.request().url()).searchParams.get("search");
      const newListing = { ...sharedListing, id: "new-listing", title: "New role", trackedJob: null };
      const listings = search ? [newListing] : [
        { ...sharedListing, id: "saved-listing", title: "Saved role", trackedJob: { id: "owned-job", status: "SAVED" } },
        newListing,
      ];
      return route.fulfill({ json: {
        success: true,
        data: listings,
        meta: { total: listings.length, totalPages: 1 },
      } });
    });
    await page.route("**/api/connectors/promote", (route) => route.fulfill({
      json: { success: true, data: { id: "new-owned-job", status: "SAVED" } },
    }));
    await page.goto("/tracker/feed");

    await expect(page.getByTestId("in-tracker-btn-saved-listing")).toHaveAttribute("href", "/tailor?jobId=owned-job");
    await expect(page.getByTestId("sync-connectors-btn")).toBeVisible();
    await page.getByTestId("discover-search-input").fill("New role");
    await expect(page.getByTestId("job-card-saved-listing")).toHaveCount(0);
    await expect(page.getByTestId("sync-connectors-btn")).toBeVisible();
    await page.getByTestId("promote-btn-new-listing").click();
    await expect(page.getByTestId("in-tracker-btn-new-listing")).toHaveAttribute("href", "/tailor?jobId=new-owned-job");
  });
});
