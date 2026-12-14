import { test, expect, type Page, type Route } from "@playwright/test";
import { DEMO_EVIDENCE, DEMO_RESUME_SOURCE } from "../src/lib/demo-samples";

const jobId = "settings-return-job";
const editedDescription = "Build reliable TypeScript services backed by PostgreSQL and collaborate with product engineers.";
const initialJob = {
  id: jobId,
  company: "Original Company",
  roleTitle: "Original Role",
  rawDescription: "Maintain reliable backend services with TypeScript and PostgreSQL for customers.",
};

async function mockWorkspace(page: Page, save: (route: Route) => Promise<void>) {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if ((path === "/api/jobs" && method === "POST") ||
        (path === `/api/jobs/${jobId}` && method === "PATCH")) {
      await save(route);
      return;
    }
    let data: unknown = { success: true, data: [] };
    if (path === "/api/demo-config") data = { demoMode: false };
    if (path === "/api/auth/me") {
      data = { data: { id: "settings-return-user", email: "settings-return@example.test", username: "settings-return" } };
    }
    if (path === `/api/jobs/${jobId}`) data = { success: true, data: initialJob };
    if (path === "/api/jobs/extract") {
      data = { success: true, data: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] } };
    }
    await route.fulfill({ json: data });
  });
}

async function pauseAutosave(page: Page) {
  await page.clock.install({ time: new Date("2026-11-17T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-17T12:00:01Z"));
}

test("saves immediate edits before Settings navigation and restores the job and tab", async ({ page }) => {
  let releaseSave!: () => void;
  const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
  let savedJob = initialJob;
  await mockWorkspace(page, async (route) => {
    savedJob = { ...initialJob, ...route.request().postDataJSON() };
    await saveGate;
    await route.fulfill({ json: { success: true, data: { id: jobId } } });
  });
  await page.route(`**/api/jobs/${jobId}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: { success: true, data: savedJob } });
  });
  await page.goto("/tailor?tab=job-info");
  await expect(page.getByTestId("jd-textarea")).toBeVisible();
  await pauseAutosave(page);
  await page.getByLabel("Company", { exact: true }).fill("Updated Company");
  await page.getByLabel("Role", { exact: true }).fill("Updated Role");
  await page.getByTestId("jd-textarea").fill(editedDescription);
  await page.getByTestId("tailor-more-tools-trigger").click();
  await page.getByTestId("tailor-tool-overview").click();

  const saveRequest = page.waitForRequest((request) =>
    new URL(request.url()).pathname === "/api/jobs" && request.method() === "POST"
  );
  await page.getByTestId("tailor-guide-toggle").click();
  await page.getByRole("button", { name: "Configure in Settings" }).click();
  await saveRequest;
  await expect(page).toHaveURL(/\/tailor\?tab=overview$/);
  await expect(page.getByRole("button", { name: /Saving/ })).toBeDisabled();
  expect(savedJob).toMatchObject({ company: "Updated Company", roleTitle: "Updated Role", rawDescription: editedDescription });

  releaseSave();
  await page.clock.resume();
  await expect(page).toHaveURL(/\/settings\?/);
  const settingsUrl = new URL(page.url());
  expect(settingsUrl.searchParams.get("jobId")).toBe(jobId);
  expect(settingsUrl.searchParams.get("tab")).toBe("overview");
  await page.getByRole("link", { name: "Back to Tailor" }).click();
  await expect(page.getByTestId("tailor-overview-panel")).toBeVisible();
  await expect(page.locator("#tailor-tool-heading-overview")).toHaveText("Overview");
  await expect(page.getByTestId("tailor-tab-job-info")).toHaveAttribute("aria-selected", "false");
  await expect(page.getByTestId("tailor-tab-3-pane")).toHaveAttribute("aria-selected", "false");
  await page.getByTestId("tailor-tab-job-info").click();
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue("Updated Company");
  await expect(page.getByLabel("Role", { exact: true })).toHaveValue("Updated Role");
  await expect(page.getByTestId("jd-textarea")).toHaveValue(editedDescription);
});

test("keeps edits on Tailor when saving an existing job fails", async ({ page }) => {
  await mockWorkspace(page, async (route) => {
    await route.fulfill({ status: 500, json: { success: false, error: "Cannot save this draft right now." } });
  });
  await page.goto(`/tailor?jobId=${jobId}&tab=job-info`);
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue(initialJob.company);
  await pauseAutosave(page);
  await page.getByTestId("jd-textarea").fill("");
  await page.getByTestId("tailor-guide-toggle").click();
  await page.getByRole("button", { name: "Configure in Settings" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Add a job description before leaving Tailor" })).toBeVisible();
  await expect(page.getByTestId("jd-textarea")).toHaveValue("");

  await page.getByTestId("jd-textarea").fill(editedDescription);
  await page.getByRole("button", { name: "Configure in Settings" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not save your job draft" })).toBeVisible();
  await expect(page).toHaveURL((url) =>
    url.pathname === "/tailor" && url.searchParams.get("jobId") === jobId && url.searchParams.get("tab") === "job-info"
  );
  await expect(page.getByTestId("jd-textarea")).toHaveValue(editedDescription);
  await expect(page.getByRole("button", { name: "Configure in Settings" })).toBeEnabled();
});

test("returns to the homepage sample and shows browser evidence separately from the ATS grade", async ({ page }) => {
  await page.addInitScript(({ job, source, evidence }) => {
    localStorage.setItem("rf:v2:demo:resumeforge_typst_source", source);
    localStorage.setItem("rf:v2:demo:resumeforge_guest_evidence", JSON.stringify(evidence));
    localStorage.setItem("rf:v2:demo:resumeforge_guest_jobs", JSON.stringify([job]));
    sessionStorage.setItem("rf:v2:demo:resumeforge_active_application_context", JSON.stringify({
      scopeKey: "demo:default",
      context: { jobId: job.id, tab: "overview", updatedAt: Date.now() },
    }));
  }, { job: initialJob, source: DEMO_RESUME_SOURCE, evidence: DEMO_EVIDENCE });
  await page.route("**/api/**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === "/api/ats/evaluate") return route.continue();
    if (endpoint === "/api/demo-config") return route.fulfill({ json: { demoMode: true } });
    if (endpoint === "/api/auth/me") return route.fulfill({ status: 401, json: { success: false } });
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await page.goto("/");
  const sampleLink = page.getByTestId("hero-sample-job-link");
  await expect(sampleLink).toHaveAttribute("href", /sample=demo/);
  await sampleLink.click();
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue("Nova Labs");

  const atsRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/ats/evaluate");
  await page.getByTestId("tailor-tab-3-pane").click();
  const atsPayload = (await atsRequest).postDataJSON();
  expect(atsPayload).toMatchObject({ includeEvidenceBank: false, typstContent: DEMO_RESUME_SOURCE });
  expect(Object.keys(atsPayload).sort()).toEqual([
    "extractedRequirements", "includeEvidenceBank", "roleProfile", "roleTitle", "typstContent", "useMasterResume",
  ]);

  await page.getByTestId("tailor-guide-toggle").click();
  await page.getByRole("button", { name: "Configure in Settings" }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === "/settings" && url.searchParams.get("sample") === "demo" && !url.searchParams.has("jobId")
  );
  await page.getByRole("link", { name: "Back to Tailor" }).click();
  await expect(page.getByTestId("tailor-tab-3-pane")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("ats-evaluated-source")).toHaveText("Evaluated source: working draft");
  const postgres = page.getByTestId("skill-evaluation-item").filter({ hasText: "PostgreSQL" });
  await expect(postgres).toContainText("Backed by verified evidence");
  await expect(postgres).toContainText("Missing from this résumé");
  const unsupported = page.getByTestId("skill-evaluation-item").filter({ hasText: "Python" });
  await expect(unsupported).toContainText("No verified evidence");
  await expect(unsupported).toContainText("Missing from this résumé");

  await page.getByTestId("tailor-tab-job-info").click();
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue("Nova Labs");
  await expect(page.getByTestId("req-skill-PostgreSQL")).toContainText("Backed by verified evidence");
});

test("restores a role and company entered for a new draft without reopening the previous job", async ({ page }) => {
  await mockWorkspace(page, async (route) => {
    await route.fulfill({ status: 500, json: { success: false, error: "Unexpected attempt to save a blank draft." } });
  });
  await page.goto(`/tailor?jobId=${jobId}&tab=job-info`);
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue(initialJob.company);
  await page.goto("/tailor?new=1&tab=job-info");
  await expect(page.getByTestId("jd-textarea")).toHaveValue("");
  await page.getByLabel("Company", { exact: true }).fill("Draft Company");
  await page.getByLabel("Role", { exact: true }).fill("Draft Role");
  await page.getByTestId("tailor-guide-toggle").click();
  await page.getByRole("button", { name: "Configure in Settings" }).click();
  await page.getByRole("link", { name: "Back to Tailor" }).click();
  await expect(page).toHaveURL(/\/tailor\?new=draft&tab=job-info$/);
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue("Draft Company");
  await expect(page.getByLabel("Role", { exact: true })).toHaveValue("Draft Role");
  await expect(page.getByTestId("jd-textarea")).toHaveValue("");

  await page.goto("/tailor?new=1&tab=job-info");
  await expect(page.getByLabel("Company", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Role", { exact: true })).toHaveValue("");
  await expect(page.getByTestId("jd-textarea")).toHaveValue("");
});


const backendJob = "Backend Engineer\nRequired skills: Python and PostgreSQL.\nPreferred: Docker.";

async function openGuestTailor(page: Page, demoMode = false) {
  const writes: string[] = [];
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET") writes.push(path);
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.goto("/tailor");
  await expect(page.getByTestId("jd-textarea")).toHaveValue("");
  await expect(page.getByTestId("tailor-readiness")).toHaveCount(0);
  await expect(page.getByTestId("sample-job-badge")).toHaveCount(0);
  return writes;
}

for (const demo of [false, true]) {
  test(`RF-03-1 guest saves and reloads a job locally (demo=${demo})`, async ({ page }) => {
    const writes = await openGuestTailor(page, demo);
    await page.locator("#tailor-role").fill("Backend Engineer");
    await page.getByTestId("jd-textarea").fill(backendJob);
    await page.getByTestId("extract-reqs-btn").click();
    await expect(page.getByTestId("req-skill-Python")).toBeVisible();
    await page.getByTestId("save-job-btn").click();
    await expect(page.getByText("Job posting saved successfully!")).toBeVisible();
    await expect(page).toHaveURL(/jobId=guest-job-/);
    await page.reload();
    await expect(page.locator("#tailor-role")).toHaveValue("Backend Engineer");
    await expect(page.getByTestId("jd-textarea")).toHaveValue(backendJob);
    await expect(page.getByTestId("req-skill-PostgreSQL")).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.endsWith("resumeforge_guest_evidence")))).toEqual([]);
    expect(writes).toEqual([]);
  });
}

test("RF-03-2 Add evidence saves immediate edits and returns to the same job and tab", async ({ page }) => {
  let saved = initialJob;
  await mockWorkspace(page, async route => {
    saved = { ...saved, ...route.request().postDataJSON() };
    await route.fulfill({ json: { success: true, data: saved } });
  });
  await page.route(`**/api/jobs/${jobId}`, async route => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: { success: true, data: saved } });
  });
  await page.goto(`/tailor?jobId=${jobId}`);
  await expect(page.getByTestId("jd-textarea")).toHaveValue(initialJob.rawDescription);
  await pauseAutosave(page);
  await page.getByTestId("jd-textarea").fill(editedDescription);
  await page.getByTestId("tailor-tab-3-pane").click();
  await page.getByTestId("tailor-guide-toggle").click();
  await page.getByTestId("tailor-add-evidence").click();
  await page.clock.resume();
  await expect(page).toHaveURL(url => url.pathname === "/library" && url.searchParams.get("jobId") === jobId);
  expect(saved.rawDescription).toBe(editedDescription);
  await page.getByTestId("library-back-to-tailor-link").click();
  await expect(page).toHaveURL(url => url.pathname === "/tailor" && url.searchParams.get("jobId") === jobId);
  await expect(page.getByTestId("tailor-tab-3-pane")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("tailor-tab-job-info").click();
  await expect(page.getByTestId("jd-textarea")).toHaveValue(editedDescription);
});

test("RF-03-3 AI setup names only the first blocker and offers a local alternative", async ({ page }) => {
  const writes = await openGuestTailor(page);
  await page.getByTestId("generate-patches-btn").click();
  const message = page.getByTestId("tailor-readiness");
  await expect(message).toContainText("Extract job requirements");
  await expect(message).not.toContainText(/master|provider|evidence/i);
  await page.getByTestId("jd-textarea").fill(backendJob);
  await page.getByTestId("extract-reqs-btn").click();
  await expect(message).toContainText("master resume");
  await expect(message).not.toContainText(/provider|evidence/i);
  await page.getByRole("button", { name: "Continue without AI" }).click();
  await expect(message).toHaveCount(0);
  await expect(page.getByTestId("req-skill-Python")).toBeVisible();
  await expect(page.getByTestId("save-job-btn")).toBeEnabled();
  expect(writes).toEqual([]);
});
