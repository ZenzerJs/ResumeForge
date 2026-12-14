import { expect, test, type Page } from "@playwright/test";

const desktop = { width: 1440, height: 900 };
const reset = (page: Page) => page.getByRole("button", { name: "Reset layout" });
const codeWidth = (page: Page) => page.getByTestId("panel-code").evaluate(el => el.clientWidth);

test.use({ viewport: desktop });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    if (path === "/api/resumes") return route.fulfill({ json: { success: true, data: [
      { id: "layout", isMaster: true, title: "Layout test", typstSource: "= Skills\nSQL" },
    ] } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
});

async function resizeEditor(page: Page) {
  await page.goto("/editor");
  await expect(page.getByTestId("expand-ai-sidebar-btn")).toBeVisible();
  const initialWidth = await codeWidth(page);
  await page.getByLabel("Resize editor and preview panes").press("ArrowRight");
  await expect.poll(() => codeWidth(page)).toBeGreaterThan(initialWidth);
  return initialWidth;
}

test("RF-27 keeps a resized desktop layout across a phone visit and reload", async ({ page }) => {
  await resizeEditor(page);
  await page.getByTestId("expand-ai-sidebar-btn").click();
  await expect(page.getByTestId("panel-ai")).toBeVisible();
  const resizedWidth = await codeWidth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("editor-tab-preview")).toBeVisible();
  await expect(reset(page)).toBeHidden();

  await page.setViewportSize(desktop);
  await expect(page.getByTestId("panel-ai")).toBeVisible();
  await expect.poll(() => codeWidth(page)).toBe(resizedWidth);
  await page.reload();
  await expect(page.getByTestId("panel-ai")).toBeVisible();
  await expect.poll(() => codeWidth(page)).toBe(resizedWidth);
});

test("RF-27 saves the 1100px split separately from the wide desktop split", async ({ page }) => {
  await resizeEditor(page);
  const wide = await codeWidth(page);
  const narrow = { width: 1100, height: 800 };
  await page.setViewportSize(narrow);
  await expect(page.getByTestId("panel-ai")).toHaveCount(0);
  const before = await codeWidth(page);
  await page.getByLabel("Resize editor and preview panes").press("ArrowLeft");
  await expect.poll(() => codeWidth(page)).toBeLessThan(before);
  const resized = await codeWidth(page);
  await page.reload();
  await expect.poll(() => codeWidth(page)).toBe(resized);
  await page.setViewportSize(desktop);
  await expect(page.getByTestId("panel-ai")).toHaveCount(1);
  await expect.poll(() => codeWidth(page)).toBe(wide);
  await page.setViewportSize(narrow);
  await expect.poll(() => codeWidth(page)).toBe(resized);
});

test("RF-27 an oversized saved floating window fits on load and live resize", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("resumeforge_ai_popped_out", "true");
    localStorage.setItem("resumeforge_assistant_window", JSON.stringify({
      version: 1, mode: "floating", geometry: { x: 3500, y: 1200, width: 2500, height: 1700 },
    }));
  });
  await page.goto("/editor");
  const assistant = page.getByTestId("ai-assistant-window");
  await expect(assistant).toHaveAttribute("data-mode", "floating");
  const fits = () => assistant.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 &&
      rect.right <= window.innerWidth && rect.bottom <= window.innerHeight;
  });
  await expect.poll(fits).toBe(true);
  await page.setViewportSize({ width: 1300, height: 400 });
  await expect.poll(fits).toBe(true);
  await expect(assistant.getByTestId("window-resize-handle")).toBeInViewport();
});

test("RF-27 reset restores default panels, clears preferences and keeps source edits", async ({ page }) => {
  const initialWidth = await resizeEditor(page);
  await page.getByTestId("editor-mode-code").first().click();
  const source = page.locator(".cm-content").first();
  await expect(source).toContainText("SQL");
  await source.press("ControlOrMeta+End");
  await page.keyboard.insertText(" and Python");
  await expect(source).toContainText("SQL and Python");
  await page.getByTestId("expand-ai-sidebar-btn").click();
  await page.getByTestId("panel-ai").getByRole("button", { name: /pop out/i }).click();
  await page.getByTestId("ai-assistant-window").getByRole("button", { name: "Float window freely" }).click();
  const preferences = () => page.evaluate(() => [
    localStorage.getItem("resumeforge_editor_layout"),
    localStorage.getItem("resumeforge_ai_popped_out"),
    localStorage.getItem("resumeforge_assistant_window"),
  ]);
  expect(await preferences()).toEqual([expect.any(String), "true", expect.any(String)]);

  await reset(page).click();
  await expect(page.getByTestId("ai-assistant-window")).toBeHidden();
  await expect(page.getByTestId("expand-ai-sidebar-btn")).toBeVisible();
  await expect.poll(() => codeWidth(page)).toBe(initialWidth);
  await expect(source).toContainText("SQL and Python");
  expect(await preferences()).toEqual([null, null, null]);
});

test("RF-27 blocked layout storage still allows a session reset", async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (key: string, value?: string) {
        if (key === "resumeforge_editor_layout" || key === "resumeforge_ai_popped_out") {
          throw new DOMException("Storage blocked", "SecurityError");
        }
        return Reflect.apply(original, this, [key, value]);
      };
    }
  });
  const initialWidth = await resizeEditor(page);
  await reset(page).click();
  await expect.poll(() => codeWidth(page)).toBe(initialWidth);
  await expect(page.getByRole("status").filter({ hasText: /storage unavailable/i })).toBeVisible();
});
