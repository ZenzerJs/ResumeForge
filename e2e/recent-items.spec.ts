import { expect, test, type Page } from "@playwright/test";
import type { JobItem } from "../src/components/tracker/job-types";

const job = {
  id: "guest-job-recent",
  company: "Example Studio",
  roleTitle: "Backend Engineer",
  source: "pasted",
  status: "SAVED",
  createdAt: "2026-01-01T00:00:00.000Z",
  rawDescription: "Develop TypeScript services for the studio.",
  extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
} satisfies JobItem;

async function mockWorkspace(page: Page, user: { id: string; email: string; username: string } | null = null) {
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: !user, data: user } });
    return route.fulfill({ json: { success: true, guest: !user, data: [] } });
  });
  return writes;
}

test("a guest can clear recently opened items without changing a saved job", async ({ page }) => {
  const writes = await mockWorkspace(page);
  // Seed only once so returning to Tracker cannot restore a deleted job.
  await page.goto("/");
  await page.evaluate(saved => localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([saved])), job);
  await page.goto(`/tailor?jobId=${job.id}&tab=job-info`);
  await expect(page.getByLabel("Role", { exact: true })).toHaveValue(job.roleTitle);
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Recently opened" });
  await expect(recent).toContainText(job.roleTitle);
  await recent.getByRole("button", { name: "Clear recent" }).click();
  await expect(recent).toBeHidden();

  await page.goto("/tracker");
  await expect(page.getByTestId("tracker-job-list")).toContainText(job.roleTitle);
  const jobs = await page.evaluate(() => JSON.parse(localStorage.getItem("resumeforge_guest_jobs") ?? "[]"));
  expect(jobs).toMatchObject([{ id: job.id, roleTitle: job.roleTitle, status: job.status }]);
  expect(writes).toEqual([]);
});

test("RF-04-1 guest resumes a job and sees its current title and availability on focus", async ({ page }) => {
  const writes = await mockWorkspace(page);
  const resume = page.getByTestId("hero-resume-role-btn");
  const start = page.getByTestId("hero-start-tailoring-btn");
  await page.goto("/");
  await expect(start).toBeVisible();
  await expect(resume).toBeHidden();
  await page.evaluate(saved => localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([saved])), job);
  await page.reload();
  await expect(resume).toContainText(job.roleTitle);
  await expect(start).toBeVisible();
  await resume.click();
  await expect(page).toHaveURL(url => url.pathname === "/tailor" && url.searchParams.get("jobId") === job.id);
  await expect(page.getByLabel("Role", { exact: true })).toHaveValue(job.roleTitle);
  await page.goBack();
  await expect(resume).toContainText(job.roleTitle);

  const renamed = { ...job, roleTitle: "Platform Engineer" };
  await page.evaluate(saved => {
    localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([saved]));
    window.dispatchEvent(new Event("focus"));
  }, renamed);
  await expect(resume).toContainText(renamed.roleTitle);
  await page.evaluate(() => {
    localStorage.removeItem("resumeforge_guest_jobs");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(resume).toBeHidden();
  await expect(start).toBeVisible();
  expect(writes).toEqual([]);
});

test("RF-04-1 signed-in user can start a job when the active job lookup fails", async ({ page }) => {
  const user = { id: "recent-user", email: "recent@example.test", username: "recent" };
  const writes = await mockWorkspace(page, user);
  const active = { id: "account-job-recent", roleTitle: "Platform Engineer" };
  await page.addInitScript(({ userId, saved }) => {
    sessionStorage.setItem(`rf:v2:account:${userId}:resumeforge_active_application_context`, JSON.stringify({
      scopeKey: `user:${userId}`,
      context: { jobId: saved.id, tab: "job-info", roleTitle: saved.roleTitle, updatedAt: Date.now() },
    }));
  }, { userId: user.id, saved: active });
  let unavailable = false;
  await page.route(`**/api/recent?job=${active.id}`, route => unavailable
    ? route.fulfill({ status: 503, json: { success: false } })
    : route.fulfill({ json: { items: [{ kind: "job", id: active.id, title: active.roleTitle }] } }));
  await page.goto("/");
  const resume = page.getByTestId("hero-resume-role-btn");
  await expect(resume).toContainText(active.roleTitle);
  unavailable = true;
  const failed = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/recent" && response.status() === 503);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await failed;
  await expect(resume).toBeHidden();
  await expect(page.getByTestId("hero-start-tailoring-btn")).toBeVisible();

  unavailable = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(resume).toContainText(active.roleTitle);

  // Hold a successful response after parsing, when aborting fetch alone cannot stop delivery.
  await page.evaluate(() => {
    const parse = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await parse.call(this);
      if (new URL(this.url).pathname === "/api/recent") {
        Response.prototype.json = parse;
        document.documentElement.dataset.lookupPending = "true";
        await new Promise(resolve => window.addEventListener("release-lookup", resolve, { once: true }));
      }
      return body;
    };
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.locator("html")).toHaveAttribute("data-lookup-pending", "true");
  await page.evaluate(() => window.dispatchEvent(new Event("resumeforge:leaving-workspace")));
  await expect(resume).toBeHidden();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("release-lookup"));
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(resume).toBeHidden();
  expect(writes).toEqual([]);
});
