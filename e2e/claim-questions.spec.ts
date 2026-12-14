import { expect, test } from "@playwright/test";

test.describe("RF-38 interview questions from submitted claims", () => {
  test("RF-38-2 uses the saved submitted revision after master edits, opens the original excerpt, and keeps private notes across reload", async ({ page }) => {
    const claimText = "Reduced RF38 dashboard latency by 35% for enterprise customers.";
    const editedMasterSource = "= Edited Current Master\n\nThis master resume was changed after submission.";
    const submittedTypst = [
      '#entry(title: "RF38 Example Co", role: "Platform Engineer", details: [',
      `- ${claimText}`,
      "])",
    ].join("\n");

    await page.addInitScript((typst) => {
      sessionStorage.setItem("rf:v2:account:user-rf38:resumeforge_typst_source", typst);
    }, editedMasterSource);

    let aiProviderCalls = 0;
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;

      if (path.startsWith("/api/ai/")) {
        aiProviderCalls += 1;
        return route.abort();
      }
      if (path === "/api/demo-config") {
        return route.fulfill({ json: { demoMode: false, signupEnabled: true } });
      }
      if (path === "/api/auth/me") {
        return route.fulfill({
          json: {
            success: true,
            guest: false,
            data: {
              id: "user-rf38",
              email: "rf38@example.com",
              username: "rf38",
            },
          },
        });
      }
      if (path === "/api/jobs") {
        return route.fulfill({
          json: {
            success: true,
            data: [
              {
                id: "job-rf38",
                company: "RF38 Example Co",
                roleTitle: "Platform Engineer",
                status: "APPLIED",
                appliedVariantId: "variant-rf38",
                variants: [
                  {
                    id: "variant-rf38",
                    variantTitle: "RF38 submitted revision",
                    status: "EXPORTED",
                    createdAt: "2026-01-15T12:00:00.000Z",
                  },
                ],
              },
            ],
          },
        });
      }
      if (path === "/api/jobs/job-rf38") {
        return route.fulfill({
          json: {
            success: true,
            data: {
              id: "job-rf38",
              company: "RF38 Example Co",
              roleTitle: "Platform Engineer",
              status: "APPLIED",
              appliedVariantId: "variant-rf38",
              variants: [
                {
                  id: "variant-rf38",
                  variantTitle: "RF38 submitted revision",
                  status: "EXPORTED",
                  createdAt: "2026-01-15T12:00:00.000Z",
                },
              ],
            },
          },
        });
      }
      if (path === "/api/variants/variant-rf38") {
        return route.fulfill({
          json: {
            success: true,
            data: {
              id: "variant-rf38",
              variantTitle: "RF38 submitted revision",
              typstContent: submittedTypst,
              patches: [
                {
                  id: "patch-rf38",
                  status: "ACCEPTED",
                  afterContent: claimText,
                  evidenceCitations: JSON.stringify(["ev-rf38"]),
                  citations: [
                    {
                      evidenceId: "ev-rf38",
                      bulletId: "bullet-rf38",
                      sourceTitle: "RF38 Platform Engineer",
                      sourceExcerpt: claimText,
                    },
                  ],
                },
              ],
            },
          },
        });
      }
      if (path === "/api/evidence") {
        return route.fulfill({
          json: {
            success: true,
            data: [
              {
                id: "ev-rf38",
                title: "RF38 Platform Engineer",
                verifiedSummary: `Original verified summary for ${claimText}`,
                status: "verified",
                bullets: [
                  {
                    id: "bullet-rf38",
                    evidenceId: "ev-rf38",
                    text: "Changed after patch acceptance",
                    verified: true,
                  },
                ],
              },
            ],
          },
        });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });

    await page.goto("/practice?jobId=job-rf38");
    await expect(page.getByTestId("claim-questions-panel")).toBeVisible();
    await expect(page.getByTestId("claim-revision-kind")).toHaveText("Submitted revision");
    await expect(page.locator('[data-testid^="claim-text-"]').first()).toHaveText(claimText);
    await expect(
      page.getByText(/How was the 35% measured, what baseline methodology did you use, and how was the result verified\?/)
    ).toBeVisible();
    await expect(page.getByText("This master resume was changed after submission.")).toHaveCount(0);

    const notesEditor = page.locator('[data-testid^="claim-prep-notes-"]').first();
    await page.locator('[data-testid^="claim-evidence-toggle-"]').first().click();
    const excerptRegion = page.locator('[data-testid^="claim-evidence-excerpts-"]').first();
    await expect(excerptRegion.getByText("RF38 Platform Engineer")).toBeVisible();
    await expect(excerptRegion.getByText(claimText)).toBeVisible();

    const privateNote = "Explain the baseline and verification chain for RF-38.";
    await notesEditor.fill(privateNote);
    await expect(notesEditor).toHaveValue(privateNote);
    await page.reload();
    await expect(page.locator('[data-testid^="claim-prep-notes-"]').first()).toHaveValue(privateNote);
    expect(aiProviderCalls).toBe(0);
  });
});
