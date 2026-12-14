import { expect, test, type Page } from "@playwright/test";
import type { JobItem } from "../src/components/tracker/job-types";

test.use({ timezoneId: "America/Los_Angeles", viewport: { width: 1440, height: 900 } });

function job(id: string, status: JobItem["status"], deadline?: string, followUp?: string): JobItem {
  return {
    id: "guest-job-" + id,
    company: id + " Studio",
    roleTitle: id + " Engineer",
    source: "pasted",
    status, deadline, followUp,
    rawDescription: "Develop TypeScript services for " + id + " Studio.",
    extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
    createdAt: "2026-02-01T00:00:00.000Z",
  };
}

const jobs = [
  job("Web", "SAVED", "2026-03-08"),
  job("Platform", "SAVED", "2026-03-12", "2026-03-08"),
  job("Systems", "INTERVIEWING", "2026-03-06", "2026-03-09"),
  job("Cloud", "APPLIED", "2026-03-05", "2026-03-10"),
  job("Data", "SAVED"),
  job("Mobile", "APPLIED", "2026-03-05"),
  job("Network", "REJECTED", "2026-03-08", "2026-03-09"),
  job("Tools", "ARCHIVED", "2026-03-08", "2026-03-09"),
];

async function guest(page: Page, rows: JobItem[]) {
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    return route.fulfill({ json: { success: true, guest: true, data: path === "/api/auth/me" ? null : [] } });
  });
  // UTC is already March 9. The local day just lost an hour to daylight saving time.
  await page.clock.install({ time: new Date("2026-03-08T23:57:00-07:00") });
  await page.goto("/");
  await page.evaluate(saved => localStorage.setItem("resumeforge_guest_jobs", JSON.stringify(saved)), rows);
  return writes;
}

async function expectRows(page: Page, names: string[]) {
  const list = page.getByTestId("tracker-job-list");
  await expect(list.getByTestId(/^tracker-job-card-/)).toHaveCount(names.length);
  for (const name of names) await expect(list.getByTestId("tracker-job-card-guest-job-" + name)).toBeVisible();
}

test("RF-04-2 Home counts and Tracker rows agree after local midnight, including undated jobs", async ({ page }) => {
  const writes = await guest(page, jobs);
  await page.reload();
  const today = page.getByRole("link", { name: /Due today/i });
  await expect(today).toContainText("2");
  await page.clock.fastForward("04:00");
  await expect(today).toContainText("1");

  const buckets = [
    ["today", /Due today/i, ["Systems"]],
    ["overdue", /Overdue/i, ["Web", "Platform"]],
    ["upcoming", /Upcoming/i, ["Cloud"]],
    ["undated", /No date/i, ["Data", "Mobile"]],
  ] as const;
  for (const [due, label, names] of buckets) {
    const link = page.getByRole("link", { name: label });
    await expect(link).toContainText(String(names.length));
    await link.click();
    await expect(page).toHaveURL(url => url.pathname === "/tracker" && url.searchParams.get("due") === due);
    await expect(page.getByLabel("Filter by due date")).toHaveValue(due);
    await expectRows(page, [...names]);
    await page.goto("/");
  }
  expect(writes).toEqual([]);
});

test("RF-04-2 Tracker follows local midnight while the same filter stays open", async ({ page }) => {
  await guest(page, jobs);
  await page.goto("/tracker?due=today");
  await expectRows(page, ["Web", "Platform"]);
  await page.clock.fastForward("04:00");
  await expectRows(page, ["Systems"]);
  await page.getByLabel("Filter by due date").selectOption("undated");
  await expectRows(page, ["Data", "Mobile"]);
  await expect(page).toHaveURL(url => url.searchParams.get("due") === "undated");
});

test("RF-04-2 guest dates persist through reload and can be cleared without changing notes", async ({ page }) => {
  const writes = await guest(page, [{ ...job("Web", "SAVED"), notes: "Keep these notes." }]);
  await page.goto("/tracker");
  const deadline = page.getByLabel("Application deadline", { exact: true });
  const followUp = page.getByLabel("Follow-up date", { exact: true });
  const save = page.getByRole("button", { name: "Save dates" });
  await deadline.fill("2026-03-09");
  await followUp.fill("2026-03-10");
  await save.click();
  await page.reload();
  await expect(deadline).toHaveValue("2026-03-09");
  await expect(followUp).toHaveValue("2026-03-10");
  await deadline.fill("");
  await followUp.fill("");
  await save.click();
  await page.reload();
  await expect(deadline).toHaveValue("");
  await expect(followUp).toHaveValue("");
  await page.getByLabel("Filter by due date").selectOption("undated");
  await expectRows(page, ["Web"]);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("resumeforge_guest_jobs") ?? "[]"));
  expect(stored).toMatchObject([{ id: "guest-job-Web", status: "SAVED", notes: "Keep these notes." }]);
  expect(writes).toEqual([]);
});
