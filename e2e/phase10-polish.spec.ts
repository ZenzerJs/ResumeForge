import { test, expect } from "@playwright/test";

test.describe("Phase 10 — Production Polish & Editorial Landing Motion E2E Tests", () => {
  test("1. Visiting non-existent route renders branded 404 page (not-found.tsx)", async ({ page }) => {
    await page.goto("/non-existent-route-xyz");
    await page.waitForLoadState("networkidle");

    const header = page.locator("h1", { hasText: "Page not found" });
    await expect(header).toBeVisible();

    const returnBtn = page.locator('a:has-text("Back to home")');
    await expect(returnBtn).toBeVisible();
    await returnBtn.click();

    await expect(page).toHaveURL("/");
  });

  test("2. Root metadata includes Open Graph, Twitter Cards, and theme color tags", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const ogTitle = page.locator('meta[property="og:title"]');
    await expect(ogTitle).toHaveAttribute("content", /ResumeForge/);

    const twitterCard = page.locator('meta[name="twitter:card"]');
    await expect(twitterCard).toHaveAttribute("content", "summary_large_image");

    const themeColor = page.locator('meta[name="theme-color"]');
    await expect(themeColor).toHaveAttribute("content", "#121010");
  });

  test("3. Manifest and Icon routes serve valid 200 HTTP responses", async ({ request }) => {
    const iconRes = await request.get("/icon");
    expect(iconRes.status()).toBe(200);

    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.short_name).toBe("ResumeForge");
  });

  test("4. Landing page separates and restacks the illustrated resume", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const art = page.locator("#art");
    await expect(art).toBeVisible();
    await page.getByRole("button", { name: "Separate layers" }).click();
    await expect(art).toHaveClass(/open/);
    await page.getByRole("button", { name: "Stack layers" }).click();
    await expect(art).not.toHaveClass(/open/);
  });

  test("5. Public landing page keeps workspace quick-start checklist off marketing hero", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await expect(page.getByTestId("consumer-onboarding-checklist")).toHaveCount(0);
    await expect(page.getByTestId("capability-grid-section")).toBeVisible();
  });

  test("6. Upload PDF button remains enabled and immediately clickable", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const uploadBtn = page.locator('[data-testid="upload-pdf-hero-btn"]');
    await expect(uploadBtn).toBeVisible();
    await expect(uploadBtn).toBeEnabled();
  });

  test("7. Workspace tools link to each destination", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const grid = page.getByTestId("capability-grid-section");

    await grid.scrollIntoViewIfNeeded();
    const entries = grid.locator("button.entry");
    await expect(entries.first()).toHaveAttribute("aria-expanded", "true");
    const paths = ["/editor", "/library", "/tailor", "/tracker", "/settings", "/practice"];
    for (const [i, path] of paths.entries()) {
      if (i) await entries.nth(i).click();
      await expect(grid.locator(`a[href="${path}"]`)).toBeVisible();
    }
  });

  test("8. prefers-reduced-motion: reduce renders landing page cleanly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const heroTitle = page.locator("h1");
    await expect(heroTitle).toContainText("Tailor your resume. Keep every claim true.");
  });

  test("9. Responsive viewports (375px mobile, 768px tablet, 1200px desktop) render without horizontal overflow", async ({ page }) => {
    // 375px Mobile Viewport
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-testid="upload-pdf-hero-btn"]')).toBeVisible();

    // Check no horizontal scrollbar on body
    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);

    // 768px Tablet Viewport
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByTestId("capability-grid-section")).toBeVisible();

    // 1200px Desktop Viewport
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(page.locator('[data-testid="capability-grid-section"]')).toBeVisible();

    const footer = page.locator('[data-testid="landing-footer"]');
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toBeVisible();
    await expect(footer.locator('a[href="/privacy"]')).toBeVisible();
  });

  test("10. Privacy policy is reachable from the landing footer", async ({ page }) => {
    await page.goto("/");
    await page.locator('[data-testid="landing-footer"]').scrollIntoViewIfNeeded();
    await page.locator('[data-testid="landing-footer"] a[href="/privacy"]').click();
    await expect(page).toHaveURL(/\/privacy/);
    await expect(page.locator("h1")).toHaveText("Privacy Policy");
  });
});

test("Landing examples update match scores and turn notebook pages", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const [i, score] of [93, 86, 63].entries()) {
    await page.locator("#match .role").nth(i).click();
    await expect(page.locator("#match #pct")).toHaveText(score + "%");
    await expect(page.locator("#match summary")).toContainText(score + "%");
  }

  const canvas = page.locator("#built canvas");
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) =>
    node
      .getContext("2d")
      ?.getImageData(
        Math.round((node.width * 1200) / 2048),
        Math.round((node.height * 900) / 1664),
        1,
        1,
      ).data[3],
  )).toBe(255);
  await page.getByRole("button", { name: "Open Scoring", exact: true }).click();
  await expect(page.locator("#chapter3")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#chapter4")).toBeVisible();
});
