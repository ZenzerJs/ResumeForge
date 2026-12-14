import { expect, test, type Page } from "@playwright/test";

const guide = (page: Page) => page.getByRole("button", { name: "How verification works" });
const preview = (page: Page) => page.getByRole("button", { name: "Preview example" });
const example = (page: Page) => page.getByText(/Built a payment API/);

async function openLibrary(page: Page, signedIn = false) {
  const writes: string[] = [];
  const account = signedIn ? { id: "verified-user", email: "verified@example.test", username: "verified" } : null;
  const item = {
    id: "systems", title: "Systems Engineer", organization: "Example Labs", dates: "2023 - Present",
    verifiedSummary: "Built a queue", tags: ["Go"], status: "verified",
    bullets: [{ id: "queue", text: "Implemented a queue in Go", verified: true }],
  };
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    const data = path === "/api/auth/me" ? account : path === "/api/evidence" && signedIn ? [item] : [];
    return route.fulfill({ json: { success: true, guest: !signedIn, data } });
  });
  await page.goto("/library");
  return writes;
}

test("RF-28 a new guest can preview an example without adding evidence", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const writes = await openLibrary(page);
  await expect(guide(page)).toHaveAttribute("aria-expanded", "true");
  await expect(example(page)).toBeHidden();
  await preview(page).press("Enter");
  await expect(example(page)).toBeVisible();
  await expect(page.getByTestId("evidence-item-card")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Hide example" }).click();
  await expect(example(page)).toBeHidden();
  await preview(page).click();
  await page.getByRole("button", { name: "Add your own evidence" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByPlaceholder("e.g. Software Engineer Intern")).toHaveValue("");
  await expect(form.getByPlaceholder(/Detailed summary/)).toHaveValue("");
  await expect(form.getByPlaceholder(/Developed high-throughput/)).toHaveValue("");
  expect(writes).toEqual([]);
});

test("RF-28 dismissal restores keyboard focus and survives reload", async ({ page }) => {
  const writes = await openLibrary(page);
  await preview(page).click();
  await page.getByRole("button", { name: "Dismiss tips" }).press("Space");
  await expect(guide(page)).toBeFocused();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "false");
  await guide(page).press("Enter");
  await expect(preview(page)).toBeVisible();
  await expect(example(page)).toBeHidden();
  expect(writes).toEqual([]);
});

test("RF-28 guest dismissal does not hide guidance for a new account in the same tab", async ({ page }) => {
  const writes = await openLibrary(page);
  await page.getByRole("button", { name: "Dismiss tips" }).click();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "false");
  await page.route(/\/api\/(?:auth\/me|evidence)$/, route => {
    if (route.request().method() !== "GET") return route.fallback();
    const data = route.request().url().endsWith("/auth/me")
      ? { id: "new-account", email: "new@example.test", username: "new" } : [];
    return route.fulfill({ json: { success: true, guest: false, data } });
  });
  await page.reload();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "true");
  await expect(preview(page)).toBeVisible();
  expect(writes).toEqual([]);
});

test("RF-28 a verified account can open the collapsed guide in place", async ({ page }) => {
  const writes = await openLibrary(page, true);
  const card = page.getByTestId("evidence-item-card").filter({ hasText: "Systems Engineer" });
  await expect(card).toBeVisible();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "false");
  const before = page.url();
  await guide(page).click();
  await expect(guide(page)).toHaveAttribute("aria-expanded", "true");
  await expect(preview(page)).toBeVisible();
  await expect(page).toHaveURL(before);
  await expect(card).toBeVisible();
  expect(writes).toEqual([]);
});
