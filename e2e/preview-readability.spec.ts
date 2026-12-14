import { expect, test } from "@playwright/test";

const typstSource = `#set page(margin: 1in)
#show heading: set text(fill: rgb("#1553a3"))
= José García

#grid(columns: (2fr, 1fr), gutter: 12pt,
  [
    == Experience
    - Built TypeScript services
    - Reviewed API designs
  ],
  [
    == Dates
    2022 – 2025
  ],
)

== Skills
- SQL`;

for (const width of [1440, 320]) {
  test("RF-21 reads the compiled PDF and preserves edits across views at " + width + "px", async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/resumes") return route.fulfill({ json: { success: true, data: [
        { id: "readability", isMaster: true, title: "Custom Typst", typstSource },
      ] } });
      if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
      if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
      return route.fulfill({ json: { success: true, data: [] } });
    });
    await page.goto("/editor");
    await page.getByTestId("editor-mode-code").first().click();
    const editor = page.locator(".cm-content").first();
    await expect(editor).toContainText("José García");
    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" and Python");
    await expect(editor).toContainText("SQL and Python");
    if (width === 320) await page.getByTestId("editor-tab-preview").click();

    const mode = page.getByTestId("readability-mode");
    const sheet = page.getByTestId("typst-paper-sheet");
    const reading = page.getByTestId("pdf-reading-order");
    await expect(sheet).toBeVisible({ timeout: 15_000 });
    await mode.selectOption("text");
    await expect(reading).toContainText("SQL and Python", { timeout: 15_000 });
    await expect(reading).not.toContainText("possible omissions");
    await expect(reading.locator("ol")).toContainText(
      /José García[\s\S]*Experience[\s\S]*Built TypeScript services[\s\S]*Reviewed API designs[\s\S]*Dates[\s\S]*2022[\s\S]*2025[\s\S]*Skills/
    );
    await expect(reading).not.toContainText("#grid");
    await page.screenshot({ path: testInfo.outputPath("reading-order.png") });

    await mode.selectOption("phone");
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate(node => node.clientWidth)).toBeLessThanOrEqual(390);
    await mode.selectOption("grayscale");
    await expect(sheet).toHaveCSS("filter", "grayscale(1)");
    await page.screenshot({ path: testInfo.outputPath("grayscale.png") });
    await mode.selectOption("paper");
    await expect(sheet).toHaveCSS("filter", "none");
    const zoom = page.getByTestId("preview-view-toggle-btn");
    await zoom.click();
    await expect(zoom).toHaveAccessibleName("100% preview zoom");
    await expect.poll(() => sheet.evaluate(node => node.clientWidth)).toBeGreaterThan(800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await zoom.click();
    await expect(zoom).toHaveAccessibleName("Fit width preview zoom");
    if (width === 320) await page.getByTestId("editor-tab-editor").click();
    await expect(editor).toContainText("SQL and Python");
  });
}
