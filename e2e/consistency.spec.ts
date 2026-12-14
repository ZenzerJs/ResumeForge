import { expect, test } from "@playwright/test";

test("RF-23-2 keeps a draft email exception only for the acknowledged revision", async ({ page }) => {
  const master = {
    id: "master", title: "Master", updatedAt: "2026-12-01T12:00:00.000Z",
    source: "= Alex Chen\nmaster\\@example.com\n\n== Experience",
  };
  const draft = {
    id: "r2", variantTitle: "Second draft",
    typstContent: "= Alex Chen\n\ndraft\\@example.com\n\n== Experience",
    job: { company: "Example", roleTitle: "API Engineer" },
  };
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: true, data: null } });
    if (path === "/api/resumes") {
      return route.fulfill({ json: { success: true, data: [{ id: master.id, isMaster: true, typstSource: master.source }] } });
    }
    if (path === "/api/variants/r2") return route.fulfill({ json: { success: true, data: draft } });
    if (path === "/api/variants/r2/comparison") {
      return route.fulfill({ json: { baselines: [master], citations: [] } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await page.goto("/editor?variantId=r2");
  await expect(page.getByTestId("doc-badge-variant")).toContainText(draft.variantTitle);
  await page.getByTestId("editor-mode-code").first().click();
  const editor = page.locator(".cm-content").first();
  await expect(editor).toContainText("draft\\@example.com");

  const compare = page.getByRole("button", { name: "Compare versions" });
  const dialog = page.getByRole("dialog", { name: "Compare versions" });
  const warning = dialog.getByTestId("contact-mismatch");
  await compare.click();
  await expect(warning).toContainText("master@example.com");
  await expect(warning).toContainText(/line 2\b/i);
  await expect(warning).toContainText("draft@example.com");
  await expect(warning).toContainText(/line 3\b/i);
  await warning.getByRole("button", { name: "Keep draft email" }).click();
  await expect(warning).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await compare.click();
  await expect(dialog.getByRole("combobox", { name: "Baseline" })).toHaveValue(master.id);
  await expect(warning).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const emailLine = editor.locator(".cm-line").filter({ hasText: "draft\\@example.com" });
  await emailLine.click();
  await page.keyboard.press("Home");
  await page.keyboard.type("new-");
  await expect(editor).toContainText("new-draft\\@example.com");
  await compare.click();
  await expect(warning).toContainText("new-draft@example.com");
  await warning.getByRole("button", { name: "Use master email" }).click();
  await expect(warning).toBeHidden();
  await expect(editor).toContainText("master\\@example.com");
  await expect(editor).not.toContainText("draft\\@example.com");
  expect(writes).toEqual([]);
});
