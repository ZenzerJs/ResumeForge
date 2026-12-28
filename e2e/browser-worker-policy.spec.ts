import { expect, test } from "@playwright/test";

test("only the built-in Typst worker entry receives its compiler eval exception", async ({ page, request }) => {
  const workerReady = page.waitForEvent("worker", {
    predicate: (worker) => /\/rf-typst-compiler\.[a-f0-9]{8,64}\.js$/.test(new URL(worker.url()).pathname),
  });
  const app = await page.goto("/editor", { waitUntil: "domcontentloaded" });
  expect(app?.headers()["content-security-policy"]).not.toContain("'unsafe-eval'");
  const worker = await workerReady;
  const workerResponse = await request.get(worker.url());
  expect(workerResponse.ok()).toBe(true);
  const policy = workerResponse.headers()["content-security-policy"];
  expect(policy).toContain("script-src 'self' 'unsafe-eval'");
  expect(policy).toContain("connect-src 'self';");
  expect(policy).toContain("worker-src 'none'");
  const regularScript = await page.locator('script[src^="/_next/static/"]').first().getAttribute("src");
  expect(regularScript).toBeTruthy();
  const regularResponse = await request.get(regularScript!);
  expect(regularResponse.ok()).toBe(true);
  const baseline = regularResponse.headers()["content-security-policy"];
  expect(baseline).toContain("script-src");
  expect(baseline).not.toContain("'unsafe-eval'");
});
