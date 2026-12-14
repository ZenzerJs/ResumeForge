import { test, expect } from "@playwright/test";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PDFParse } = require("pdf-parse");

test.describe("Typst Live-Preview Workspace E2E Tests", () => {
  test.beforeEach(async ({ page }) => {
    // Managed layout v2 renders PDF pages. Exercise the SVG renderer with
    // explicit custom Typst instead of racing the starter document load.
    await page.route("**/api/resumes", route => route.fulfill({
      json: { success: true, data: [{
        id: "svg-fixture", isMaster: true, title: "Custom Typst",
        typstSource: "= Test Master Typst\n\nBackend Developer\n\n== Technical Skills\n- TypeScript",
      }] },
    }));
    await page.goto("/editor");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test("1. Launches /editor, initializes WASM compiler, and renders non-empty SVG preview", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.waitForSelector(".typst-preview-svg svg", { timeout: 15000 });

    const svgHtml = await page.locator(".typst-preview-svg").innerHTML();
    expect(svgHtml.length).toBeGreaterThan(100);
    expect(svgHtml).toContain("<svg");
    const svgSecurity = await page.locator(".typst-preview-svg svg").evaluate((svg) => ({
      unsafeTags: svg.querySelectorAll("script, style, foreignObject").length,
      unsafeEventAttrs: Array.from(svg.querySelectorAll("*")).some((el) =>
        Array.from(el.attributes).some((attr) => /^on/i.test(attr.name))
      ),
      unsafeLinks: Array.from(svg.querySelectorAll("a")).filter((a) => {
        const href = a.getAttribute("href") ?? a.getAttribute("xlink:href") ?? "";
        return /^(?:javascript|data|vbscript|file):/i.test(href);
      }).length,
      unsafeExternalRefs: Array.from(svg.querySelectorAll("use, image")).filter((el) => {
        const href = el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "";
        return href.length > 0 && !href.startsWith("#");
      }).length,
    }));
    expect(svgSecurity).toEqual({
      unsafeTags: 0,
      unsafeEventAttrs: false,
      unsafeLinks: 0,
      unsafeExternalRefs: 0,
    });
  });

  test("2. Edits source via CodeMirror, asserts preview updates with zero console errors", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.waitForSelector(".typst-preview-svg svg", { timeout: 15000 });

    const initialSvg = await page.locator(".typst-preview-svg").innerHTML();

    // Switch to Typst Source mode and click editor content (using first visible desktop editor)
    await page.getByTestId("editor-mode-code").first().click();
    const cmContent = page.locator(".cm-content").first();
    await expect(cmContent).toBeVisible();
    await cmContent.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n= E2E Preview Update\n");

    // Wait for compilation update
    await expect(cmContent).toContainText("E2E Preview Update");
    await expect
      .poll(async () => await page.locator(".typst-preview-svg").innerHTML(), { timeout: 15000 })
      .not.toBe(initialSvg);
    await expect(page.locator(".typst-preview-svg svg").first()).toBeVisible({ timeout: 15000 });

    const updatedSvg = await page.locator(".typst-preview-svg").innerHTML();
    expect(updatedSvg.length).toBeGreaterThan(100);

    // Assert zero console errors during load and edit cycle
    expect(consoleErrors).toEqual([]);
  });

  test("3. Invalid Typst reports the unknown variable without inventing a line and retains the last valid SVG", async ({ page }) => {
    await page.waitForSelector(".typst-preview-svg svg", { timeout: 15000 });

    const validSvgBefore = await page.locator(".typst-preview-svg").innerHTML();
    expect(validSvgBefore.length).toBeGreaterThan(100);

    // Switch to Typst Source mode and type invalid syntax at end of editor
    await page.getByTestId("editor-mode-code").first().click();
    const cmContent = page.locator(".cm-content").first();
    await expect(cmContent).toBeVisible();
    await cmContent.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n\n#invalid_function_call_test_xyz()");

    // Wait for error banner
    await page.waitForSelector("text=Compilation Error", { timeout: 10000 });

    // The compiler supplies the unknown name but no source location for this error.
    const errorBanner = page.locator("text=Compilation Error").locator("..");
    await expect(page.getByText("unknown variable: invalid_function_call_test_xyz")).toBeVisible();
    await expect(errorBanner).not.toContainText(/\bLine 1\b/);
    await expect(page.getByText("Showing last valid compilation preview below.")).toBeVisible();

    // Assert last valid preview SVG is still present (not cleared)
    const validSvgAfter = await page.locator(".typst-preview-svg").innerHTML();
    expect(validSvgAfter.length).toBeGreaterThan(100);
    expect(validSvgAfter).toContain("<svg");
  });

  test("4. Export PDF downloads valid PDF file with extractable text", async ({ page }) => {
    await page.waitForSelector(".typst-preview-svg svg", { timeout: 15000 });

    await page.getByTestId("editor-mode-code").first().click();
    const editor = page.locator(".cm-content").first();
    await expect(editor).toBeVisible();
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("= ResumeForge Export Probe\n\nAlex Morgan · Backend Developer\n");
    await page.keyboard.press("Control+s");
    await page.waitForSelector(".typst-preview-svg svg", { timeout: 15000 });

    // Intercept download event
    const downloadPromise = page.waitForEvent("download");
    if (await page.locator("[data-testid='export-dropdown-btn']").isVisible()) {
      await page.click("[data-testid='export-dropdown-btn']");
      await page.getByTestId("export-generic").check();
      await page.click("[data-testid='export-pdf-menu-item']");
    } else {
      await page.click("button:has-text('Export PDF')");
    }
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe("resume.pdf");

    // Read download stream buffer
    const path = await download.path();
    expect(path).toBeTruthy();

    if (path) {
      const fs = await import("fs");
      const pdfBuffer = fs.readFileSync(path);
      expect(pdfBuffer.length).toBeGreaterThan(500);

      // Parse PDF text using PDFParse instance
      const parser = new PDFParse({ data: pdfBuffer });
      const textResult = await parser.getText();
      const extractedText = typeof textResult === "string" ? textResult : (textResult?.text || String(textResult));

      expect(extractedText).toBeTruthy();
      expect(extractedText.length).toBeGreaterThan(10);
      expect(extractedText).toMatch(/Alex Morgan|ResumeForge|Technical Skills|Test Master Typst|Database Master|Jane Smith|Backend Developer|Export Probe/i);
    }
  });
});
