import { expect, test, type Page } from "@playwright/test";
import type { JobItem } from "../src/components/tracker/job-types";
import type { ApplicationEventTimelineItem, ApplicationEventWriteInput } from "../src/lib/applications/event-history";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const onePageResume = "= Alex Rivera\n\n== Experience\n- Built TypeScript services.\n\n== Skills\n- TypeScript";

async function openReadyApplySheet(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript((typst) => {
    const job: JobItem = {
      id: "guest-job-rf08",
      company: "Timeline Studio",
      roleTitle: "Frontend Engineer",
      source: "pasted",
      createdAt: "2026-01-01T00:00:00.000Z",
      extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
      status: "SAVED",
      rawDescription: "Build TypeScript interfaces for Timeline Studio.",
      variants: ["r1", "r2"].map(id => ({
        id, variantTitle: id.toUpperCase(), status: "DRAFT", createdAt: "2026-01-01T00:00:00.000Z",
      })),
    };
    localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([job]));
    localStorage.setItem("resumeforge_guest_source_v2", typst);
  }, onePageResume);

  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    return route.fulfill({ json: { success: true, guest: true, data: [] } });
  });

  await verifySheet(page);
}

async function verifySheet(page: Page) {
  await page.goto("/tracker");
  await page.getByTestId("one-click-apply-btn").click();
  const checks = page.getByTestId("application-checks");
  await expect(checks).toBeVisible();
  await checks.getByRole("button", { name: "Check documents" }).click();
  await expect(checks.getByRole("status")).toHaveText("Compiled 1 page.", { timeout: 15_000 });
  await page.getByRole("button", { name: "Verify without AI" }).click();
  await expect(page.getByTestId("apply-download-zip-btn")).toBeEnabled();
}

test("RF-08-2 export R2 records exported only until submission is explicitly confirmed", async ({ page }) => {
  test.setTimeout(60_000);
  await openReadyApplySheet(page);

  await page.getByTestId("export-version").fill("R2");
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("apply-download-zip-btn").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("R2");

  const timeline = page.getByTestId("apply-sheet").getByTestId("application-timeline");
  await expect(timeline.locator('[data-event-type="exported"]')).toHaveCount(1);
  await expect(timeline.locator('[data-event-type="applied"]')).toHaveCount(0);
  await expect(timeline.getByTestId("timeline-event-snapshot")).toContainText("R2");
  await expect(timeline).toContainText(/occurred /);
  await expect(timeline).toContainText(/recorded /);

  const storedAfterExport = await page.evaluate(() => {
    const rows = JSON.parse(localStorage.getItem("resumeforge_guest_jobs") || "[]");
    return rows.find((job: { id: string }) => job.id === "guest-job-rf08");
  });
  expect(storedAfterExport.status).toBe("SAVED");
  expect(storedAfterExport.appliedAt ?? null).toBeNull();

  await page.getByTestId("confirm-submission-btn").click();
  await expect(page.getByTestId("submission-confirmation-message")).toContainText(/Submission recorded/);
  await expect(timeline.locator('[data-event-type="exported"]')).toHaveCount(1);
  await expect(timeline.locator('[data-event-type="applied"]')).toHaveCount(1);
  const appliedEvent = timeline.locator('[data-event-type="applied"]');
  await expect(appliedEvent).toContainText(/occurred /);
  await expect(appliedEvent).toContainText(/recorded /);
  await expect(appliedEvent).toContainText(/snapshot /);
  await expect(appliedEvent).toContainText("R2");

  await page.getByTestId("confirm-submission-btn").click();
  await expect(page.getByTestId("submission-confirmation-message")).toContainText(/already recorded/);
  await expect(timeline.locator('[data-event-type="applied"]')).toHaveCount(1);

  const storedAfterConfirmation = await page.evaluate(() => {
    const rows = JSON.parse(localStorage.getItem("resumeforge_guest_jobs") || "[]");
    return rows.find((job: { id: string }) => job.id === "guest-job-rf08");
  });
  expect(storedAfterConfirmation.status).toBe("APPLIED");
  expect(storedAfterConfirmation.appliedAt).toBeTruthy();
});

