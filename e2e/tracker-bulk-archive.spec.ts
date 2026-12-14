import { expect, test, type Page } from "@playwright/test";
import type { JobItem } from "../src/components/tracker/job-types";

const before = "2026-01-01T00:00:00.000Z";
const archived = "2026-01-02T00:00:00.000Z";
const later = "2026-01-03T00:00:00.000Z";
const guestKey = "resumeforge_guest_jobs";

function makeJobs(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `job-${index}`,
    company: `Studio ${index}`,
    roleTitle: index === 0 ? "Data Analyst" : `Engineer ${index}`,
    source: "pasted",
    createdAt: before,
    applicationUpdatedAt: before,
    status: index === 0 ? "APPLIED" as const : "SAVED" as const,
    rawDescription: `Develop TypeScript services for studio ${index}.`,
    extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
  }));
}

type Batch = {
  action: "archive" | "undo";
  items: { id: string; status: string; applicationUpdatedAt: string; eventId?: string }[];
};

async function openTracker(page: Page, count: number, guest = true) {
  const jobs: JobItem[] = makeJobs(count);
  const batches: Batch[] = [];
  const unexpectedWrites: string[] = [];
  if (guest) {
    await page.addInitScript(({ key, jobs }) => {
      localStorage.setItem(key, JSON.stringify(jobs));
    }, { key: guestKey, jobs });
  }
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!guest && path === "/api/jobs/bulk-archive" && request.method() === "POST") {
      const batch: Batch = request.postDataJSON();
      batches.push(batch);
      const results = batch.items.map(({ id }) => {
        if (batches.length === 1 && id !== "job-0") return { id, ok: false, reason: "failed" };
        if (id === "job-2") return { id, ok: false, reason: "unavailable" };
        const status = batch.action === "archive" ? "ARCHIVED" : id === "job-0" ? "APPLIED" : "SAVED";
        const applicationUpdatedAt = batch.action === "archive" ? archived : later;
        Object.assign(jobs.find(job => job.id === id)!, { status, applicationUpdatedAt });
        return { id, ok: true, status, applicationUpdatedAt, eventId: `event-${id}` };
      });
      return route.fulfill({ json: { results } });
    }
    if (request.method() !== "GET") {
      unexpectedWrites.push(path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") {
      const data = guest ? null : { id: "mock-user", username: "alex", email: "alex@example.test" };
      return route.fulfill({ json: { success: true, guest, data } });
    }
    return route.fulfill({ json: { success: true, guest, data: path === "/api/jobs" && !guest ? jobs : [] } });
  });
  await page.goto("/tracker");
  await page.getByRole("button", { name: "Select jobs", exact: true }).click();
  const selectPage = page.getByRole("checkbox", { name: "Select this page" });
  const readJobs = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as JobItem[], guestKey);
  return { batches, unexpectedWrites, selectPage, readJobs };
}

test("mobile guest page selection excludes the next page and clears on search", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const { selectPage, readJobs, unexpectedWrites } = await openTracker(page, 41);
  await selectPage.check();
  await expect(page.getByRole("button", { name: "Archive selected (40)" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("selection-320.png") });
  await page.getByTestId("tracker-job-search").fill("Data Analyst");
  await expect(page.getByTestId("tracker-job-card-job-1")).toHaveCount(0);
  const analyst = page.getByRole("checkbox", { name: "Select Data Analyst" });
  await expect(analyst).not.toBeChecked();
  await analyst.check();
  await page.getByRole("button", { name: "Archive selected (1)" }).click();
  const confirm = page.getByRole("button", { name: "Archive 1 job", exact: true });
  await expect(confirm).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  expect((await readJobs())[0].status).toBe("APPLIED");
  await page.getByRole("button", { name: "Archive selected (1)" }).click();
  await confirm.click();
  await expect(page.getByRole("button", { name: "Undo archive" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("result-320.png") });
  expect((await readJobs()).filter(job => job.status === "ARCHIVED").map(job => job.id)).toEqual(["job-0"]);
  expect(unexpectedWrites).toEqual([]);
});

test("guest undo restores prior status and preserves a newer edit", async ({ page }) => {
  const { selectPage, readJobs, unexpectedWrites } = await openTracker(page, 2);
  await selectPage.check();
  await page.getByRole("button", { name: "Archive selected (2)" }).click();
  await page.getByRole("button", { name: "Archive 2 jobs", exact: true }).click();
  const undo = page.getByRole("button", { name: "Undo archive" });
  await expect(undo).toBeVisible();
  expect((await readJobs()).map(job => job.status)).toEqual(["ARCHIVED", "ARCHIVED"]);
  await page.evaluate(key => {
    const jobs = JSON.parse(localStorage.getItem(key)!);
    jobs[1].notes = "Interview scheduled";
    localStorage.setItem(key, JSON.stringify(jobs));
  }, guestKey);
  await undo.click();
  await expect(page.getByText("1 restored · 1 skipped", { exact: true })).toBeVisible();
  expect((await readJobs())[0].status).toBe("APPLIED");
  expect((await readJobs())[1]).toMatchObject({ status: "ARCHIVED", notes: "Interview scheduled" });
  expect(unexpectedWrites).toEqual([]);
});

test("guest undo skips a job manually moved away from and back to Archived", async ({ page }) => {
  const { selectPage, readJobs, unexpectedWrites } = await openTracker(page, 1);
  await selectPage.check();
  await page.getByRole("button", { name: "Archive selected (1)" }).click();
  await page.getByRole("button", { name: "Archive 1 job", exact: true }).click();
  const status = page.getByTestId("job-status-select-job-0");
  await expect(status).toHaveValue("ARCHIVED");
  for (const value of ["INTERVIEWING", "ARCHIVED"]) {
    await status.selectOption(value);
    await expect.poll(async () => (await readJobs())[0].status).toBe(value);
  }
  await page.getByRole("button", { name: "Undo archive" }).click();
  await expect(page.getByText("0 restored · 1 skipped", { exact: true })).toBeVisible();
  await expect(status).toHaveValue("ARCHIVED");
  expect((await readJobs())[0].status).toBe("ARCHIVED");
  expect(unexpectedWrites).toEqual([]);
});

test("signed-in retry sends only failures and undo covers successes across attempts", async ({ page }) => {
  const { selectPage, batches, unexpectedWrites } = await openTracker(page, 3, false);
  await selectPage.check();
  await page.getByRole("button", { name: "Archive selected (3)" }).click();
  const confirm = page.getByRole("button", { name: "Archive 3 jobs", exact: true });
  await expect(confirm).toBeVisible();
  expect(batches).toHaveLength(0);
  await confirm.click();
  await expect(page.getByText("1 archived · 2 failed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Retry failed" }).click();
  await expect(page.getByText("2 archived · 1 skipped", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo archive" }).click();
  await expect(page.getByText("2 restored", { exact: true })).toBeVisible();
  const originals = makeJobs(3).map(({ id, status, applicationUpdatedAt }) => ({ id, status, applicationUpdatedAt }));
  expect(batches).toEqual([
    { action: "archive", items: originals },
    { action: "archive", items: originals.slice(1) },
    { action: "undo", items: originals.slice(0, 2).map(({ id }) => ({
      id, status: "ARCHIVED", eventId: `event-${id}`, applicationUpdatedAt: archived,
    })) },
  ]);
  expect(unexpectedWrites).toEqual([]);
});
