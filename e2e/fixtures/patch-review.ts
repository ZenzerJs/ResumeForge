import { expect, type Page } from "@playwright/test";

export function reviewDialog(page: Page) {
  return page.getByRole("dialog", { name: "Review AI request" });
}

export async function approveReview(page: Page) {
  await reviewDialog(page).getByRole("button", { name: "Send to AI" }).click();
}

// Register after the generation mock so only approved sends reach its handler.
export async function mockPatchReview(page: Page) {
  const digest = "a".repeat(64);
  await page.route("**/api/*/generate-patches", async route => {
    const { review } = route.request().postDataJSON();
    if (review?.mode === "preview") {
      return route.fulfill({ json: {
        success: true,
        sections: [{ title: "Requirements", value: "TypeScript" }],
        digest,
      } });
    }
    expect(review).toMatchObject({ mode: "send", removeContact: true, digest });
    await route.fallback();
  });
}
