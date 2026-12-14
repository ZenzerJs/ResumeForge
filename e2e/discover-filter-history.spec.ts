import { expect, test, type BrowserContext, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

const feed = "/tracker/feed";
const search = "API & data";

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
        id, externalId: id, title: `${query.search ?? "All roles"} · Page ${query.page}`,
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

async function confirmFilters(page: Page) {
  await expect(page.getByTestId("discover-city-select")).toHaveValue("toronto");
  await expect(page.getByTestId("discover-radius-select")).toHaveValue("50");
  await page.getByTestId("discover-more-filters-btn").click();
  await expect(page.getByTestId("discover-salary-select")).toHaveValue("80000");
  await expect(page.getByTestId("posted-within-7d")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("discover-canadian-toggle")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
}

test("RF-12-2 reload and a copied link start with the same guest filters on the first request", async ({ page, context }) => {
  const requests = await mockFeed(context);
  await context.addInitScript(() => localStorage.setItem("resumeforge_guest_evidence", JSON.stringify([
    { id: "private-evidence", status: "verified", tags: ["PrivateTagRF12"] },
  ])));
  await page.goto(feed);
  await expect(page.getByTestId("job-card-1")).toBeVisible();
  await page.getByTestId("discover-city-select").selectOption("toronto");
  await page.getByTestId("discover-radius-select").selectOption("50");
  await page.getByTestId("discover-more-filters-btn").click();
  await page.getByTestId("discover-salary-select").selectOption("80000");
  await page.getByTestId("posted-within-7d").click();
  await page.getByTestId("discover-canadian-toggle").click();
  await page.keyboard.press("Escape");
  const filters = { city: "toronto", radiusKm: "50", minSalary: "80000", postedWithin: "7d", canadianOnly: "true" };
  await expect.poll(() => requests.at(-1)).toMatchObject(filters);
  const copied = page.url();
  expect(queryOf(page)).toEqual(filters);
  expect(copied).not.toMatch(/private-evidence|PrivateTagRF12|resumeforge|api[_-]?key/i);
  const before = requests.length;
  await page.reload();
  await expect(page.getByTestId("job-card-" + (before + 1))).toBeVisible();
  await confirmFilters(page);
  const other = await context.newPage();
  await other.goto(copied);
  await expect(other.getByTestId("job-card-" + (before + 2))).toBeVisible();
  await confirmFilters(other);
  const expected = { ...filters, page: "1", limit: "30", sort: "auto", view: "text" };
  expect(requests.slice(before)).toEqual([expected, expected]);
});

test("RF-12-3 committed search and pagination restore the matching list on Back, Forward and Clear", async ({ page, context }) => {
  const requests = await mockFeed(context);
  const input = page.getByTestId("discover-search-input");
  const initial = { page: "1", limit: "30", sort: "salary", postedWithin: "all", view: "summary" };
  const second = { ...initial, page: "2" };
  const searched = { ...initial, search };
  async function check(index: number, number: number, text = "") {
    await expect(page.getByTestId("preview-job-title-" + index)).toHaveText(`${text || "All roles"} · Page ${number}`);
    await expect(page.getByTestId("discover-page-indicator")).toContainText(`Page ${number} of 2`);
    await expect(input).toHaveValue(text);
    expect(requests).toHaveLength(index);
  }
  await page.goto(feed + "?sort=salary");
  await check(1, 1);
  await page.getByTestId("discover-page-next").click();
  await check(2, 2);
  expect(queryOf(page)).toEqual({ sort: "salary", page: "2" });
  await input.fill(search);
  await check(3, 1, search);
  expect(queryOf(page)).toEqual({ sort: "salary", q: search });
  await page.goBack();
  await check(4, 2);
  expect(queryOf(page)).toEqual({ sort: "salary", page: "2" });
  await page.goForward();
  await check(5, 1, search);
  expect(queryOf(page)).toEqual({ sort: "salary", q: search });
  await page.getByTestId("discover-clear-filters-btn").click();
  await check(6, 1);
  await expect(page.getByTestId("discover-sort-select")).toHaveValue("newest");
  expect(queryOf(page)).toEqual({});
  expect(requests).toEqual([initial, second, searched, second, searched, { ...initial, sort: "auto" }]);
});
