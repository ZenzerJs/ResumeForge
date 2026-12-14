import { expect, test, type Page } from "@playwright/test";

const comparisonPath = "**/api/variants/r2/comparison";
const master = {
  id: "master",
  title: "Master",
  source: '#section("Experience")\n- Built an API',
  updatedAt: "2026-12-01T12:00:00.000Z",
};
const first = {
  id: "r1",
  title: "First draft",
  source: '#section("Experience")\n- Built a REST API',
  updatedAt: "2026-12-02T12:00:00.000Z",
};
const comparison = {
  baselines: [master, first],
  citations: [{ section: "Experience", after: "Built a Go API", title: "Project", text: "Verified proof" }],
};

async function openComparison(page: Page) {
  await page.route("**/api/resumes", route => route.fulfill({
    json: { success: true, data: [{ id: master.id, isMaster: true, typstSource: master.source }] },
  }));
  await page.route("**/api/evidence", route => route.fulfill({ json: { success: true, data: [] } }));
  await page.route("**/api/variants/r2", route => route.fulfill({
    json: { success: true, data: {
      id: "r2", variantTitle: "Second draft", typstContent: '#section("Experience")\n- Built a Go API',
      job: { company: "Example", roleTitle: "API Engineer" },
    } },
  }));
  await page.goto("/editor?variantId=r2");
  await expect(page.getByTestId("doc-badge-variant")).toContainText("Second draft");
  await page.getByRole("button", { name: "Compare versions" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare versions" });
  await expect(dialog.getByRole("heading", { name: "Compare versions" })).toBeVisible();
  return dialog;
}

for (const width of [1440, 320]) {
  test("compares a draft, reveals verified evidence and restores a copy at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const restores: unknown[] = [];
    await page.route(comparisonPath, route => {
      if (route.request().method() === "POST") {
        restores.push(route.request().postDataJSON());
        return route.fulfill({ status: 201, json: { id: "r3" } });
      }
      return route.fulfill({ json: comparison });
    });
    const dialog = await openComparison(page);
    const baseline = dialog.getByRole("combobox", { name: "Baseline" });
    const edit = dialog.getByRole("article", { name: "Edited in Experience" });
    await baseline.selectOption(master.id);
    await expect(edit).toContainText("Built an API");
    await baseline.selectOption(first.id);
    await expect(edit).not.toContainText("Built an API");
    const before = edit.getByText("Built a REST API", { exact: true });
    const after = edit.getByText("Built a Go API", { exact: true });
    await expect(before).toBeVisible();
    await expect(after).toBeVisible();
    await expect.poll(async () => {
      const [left, right] = await Promise.all([before.boundingBox(), after.boundingBox()]);
      if (!left || !right) return false;
      return width === 320 ? right.y >= left.y + left.height : right.x >= left.x + left.width;
    }).toBe(true);
    const summary = edit.locator("summary").filter({ hasText: "Evidence · Project" });
    await expect(edit.getByText("Verified proof")).toBeHidden();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(edit.getByText("Verified proof")).toBeVisible();
    await expect.poll(() => dialog.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.left >= -1 && rect.right <= window.innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1;
    })).toBe(true);
    await dialog.getByRole("button", { name: "Restore as new draft" }).click();
    await expect(dialog.getByRole("link", { name: "Open new draft" })).toHaveAttribute("href", /[?&]variantId=r3(?:&|$)/);
    expect(restores).toEqual([{ id: first.id, updatedAt: first.updatedAt }]);
    await expect(page).toHaveURL(/variantId=r2/);
  });
}

test("recovers from an unavailable comparison without leaving the current draft", async ({ page }) => {
  let attempts = 0;
  await page.route(comparisonPath, route => {
    if (++attempts === 1) {
      return route.fulfill({ status: 404, json: { error: "This version is unavailable. Refresh and choose another version." } });
    }
    return route.fulfill({ json: comparison });
  });
  const dialog = await openComparison(page);
  await expect(dialog.getByText(/unavailable/i)).toBeVisible();
  await dialog.getByRole("button", { name: /retry|refresh|try again/i }).click();
  await expect(dialog.getByRole("article", { name: "Edited in Experience" })).toBeVisible();
  expect(attempts).toBe(2);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("doc-badge-variant")).toContainText("Second draft");
});
