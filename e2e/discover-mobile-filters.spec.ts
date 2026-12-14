import { expect, test, type BrowserContext, type Page } from "@playwright/test";

test.use({
  storageState: { cookies: [], origins: [] }, serviceWorkers: "block",
  viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: "reduce" },
});

const feed = "/tracker/feed";

async function mockFeed(context: BrowserContext) {
  const requests: Record<string, string>[] = [];
  await context.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || request.method() !== "GET") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { success: true, data: null, guest: true } });
    if (url.pathname !== "/api/connectors/jobs") return route.abort();
    const query = Object.fromEntries(url.searchParams);
    requests.push(query);
    const id = String(requests.length);
    return route.fulfill({ json: {
      success: true, hasEvidence: false, meta: { total: 31, totalPages: 2 },
      data: [{
        id, externalId: id, title: "Backend Engineer",
        companyName: "Example Studio", source: "GREENHOUSE", location: "Toronto",
        workplaceType: "REMOTE", isCanadianEligible: true, applyUrl: "https://example.invalid/" + id,
        postedAt: null, createdAt: "2026-09-21T15:00:00Z", fitStatus: "missing-evidence",
        salaryMin: 100000, salaryMax: 140000, salaryCurrency: "CAD",
      }],
    } });
  });
  return requests;
}

const queryOf = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

const trigger = (page: Page) => page.getByRole("button", { name: /^Filters\b/i });
const sheet = (page: Page) => page.getByRole("dialog", { name: /^Filters/i });

test("RF-02-1 first employer and title fit within 500px at 390px", async ({ page, context }) => {
  await mockFeed(context);
  await page.goto(feed);
  const employer = page.getByTestId("job-card-1").getByText("Example Studio", { exact: true });
  const title = page.getByTestId("preview-job-title-1");
  await expect(employer).toBeVisible();
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const employerBottom = await employer.evaluate(el => el.getBoundingClientRect().bottom);
  const titleBottom = await title.evaluate(el => el.getBoundingClientRect().bottom);
  console.log({ employerBottom, titleBottom });
  expect.soft(employerBottom).toBeLessThanOrEqual(500);
  expect(titleBottom).toBeLessThanOrEqual(500);
});

for (const [width, height] of [[320, 740], [720, 450], [768, 1024], [1440, 900]]) {
  const label = width === 720 ? "200% zoom equivalent" : width + "px";
  test(`RF-02-1 controls remain reachable without page overflow at ${label}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await mockFeed(context);
    await page.goto(feed + "?city=toronto&radiusKm=50&minSalary=80000");
    await expect(page.getByTestId("job-card-1")).toBeVisible();
    await expect(page.getByTestId("discover-search-input")).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByTestId("discover-sort-select")).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width >= 768) {
      await expect(trigger(page)).toHaveCount(0);
      await expect(page.getByTestId("discover-city-select")).toBeVisible();
      await expect(page.getByTestId("discover-radius-select")).toBeVisible();
      await expect(page.getByTestId("discover-more-filters-btn")).toBeVisible();
      return;
    }
    await expect(trigger(page)).toBeInViewport({ ratio: 0.99 });
    await trigger(page).click();
    const dialog = sheet(page);
    await expect(dialog).toBeVisible();
    const controls = dialog.locator("button:visible, select:visible");
    for (const control of await controls.all()) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport({ ratio: 0.99 });
    }
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(trigger(page)).toBeFocused();
  });
}

test("RF-02-2 cancel preserves page two and apply commits all changes in one request", async ({ page, context }) => {
  const requests = await mockFeed(context);
  await page.goto(feed + "?page=2");
  await expect(page.getByTestId("job-card-1")).toBeVisible();
  const dialog = sheet(page);
  async function edit() {
    await trigger(page).click({ timeout: 3000 });
    await expect(dialog.getByTestId("discover-city-select")).toHaveValue("ALL");
    await expect(dialog.getByTestId("discover-salary-select")).toHaveValue("0");
    await dialog.getByTestId("discover-city-select").selectOption("toronto");
    await dialog.getByTestId("discover-radius-select").selectOption("50");
    await dialog.getByTestId("discover-salary-select").selectOption("80000");
    expect(queryOf(page)).toEqual({ page: "2" });
    expect(requests).toHaveLength(1);
  }
  await edit();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(queryOf(page)).toEqual({ page: "2" });
  await edit();
  await dialog.getByRole("button", { name: /Apply filters/i }).click();
  await expect(page.getByTestId("job-card-2")).toBeVisible();
  const filters = { city: "toronto", radiusKm: "50", minSalary: "80000" };
  expect(queryOf(page)).toEqual(filters);
  expect(requests).toEqual([expect.objectContaining({ page: "2" }), expect.objectContaining({ ...filters, page: "1" })]);
  await expect(trigger(page)).toHaveAccessibleName(/Filters.*2/i);
});

test("RF-02-3 keyboard focus and live count follow sheet dismissal and chip removal", async ({ page, context }) => {
  const requests = await mockFeed(context);
  await page.goto(feed + "?city=toronto&radiusKm=50&minSalary=80000");
  await expect(page.getByTestId("job-card-1")).toBeVisible();
  const button = trigger(page);
  await button.focus({ timeout: 3000 });
  await page.keyboard.press("Enter");
  await expect(sheet(page)).toBeVisible();
  await expect.poll(() => sheet(page).evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  const count = page.getByRole("status").filter({ hasText: /active filter/i });
  await expect(count).toContainText("2 active filters");
  const chip = page.getByRole("button", { name: /Remove Toronto, ON/i });
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(count).toContainText("1 active filter");
  await expect(page.getByTestId("job-card-2")).toBeVisible();
  expect(queryOf(page)).toEqual({ minSalary: "80000" });
  expect(requests).toHaveLength(2);
});
