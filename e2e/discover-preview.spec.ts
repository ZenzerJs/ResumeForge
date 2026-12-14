import { expect, test, type Page } from "@playwright/test";

test.use({
  storageState: { cookies: [], origins: [] }, serviceWorkers: "block",
  viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "reduce" },
});

const jobs = Array.from({ length: 30 }, (_, index) => {
  const id = String(index + 1);
  return {
    id, externalId: id, title: "Backend Engineer " + id, companyName: "Example Studio",
    source: "GREENHOUSE", location: "Toronto", workplaceType: "REMOTE",
    isCanadianEligible: true, applyUrl: "https://example.invalid/jobs/" + id,
    postedAt: null, createdAt: "2026-09-21T15:00:00Z", fitStatus: "missing-evidence",
    salaryMin: 100000, salaryMax: 140000, salaryCurrency: "CAD",
  };
});

const description = (id: string) => `Posting ${id}. Build Python APIs for the customer team. PostgreSQL experience is required.`;

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

async function feed(page: Page, pending: Partial<Record<string, Promise<void>>> = {}) {
  const lists: Record<string, string>[] = [];
  const details: string[] = [];
  const writes: string[] = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    if (request.method() !== "GET") {
      writes.push(url.pathname);
      return route.abort();
    }
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { success: true, data: null, guest: true } });
    if (url.pathname !== "/api/connectors/jobs") return route.abort();
    const id = url.searchParams.get("id");
    if (id) {
      details.push(id);
      if (pending[id]) {
        await pending[id];
        if (id === "3") return route.fulfill({ status: 503 });
      }
      return route.fulfill({ json: { success: true, data: { id, description: description(id) } } });
    }
    lists.push(Object.fromEntries(url.searchParams));
    return route.fulfill({ json: {
      success: true, data: jobs, hasEvidence: false, meta: { total: 60, totalPages: 2 },
    } });
  });
  await page.goto("/tracker/feed?page=2&city=toronto&radiusKm=50");
  await expect(page.getByTestId(/^job-card-/)).toHaveCount(30);
  expect(lists).toEqual([expect.objectContaining({
    page: "2", city: "toronto", radiusKm: "50", limit: "30", view: "summary",
  })]);
  expect(details).toEqual([]);
  return { lists, details, writes, dialog: page.getByRole("dialog") };
}

test("RF-30-1 closing after Next restores the selected title, list position, filters and page", async ({ page }) => {
  const { lists, details, dialog } = await feed(page);
  const initial = page.url();
  const title = page.getByTestId("preview-job-title-24");
  const selected = page.getByTestId("preview-job-title-25");
  await title.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const top = () => title.evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await title.click();
  await expect(dialog).toContainText(description("24"));
  await dialog.getByRole("button", { name: "Next job" }).click();
  await expect(dialog).toContainText(description("25"));
  await dialog.getByRole("button", { name: "Previous job" }).click();
  await expect(dialog).toContainText(description("24"));
  await dialog.getByRole("button", { name: "Next job" }).click();
  await expect(dialog).toContainText(description("25"));
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(selected).toBeFocused();
  await expect(selected).toBeInViewport();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  expect(page.url()).toBe(initial);
  await expect(page.getByTestId("discover-page-indicator")).toContainText("Page 2 of 2");
  await expect(page.getByTestId("discover-city-select")).toHaveValue("toronto");
  await expect(page.getByTestId("discover-radius-select")).toHaveValue("50");
  expect(lists).toHaveLength(1);
  expect(details).toEqual(["24", "25"]);
});

test("RF-30-2 a late failure cannot replace the next job and Save shares its pending detail request", async ({ page }) => {
  const third = gate();
  const fourth = gate();
  const { dialog, details, writes } = await feed(page, { 3: third.wait, 4: fourth.wait });
  try {
    await page.getByTestId("preview-job-title-3").click();
    await expect.poll(() => details).toEqual(["3"]);
    await dialog.getByRole("button", { name: "Next job" }).click();
    await expect.poll(() => details).toEqual(["3", "4"]);
    await expect(dialog).toHaveAccessibleName(/Backend Engineer 4/);
    const save = dialog.getByRole("button", { name: "Save to Tracker" });
    await save.click();
    await expect(save).toBeDisabled();
    const failed = page.waitForResponse(response => response.status() === 503);
    third.release();
    await failed;
    await expect(dialog).toHaveAccessibleName(/Backend Engineer 4/);
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    fourth.release();
    await expect(dialog).toContainText(description("4"));
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("resumeforge_guest_jobs") ?? "[]")))
      .toEqual([expect.objectContaining({ ingestedJobId: "4", rawDescription: description("4") })]);
    expect(details).toEqual(["3", "4"]);
    expect(writes).toEqual([]);
  } finally {
    third.release();
    fourth.release();
  }
});

test("RF-30-3 resize by keyboard and pointer, then keep preview actions reachable on narrow screens", async ({ page }) => {
  const { dialog, details, lists } = await feed(page);
  await page.getByTestId("preview-job-title-1").click();
  await expect(dialog).toContainText(description("1"));
  const handle = page.getByRole("separator", { name: "Resize job preview" });
  const width = () => dialog.evaluate(el => el.getBoundingClientRect().width);
  const original = await width();
  await handle.press("ArrowLeft");
  await expect.poll(width).toBeGreaterThan(original);
  const wider = await width();
  const box = await handle.boundingBox();
  if (!box) throw new Error("Missing preview resize handle");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(width).toBeLessThan(wider);
  for (const [w, h] of [[1024, 768], [768, 1024], [720, 450], [390, 844], [320, 740]]) {
    await page.setViewportSize({ width: w, height: h });
    if (w >= 1024) await expect(handle).toBeVisible();
    else await expect(handle).toBeHidden();
    await expect(dialog).toContainText(description("1"));
    for (const action of [
      dialog.getByRole("link", { name: "Open Original Posting" }),
      dialog.getByRole("button", { name: "Save to Tracker" }),
      dialog.getByRole("button", { name: "Close", exact: true }),
    ]) await expect(action, `Preview action at ${w}px`).toBeInViewport({ ratio: 0.99 });
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  expect(lists).toHaveLength(1);
  expect(details).toEqual(["1"]);
});
