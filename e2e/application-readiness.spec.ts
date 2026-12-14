import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import type { JobItem } from "../src/components/tracker/job-types";

const twoPages = "= Alex Rivera\n\n== Experience\n- Built TypeScript services.\n#pagebreak()\n== Skills\n- TypeScript";

async function openChecklist(page: Page, source = twoPages) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(typst => {
    const job: JobItem = {
      id: "guest-job-readiness",
      company: "Example Studio",
      roleTitle: "Backend Engineer",
      source: "pasted",
      createdAt: "2026-01-01T00:00:00.000Z",
      extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
      status: "SAVED",
      rawDescription: "Develop and maintain TypeScript services for the studio.",
    };
    localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([job]));
    localStorage.setItem("resumeforge_guest_source_v2", typst);
  }, source);

  const writes: string[] = [];
  const downloads: string[] = [];
  page.on("download", file => downloads.push(file.suggestedFilename()));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== "GET") writes.push(path);
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    return route.fulfill({ json: { success: true, guest: true, data: [] } });
  });

  await page.goto("/tracker");
  await page.getByTestId("one-click-apply-btn").click();
  const checks = page.getByTestId("application-checks");
  const letter = page.getByTestId("application-letter");
  await expect(checks).toBeVisible();
  const compile = checks.getByRole("button", { name: "Check documents" });
  const approval = checks.getByRole("checkbox", { name: /Use two pages/i });
  const status = checks.getByRole("status");
  await expect(status).toHaveText("Page count unchecked.");
  return { checks, letter, compile, approval, status, writes, downloads };
}

test("a guest can correct the letter and must approve two pages again after editing", async ({ page }) => {
  const { checks, letter, compile, approval, status, writes } = await openChecklist(page);
  await letter.fill("Dear Other Co hiring team,\n\nI build TypeScript services.\n\n[Your Name]");
  await expect(checks).toContainText(/different employer/i);
  await expect(checks).toContainText(/placeholder/i);

  const corrected = "Dear Example Studio hiring team,\n\nI build TypeScript services.\n\nAlex Rivera";
  await letter.fill(corrected);
  await expect(checks).not.toContainText(/different employer|placeholder/i);

  await compile.click();
  await expect(approval).toBeVisible({ timeout: 15_000 });
  await approval.check();
  await expect(approval).toBeChecked();
  await letter.fill(corrected.replace("build", "maintain"));
  await expect(status).toHaveText("Page count unchecked.");
  await expect(approval).toBeHidden();
  await compile.click();
  await expect(approval).toBeVisible({ timeout: 15_000 });
  await expect(approval).not.toBeChecked();
  expect(writes).toEqual([]);
});

test("editing the letter discards an in-flight page count without downloading", async ({ page }) => {
  const { letter, compile, approval, status, writes, downloads } = await openChecklist(page);
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, options?: Transferable[] | StructuredSerializeOptions) {
      const deliver = () => send.call(this, message, Array.isArray(options) ? { transfer: options } : options);
      if (message?.kind !== "pdf") return deliver();
      Worker.prototype.postMessage = send;
      window.addEventListener("resume-pdf", deliver, { once: true });
      document.documentElement.dataset.pendingPdf = "true";
    };
  });
  await compile.click();
  await expect(page.locator("html")).toHaveAttribute("data-pending-pdf", "true");
  await letter.fill("Dear Example Studio hiring team,");
  await expect(status).toHaveText("Page count unchecked.");
  // The page count is available once PDF.js destroys its document worker.
  const measured = page.waitForEvent("worker", worker => worker.url().endsWith("/pdf.worker.min.mjs"))
    .then(worker => worker.waitForEvent("close"));
  await page.evaluate(() => window.dispatchEvent(new Event("resume-pdf")));
  await measured;
  await expect(status).toHaveText("Page count unchecked.");
  await expect(approval).toBeHidden();
  expect(downloads).toEqual([]);
  expect(writes).toEqual([]);
});

test("invalid Typst shows a recoverable error without approving or downloading", async ({ page }) => {
  const { compile, approval, status, writes, downloads } = await openChecklist(page, "#let broken = (");
  await compile.click();
  await expect(status).toContainText("Could not compile", { timeout: 15_000 });
  await expect(compile).toBeEnabled();
  await page.getByRole("button", { name: "Verify without AI" }).click();
  await expect(page.getByTestId("apply-download-zip-btn")).toBeDisabled();
  await expect(approval).toBeHidden();
  expect(downloads).toEqual([]);
  expect(writes).toEqual([]);
});

test("local verification requires two-page approval and preserves the prepared ZIP after editing", async ({ page }) => {
  const { letter, compile, approval, writes } = await openChecklist(page);
  const text = "Dear Example Studio hiring team,\n\nI build TypeScript services.\n\nAlex Rivera";
  await letter.fill(text);
  const includePosting = page.getByRole("checkbox", { name: /Include job posting/i });
  await expect(includePosting).not.toBeChecked();
  await includePosting.check();
  await compile.click();
  await expect(approval).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Verify without AI" }).click();
  const exportZip = page.getByTestId("apply-download-zip-btn");
  await expect(exportZip).toBeDisabled();
  await approval.check();
  await expect(exportZip).toBeEnabled();

  const pending = page.waitForEvent("download");
  await exportZip.click();
  const download = await pending;
  const original = await readFile(await download.path());
  const zip = await JSZip.loadAsync(original);
  expect(await zip.file("cover_letter.md")?.async("string")).toBe(text);
  expect(await zip.file("job.posting.txt")?.async("string")).toBe("Develop and maintain TypeScript services for the studio.");
  const manifest = JSON.parse(await zip.file("manifest.json")?.async("string") ?? "{}");
  expect(manifest.status).toBe("prepared");

  await letter.fill(text.replace("build", "maintain"));
  const previous = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download previous ZIP" }).click();
  const copy = await readFile(await (await previous).path());
  expect(copy.equals(original)).toBe(true);
  expect(writes).toEqual([]);
});
