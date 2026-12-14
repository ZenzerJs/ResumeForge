import { test, expect } from "@playwright/test";

const typstSource = "= Alex Chen\n\nAPI Engineer";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/resumes", route => route.fulfill({
    json: { success: true, data: [{ id: "master", isMaster: true, typstSource }] },
  }));
  await page.route("**/api/evidence", route => route.fulfill({ json: { success: true, data: [] } }));
});

test("same-target variants preview the exact filename for every format", async ({ page }) => {
  await page.route("**/api/variants/*", route => {
    const id = route.request().url().split("/").pop();
    return route.fulfill({ json: { success: true, data: {
      id, variantTitle: "Draft", typstContent: typstSource,
      job: { company: "Example", roleTitle: "API Engineer" },
    } } });
  });
  for (const version of ["J3", "J4"]) {
    await page.goto("/editor?variantId=private-" + version);
    await expect(page.getByTestId("doc-badge-variant")).toContainText("Draft");
    for (const format of ["txt", "typst", "json", "pdf", "docx", "zip"]) {
      await page.getByTestId("export-dropdown-btn").click();
      if (format === "txt") {
        await expect(page.getByTestId("export-version")).toHaveValue("Draft");
        await page.getByTestId("export-version").fill(version);
      }
      const extension = format === "typst" ? "typ" : format;
      const suffix = format === "zip" ? "_Application_Package.zip" : "." + extension;
      const expected = "Alex_Chen_Example_API_Engineer_" + version + suffix;
      await expect(page.getByTestId("export-" + format + "-filename")).toHaveText(expected);
      const download = page.waitForEvent("download");
      await page.getByTestId("export-" + format + "-menu-item").click();
      expect((await download).suggestedFilename()).toBe(expected);
    }
  }
});

test("source edits cancel a pending PDF and retry uses the current draft", async ({ page }) => {
  await page.goto("/editor");
  await page.getByTestId("editor-mode-code").first().click();
  const editor = page.locator(".cm-content").first();
  await expect(editor).toContainText("Alex Chen");
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, options?: Transferable[] | StructuredSerializeOptions) {
      const deliver = () => send.call(this, message, Array.isArray(options) ? { transfer: options } : options);
      if (message?.kind === "pdf") {
        Worker.prototype.postMessage = send;
        document.documentElement.dataset.pendingPdf = "true";
        window.addEventListener("resume-pdf", deliver, { once: true });
      } else {
        deliver();
      }
    };
  });
  const downloads: string[] = [];
  page.on("download", download => downloads.push(download.suggestedFilename()));
  await page.getByTestId("export-dropdown-btn").click();
  await page.getByTestId("export-pdf-menu-item").click();
  await expect(page.locator("html")).toHaveAttribute("data-pending-pdf", "true");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" draft");
  await expect(editor).toContainText("Engineer draft");
  await page.evaluate(() => window.dispatchEvent(new Event("resume-pdf")));
  await expect(page.getByTestId("export-error-recovery-banner")).toContainText("document changed");
  expect(downloads).toEqual([]);
  await expect(editor).toContainText("Engineer draft");
  const retry = page.waitForEvent("download");
  await page.getByTestId("fallback-download-pdf-btn").click();
  expect((await retry).suggestedFilename()).toBe("Alex_Chen.pdf");
});