test("RF-40-2 changing the sent variant or package inputs requires a fresh export", async ({ page }) => {
  await openReadyApplySheet(page);
  const confirm = page.getByTestId("confirm-submission-btn");
  const variant = page.getByTestId("apply-sheet-variant-select");
  const exportPdf = async () => {
    const pending = page.waitForEvent("download");
    await page.getByTestId("apply-download-pdf-btn").click();
    await pending;
    await expect(confirm).toBeEnabled();
  };
  await expect(confirm).toBeDisabled();
  await variant.selectOption("r1");
  await exportPdf();
  await variant.selectOption("r2");
  await expect(confirm).toBeDisabled();
  await variant.selectOption("r1");
  await expect(confirm).toBeDisabled();
  await variant.selectOption("r2");
  await exportPdf();
  await page.getByTestId("export-version").fill("R2");
  await expect(confirm).toBeDisabled();
  await exportPdf();
  await page.getByRole("checkbox", { name: /Include job posting/i }).check();
  await expect(confirm).toBeDisabled();
  await exportPdf();
  await page.getByTestId("application-letter").fill("Dear Timeline Studio hiring team,\n\nAlex Rivera");
  await expect(confirm).toBeDisabled();
  await page.getByTestId("application-checks").getByRole("button", { name: "Check documents" }).click();
  await expect(page.getByTestId("apply-download-pdf-btn")).toBeEnabled();
  await expect(confirm).toBeDisabled();
  await exportPdf();
  await confirm.click();
  const timeline = page.getByTestId("apply-sheet").getByTestId("application-timeline");
  await expect(timeline.locator('[data-event-type="applied"]')).toContainText("R2");
});

test("RF-40-2 a lost submission response retries the exact recorded package once", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const job: JobItem = {
    id: "job-rf40", company: "Timeline Studio", roleTitle: "Frontend Engineer",
    createdAt: "2026-01-01T00:00:00.000Z", source: "pasted", status: "SAVED",
    rawDescription: "Build TypeScript interfaces for Timeline Studio.",
    extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
  };
  const events: ApplicationEventTimelineItem[] = [];
  const attempts: ApplicationEventWriteInput[] = [];
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let exportsSent = 0;
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (data: unknown) => route.fulfill({ json: { success: true, guest: false, data } });
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return reply({ id: "rf40-user", username: "candidate", email: "candidate@example.test" });
    if (path === "/api/jobs") return reply([job]);
    if (path === "/api/jobs/" + job.id) return reply(job);
    if (path === "/api/resumes") return reply([{ id: "master", isMaster: true, typstSource: onePageResume }]);
    if (path !== "/api/jobs/" + job.id + "/events") return reply([]);
    if (request.method() === "GET") return reply({ events });
    const input = request.postDataJSON() as ApplicationEventWriteInput;
    if (input.eventType === "exported") {
      exportsSent++;
      if (exportsSent === 1) await delayed;
      if (exportsSent === 2) return route.fulfill({ status: 503, json: { success: false } });
    }
    if (input.eventType === "applied") attempts.push(input);
    const existing = events.find(row => input.idempotencyKey && row.idempotencyKey === input.idempotencyKey);
    if (existing) return reply({ event: existing, replayed: true });
    const event: ApplicationEventTimelineItem = {
      ...input, occurredAt: String(input.occurredAt), id: "event-" + events.length, applicationId: "application-1",
      actor: "rf40-user", jobId: job.id, recordedAt: new Date().toISOString(),
    };
    events.push(event);
    // Simulate a server commit followed by a broken transport, before the client sees any acknowledgment.
    if (attempts.length === 1 && input.eventType === "applied") return route.abort("connectionreset");
    return reply({ event, replayed: false });
  });
  await verifySheet(page);
  const confirm = page.getByTestId("confirm-submission-btn");
  const download = page.getByTestId("apply-download-zip-btn");
  const timeline = page.getByTestId("apply-sheet").getByTestId("application-timeline");
  await download.click();
  await expect.poll(() => exportsSent).toBe(1);
  await expect(confirm).toBeDisabled();
  await page.getByTestId("export-version").fill("R2");
  release();
  await expect(timeline.locator('[data-event-type="exported"]')).toHaveCount(1);
  await expect(confirm).toBeDisabled();
  await download.click();
  await expect(page.getByTestId("apply-export-error-recovery")).toContainText("Download completed");
  await expect(confirm).toBeDisabled();
  const pending = page.waitForEvent("download");
  await download.click();
  const zipHash = createHash("sha256").update(await readFile(await (await pending).path())).digest("hex");
  await expect(confirm).toBeEnabled();
  expect(attempts).toHaveLength(0);
  await confirm.click();
  await expect(page.getByTestId("apply-export-error-recovery")).toBeVisible();
  expect(attempts).toHaveLength(1);
  await confirm.click();
  await expect(page.getByTestId("submission-confirmation-message")).toContainText("already recorded");
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(attempts[0].snapshotRef).toEqual(events[1].snapshotRef);
  expect(attempts[0].snapshotRef?.packageHash).toBe(zipHash);
  expect(attempts[0].snapshotRef?.revision).toContain("R2");
  expect(events.filter(event => event.eventType === "applied")).toHaveLength(1);
  await expect(timeline.locator('[data-event-type="applied"]')).toHaveCount(1);
});
