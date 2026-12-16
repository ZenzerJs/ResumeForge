import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`landing film loads on demand and closes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/landing/resumeforge.mp4")) requests.push(request.url());
    });
    await page.goto("/");
    const watch = page.getByRole("button", { name: /Watch demo/ });
    await expect(watch).toBeVisible();
    expect(requests).toHaveLength(0);
    await watch.click();
    const dialog = page.getByRole("dialog", { name: "ResumeForge in 51 seconds" });
    const video = dialog.locator("video");
    await expect(video).toBeVisible();
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    expect(requests.length).toBeGreaterThan(0);
    expect(await video.evaluate((v) => v.clientWidth)).toBeLessThanOrEqual(width);
    await dialog.getByText("Read the demo summary").click();
    await expect(dialog.locator("#film-summary")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog video")).toHaveCount(0);
    await expect(watch).toBeFocused();
    await watch.click();
    await dialog.getByRole("button", { name: "Close demo" }).click();
    await expect(dialog).toBeHidden();
  });
}
