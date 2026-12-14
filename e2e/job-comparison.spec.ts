import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block", viewport: { width: 390, height: 844 } });

test("RF-22 compares same-title jobs by keyboard and preserves the other roles when one expires", async ({ page }) => {
  const jobs = ["Toronto", "Vancouver", "Ottawa"].map((location, index) => ({
    id: String(index + 101), externalId: "REQ-" + (index + 101), title: "Backend Engineer",
    companyName: "Dockside", source: "GREENHOUSE", location, workplaceType: "REMOTE",
    isCanadianEligible: true, applyUrl: "https://boards.greenhouse.io/dockside/jobs/" + (index + 101),
    postedAt: null, createdAt: "2026-12-10", fitStatus: "missing-evidence",
    salaryMin: null, salaryMax: null, salaryCurrency: null,
  }));
  let expired = false;
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { success: true, data: null, guest: true } });
    if (url.pathname !== "/api/connectors/jobs") return route.abort();
    const id = url.searchParams.get("id");
    if (!id) return route.fulfill({ json: { success: true, data: jobs, hasEvidence: false, meta: { total: 3, totalPages: 1 } } });
    if (expired && id === "101") return route.fulfill({ status: 404 });
    const description = id === "101" ? "CAD 120,000 per year" : id === "102" ? "USD 47 per hour" : "No pay listed.";
    return route.fulfill({ json: { success: true, data: { id, description } } });
  });
  await page.goto("/tracker/feed");
  for (const job of jobs) {
    const toggle = page.getByTestId("compare-job-" + job.id);
    await toggle.focus();
    await toggle.press("Space");
    await expect(toggle).toBeChecked();
  }
  const compare = page.getByRole("button", { name: "Compare roles" });
  await compare.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Compare roles" });
  const columns = dialog.getByRole("article");
  await expect(columns).toHaveCount(3);
  for (const [index, job] of jobs.entries()) {
    const column = columns.nth(index);
    await expect(column).toContainText(job.externalId);
    await expect(column).toContainText(job.location);
    await expect(column.getByText("Verified coverage")).toBeVisible();
    await expect(column).toContainText(["CAD 120,000 per year", "USD 47 per hour", "Unknown"][index]);
  }
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expired = true;
  await compare.press("Enter");
  await expect(columns.first()).toContainText("Expired or removed");
  await columns.first().getByRole("button", { name: /Remove/ }).press("Enter");
  await expect(columns).toHaveCount(2);
  await expect(dialog).toContainText("REQ-102");
  await expect(dialog).toContainText("REQ-103");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("compare-job-101")).not.toBeChecked();
  expect(writes).toEqual([]);
});
