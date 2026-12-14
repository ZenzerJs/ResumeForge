import { expect, test, type Page } from "@playwright/test";

const jobs = ["101", "102"].map(id => ({
  id, externalId: id, companyName: "Example", title: "API Engineer",
  location: "Toronto", source: "GREENHOUSE", workplaceType: "REMOTE",
  isCanadianEligible: true, applyUrl: "https://example.org/jobs/" + id,
  postedAt: null, createdAt: "2026-09-21T15:00:00Z",
  salaryMin: null, salaryMax: null, salaryCurrency: null,
}));
const description = "Build APIs for the customer support team. Required skills include TypeScript, PostgreSQL and Python.";

async function guestFeed(page: Page, failFirstDetail = false) {
  const lists: URLSearchParams[] = [];
  const details: string[] = [];
  const writes: string[] = [];
  await page.route("**/api/demo-config", r => r.fulfill({ json: { demoMode: false } }));
  await page.route("**/api/auth/me", r => r.fulfill({ json: { data: null, guest: true } }));
  await page.route("**/api/connectors/**", async r => {
    const url = new URL(r.request().url());
    if (r.request().method() !== "GET") {
      writes.push(url.pathname);
      return r.abort();
    }
    const id = url.searchParams.get("id");
    if (id) {
      details.push(id);
      if (failFirstDetail && details.length === 1) return r.fulfill({ status: 503 });
      return r.fulfill({ json: { success: true, data: { id, description } } });
    }
    lists.push(url.searchParams);
    return r.fulfill({ json: {
      success: true, hasEvidence: false, meta: { total: 32, totalPages: 2 }, data: jobs,
    } });
  });
  await page.goto("/tracker/feed?page=2");
  await expect(page.getByTestId(/^job-card-/)).toHaveCount(2);
  expect(lists.map(q => [q.get("page"), q.get("view")])).toEqual([["2", "summary"]]);
  return { lists, details, writes };
}

test("guest preview and save share one description and preserve distinct requisitions", async ({ page }) => {
  const { lists, details, writes } = await guestFeed(page);
  expect(details).toEqual([]);
  await page.getByTestId("preview-job-title-101").click();
  await expect(page.getByTestId("discover-job-preview-body")).toContainText(description);
  await page.getByRole("dialog").getByRole("button", { name: "Save to Tracker" }).click();
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem("resumeforge_guest_jobs") ?? "[]")
  )).toEqual([expect.objectContaining({ ingestedJobId: "101", rawDescription: description, requirementsStatus: "ready" })]);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("in-tracker-btn-101")).toBeVisible();
  await expect(page.getByTestId("promote-btn-102")).toBeVisible();
  expect(lists).toHaveLength(1);
  expect(details).toEqual(["101"]);
  expect(writes).toEqual([]);
});

test("a failed preview retries and a new search resets pagination in one request", async ({ page }) => {
  const { lists, details } = await guestFeed(page, true);
  await page.getByTestId("preview-job-title-102").click();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("discover-job-preview-body")).toContainText(description);
  expect(details).toEqual(["102", "102"]);
  await page.keyboard.press("Escape");
  await page.getByTestId("discover-search-input").fill("API");
  await expect.poll(() => lists.map(q => [q.get("page"), q.get("search")]))
    .toEqual([["2", null], ["1", "API"]]);
});

test("guest Tailor stays local and a no-key letter survives reload", async ({ page }) => {
  const unexpected: string[] = [];
  await page.route("**/api/**", r => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/demo-config") return r.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return r.fulfill({ json: { success: true, guest: true, data: null } });
    unexpected.push(path);
    return r.abort();
  });
  await page.goto("/tailor");
  await expect(page.locator("#tailor-job-description")).toBeVisible();
  await page.evaluate(description => {
    for (const key of ["resumeforge_guest_jobs", "resumeforge_guest_evidence", "resumeforge_typst_source", "resumeforge_guest_source_v2"]) {
      if (localStorage.getItem(key)) throw new Error("Unexpected sample data in " + key);
    }
    localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([{
      id: "guest-job-101", roleTitle: "API Engineer", company: "Example", rawDescription: description,
      extractedRequirements: { requiredSkills: ["Python"], preferredSkills: [], domainTerms: [] },
    }]));
    localStorage.setItem("resumeforge_guest_evidence", JSON.stringify([
      { id: "item1", title: "API", status: "verified", tags: ["Python"], verifiedSummary: "Built a Python API for the support team." },
      { id: "item2", title: "Draft", status: "draft", verifiedSummary: "Ignore this unverified experience." },
    ]));
  }, description);
  await page.goto("/tailor?jobId=guest-job-101&tab=cover-letter");
  await page.getByTestId("draft-without-ai-btn").click();
  await expect(page.getByText("Saved in this browser", { exact: true })).toBeVisible();
  await page.reload();
  const panel = page.getByTestId("tailor-cover-letter-section");
  await expect(panel).toContainText("Built a Python API for the support team.");
  await expect(panel).not.toContainText("Ignore this unverified experience.");
  await expect(panel.getByTestId("evidence-citation-badge")).toHaveCount(1);
  expect(unexpected).toEqual([]);
});
