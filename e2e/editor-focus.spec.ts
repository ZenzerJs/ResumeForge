import { expect, test, type Page } from "@playwright/test";

const title = "R2 – API Engineer";
const typstContent = Array.from({ length: 120 }, (_, index) => "- Project " + (index + 1)).join("\n");
const trigger = (page: Page) => page.getByRole("button", { name: "Focus mode", exact: true });
const toolbar = (page: Page) => page.getByTestId("focus-toolbar");
const action = (page: Page, name: string) => toolbar(page).getByRole("button", { name, exact: true });

async function openVariant(page: Page) {
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    if (path === "/api/variants/r2") return route.fulfill({ json: { success: true, data: {
      id: "r2", variantTitle: title, typstContent, job: { company: "Example", roleTitle: "API Engineer" },
    } } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.goto("/editor?variantId=r2");
  await expect(page.getByTestId("doc-badge-variant")).toContainText(title);
  const source = page.locator(".cm-content").first();
  const codeTab = page.getByTestId("editor-mode-code").first();
  if (await codeTab.getAttribute("aria-selected") !== "true") await codeTab.click();
  await expect(source).toContainText("Project 1");
  return source;
}

test("RF-26 focus preview and exit preserve the variant, selection, scroll and undo history", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const source = await openVariant(page);
  await source.press("ControlOrMeta+End");
  await source.press("PageUp");
  await source.press("End");
  await page.keyboard.insertText(" Python");
  await source.press("Control+Shift+ArrowLeft");
  const selection = () => page.evaluate(() => window.getSelection()?.toString());
  await expect.poll(selection).toBe("Python");
  const scroll = () => page.locator(".cm-scroller").first().evaluate(node => node.scrollTop);
  await expect.poll(scroll).toBeGreaterThan(0);
  const top = await scroll();

  await trigger(page).click();
  await expect(toolbar(page)).toContainText(title);
  await expect(action(page, "Exit focus")).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("focus-1440.png") });
  await action(page, "Preview").click();
  await expect(page.getByTestId("typst-paper-sheet").first()).toBeVisible({ timeout: 15_000 });
  await action(page, "Edit").click();
  await expect(source).toContainText("Python");
  await expect.poll(scroll).toBeCloseTo(top, 0);
  await source.focus();
  await expect.poll(selection).toBe("Python");

  await action(page, "Exit focus").click();
  await expect(trigger(page)).toBeFocused();
  await expect(page).toHaveURL(/variantId=r2/);
  await expect(page.getByTestId("doc-badge-variant")).toContainText(title);
  await expect.poll(scroll).toBeCloseTo(top, 0);
  await source.focus();
  await expect.poll(selection).toBe("Python");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(source).not.toContainText("Python");
});

test("RF-26 Escape dismisses shortcuts before leaving focus mode", async ({ page }) => {
  await openVariant(page);
  await trigger(page).click();
  await page.keyboard.press("Control+/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(action(page, "Exit focus")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toolbar(page)).toBeHidden();
  await expect(trigger(page)).toBeFocused();
});

test("RF-26 a reduced motion phone keeps compile errors and exit reachable", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const source = await openVariant(page);
  await trigger(page).click();
  await source.press("ControlOrMeta+End");
  await page.keyboard.insertText("\n#invalid_function_call_test_xyz()");
  await expect(toolbar(page).getByRole("alert")).toContainText("invalid_function_call_test_xyz", { timeout: 15_000 });
  await expect(toolbar(page).getByRole("alert")).not.toContainText("Line 1 ·");
  const exit = action(page, "Exit focus");
  await page.screenshot({ path: testInfo.outputPath("focus-320.png") });
  await expect(exit).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await exit.click();
  await expect(trigger(page)).toBeVisible();
  await expect(source).toContainText("invalid_function_call_test_xyz");
});
