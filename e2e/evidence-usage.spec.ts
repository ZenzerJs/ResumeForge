import { expect, test } from "@playwright/test";

test("RF-18 reconciles accepted versions and keeps new evidence editable", async ({ page }) => {
  const user = { id: "rf18-user", email: "rf18@example.test", username: "Tester" };
  const item = {
    id: "e1", title: "Queue delivery", type: "project", tags: ["Go"], status: "verified",
    verifiedSummary: "Built a queue", bullets: [{ id: "b1", text: "Implemented a queue", verified: true }],
  };
  const accepted = [{
    id: "j1", company: "Northwind", roleTitle: "Developer",
    versions: ["v1", "v2"].map(id => ({ id, title: "Draft " + id, date: "2026-12-10T00:00:00Z" })),
  }];
  const suggested = [{ id: "j2", company: "Contoso", roleTitle: "Engineer" }];
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/evidence/usage") {
      return route.fulfill({ json: { userId: user.id, data: [{ id: item.id, accepted, suggested }] } });
    }
    const data = path === "/api/auth/me" ? user : path === "/api/evidence"
      ? [item, { ...item, id: "e2", title: "Cache maintenance", verifiedSummary: "Maintained a cache", bullets: [] }]
      : [];
    return route.fulfill({ json: { success: true, guest: false, data } });
  });
  await page.goto("/library");
  const reused = page.locator("#evidence-row-e1").getByTestId("evidence-usage");
  await reused.locator("summary").click();
  await expect(reused).toContainText("Accepted edits for 1 job · 2 saved versions");
  await expect(reused.getByRole("link")).toHaveCount(2);
  await expect(reused.getByRole("link").last()).toHaveAttribute("href", "/editor?variantId=v2");
  await expect(reused).toContainText("Northwind");
  await expect(reused).toContainText("Contoso");
  await expect(reused).toContainText("Submitted use is unknown");
  const empty = page.locator("#evidence-row-e2").getByTestId("evidence-usage");
  await empty.locator("summary").click();
  await expect(empty).toContainText("No accepted edits cite this item yet.");
  await empty.getByRole("button", { name: "Edit evidence" }).click();
  await expect(page.getByRole("dialog", { name: "Edit Evidence Item" })).toBeVisible();
});
