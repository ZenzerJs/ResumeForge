import { expect, test, type Page, type Route } from "@playwright/test";
import { mockReviewWorkspace } from "./fixtures/review-workspace";
import { buildCoverLetterTemplate } from "../src/lib/ai/cover-letter-template";

const verified = {
  id: "verified-project", title: "HarborLedger", status: "verified",
  verifiedSummary: "Built the HarborLedger reconciliation service using TypeScript.",
};
const draft = {
  id: "draft-project", title: "Prototype", status: "draft",
  verifiedSummary: "Led a secret prototype migration.",
};
const jobUrl = (id: string) => `/tailor?jobId=${id}&tab=cover-letter`;
const generation = "/api/ai/generate-cover-letter";

async function setup(page: Page, evidence = [verified, draft]) {
  await mockReviewWorkspace(page);
  const calls: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/(ai|demo)\//.test(path) || (path === "/api/cover-letters" && request.method() !== "GET")) {
      calls.push(path);
    }
  });
  await page.route("**/api/evidence", route => route.fulfill({ json: { success: true, data: evidence } }));
  await page.route(/\/api\/jobs\/J[34]$/, route => {
    const id = new URL(route.request().url()).pathname.split("/").pop();
    const data = {
      id, company: `Company ${id}`, roleTitle: "Platform Engineer",
      rawDescription: "Build reliable TypeScript services for engineering teams. Kubernetes experience preferred.",
    };
    return route.fulfill({ json: { success: true, data } });
  });
  return calls;
}

test("RF-36 rate limit allows a verified-only letter without retrying or saving", async ({ page }, testInfo) => {
  const calls = await setup(page);
  await page.route(generation, route => route.fulfill({
    status: 429, json: { success: false, failureKind: "rate_limit", providerStatus: 429, error: "raw-provider-error" },
  }));
  await page.goto(jobUrl("J3"));
  await page.getByTestId("generate-cover-letter-btn").click();
  const error = page.getByTestId("cover-letter-error");
  await expect(error).toContainText(/rate limit/i);
  await expect(error).not.toContainText("raw-provider-error");
  await page.getByTestId("cover-letter-panel").screenshot({ path: testInfo.outputPath("rate-limit.png") });
  await page.getByTestId("draft-without-ai-btn").click();
  const letter = page.getByTestId("cover-letter-markdown-view");
  await expect(letter).toContainText(verified.verifiedSummary);
  await expect(letter).not.toContainText(draft.verifiedSummary);
  await expect(letter).not.toContainText("Kubernetes");
  await expect(page.getByTestId("evidence-citation-badge")).toHaveText([/verified-project/]);
  await expect(error).toBeHidden();
  await page.getByTestId("cover-letter-panel").screenshot({ path: testInfo.outputPath("verified-letter.png") });
  expect(calls).toEqual([generation]);
});

test("RF-36 no evidence offers manual input and the Evidence Bank without a provider call", async ({ page }, testInfo) => {
  const calls = await setup(page, []);
  await page.goto(jobUrl("J3"));
  await page.getByTestId("draft-without-ai-btn").click();
  const input = page.getByTestId("manual-letter-input");
  await input.fill("Dear hiring team, I am applying for this position.");
  await expect(input).toHaveValue(/Dear hiring team/);
  await expect(page.getByTestId("letter-evidence-link")).toHaveAttribute("href", /library/);
  await expect(page.getByTestId("letter-evidence-link")).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("evidence-citation-badge")).toHaveCount(0);
  await page.getByTestId("cover-letter-panel").screenshot({ path: testInfo.outputPath("manual-letter.png") });
  expect(calls).toEqual([]);
});

for (const action of ["cancel", "switch jobs"]) {
  test(`RF-36 ${action} preserves saved letters after a late provider response`, async ({ page }) => {
    const calls = await setup(page);
    const saved = (company: string) => buildCoverLetterTemplate({ company, evidence: [verified] });
    await page.route("**/api/cover-letters?*", route => {
      const id = new URL(route.request().url()).searchParams.get("jobId");
      return route.fulfill({ json: { success: true, data: [saved(`Company ${id}`)] } });
    });
    // Simulate a transport that completes even after the browser signals cancellation.
    await page.addInitScript(path => {
      const original = window.fetch.bind(window);
      window.fetch = (url, init) => original(url, url === path ? { ...init, signal: null } : init);
    }, generation);
    let intercept!: (route: Route) => void;
    const pending = new Promise<Route>(resolve => { intercept = resolve; });
    await page.route(generation, intercept);
    await page.goto(jobUrl("J3"));
    const letter = page.getByTestId("cover-letter-markdown-view");
    await expect(letter).toContainText("Company J3");
    await page.getByTestId("generate-cover-letter-btn").click();
    await page.getByTestId("confirm-regenerate-cover-letter-btn").click();
    const request = await pending;
    const changeJob = (id: string) => page.evaluate(url => history.pushState(null, "", url), jobUrl(id));
    if (action === "cancel") {
      await page.getByTestId("cancel-letter-generation").click();
      await expect(page.getByText(/Generation cancelled/i)).toBeVisible();
    } else {
      await changeJob("J4");
      await expect(letter).toContainText("Company J4");
    }
    const finished = page.waitForEvent("requestfinished", req => req.url().endsWith(generation));
    await request.fulfill({ json: { success: true, data: saved("Late reply") } });
    await finished;
    await page.getByTestId("format-text-btn").click();
    await page.getByTestId("format-markdown-btn").click();
    await expect(letter).toContainText(action === "cancel" ? "Company J3" : "Company J4");
    await expect(letter).not.toContainText("Late reply");
    if (action === "switch jobs") {
      await changeJob("J3");
      await expect(letter).toContainText("Company J3");
    }
    expect(calls).toEqual([generation]);
  });
}
