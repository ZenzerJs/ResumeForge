import { expect, test } from "@playwright/test";
import { approveReview, mockPatchReview } from "./fixtures/patch-review";
import { mockReviewWorkspace, source } from "./fixtures/review-workspace";

test("RF-32 settings preview updates before saving, persists across reload, and stays overflow-free at 390px and 1440px", async ({
  page,
}) => {
  await mockReviewWorkspace(page);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/settings");

    const section = page.getByTestId("writing-preferences-settings");
    await expect(section).toBeVisible();
    await section.scrollIntoViewIfNeeded();

    await page.getByTestId("writing-pref-spelling").selectOption("uk");
    await page.getByTestId("writing-pref-length").selectOption("concise");
    await page.getByTestId("writing-pref-tone").selectOption("formal");

    // Synthetic example updates before saving
    await expect(section).toContainText("Unsaved preview");
    const afterExample = page.getByTestId("writing-pref-example-after");
    await expect(afterExample).toContainText("optimised");
    await expect(afterExample).toContainText("PostgreSQL");
    await expect(afterExample).toContainText("42%");
    await expect(afterExample).toContainText("180 ms");
    await expect(afterExample).toContainText("ev-sample-1");

    // No horizontal page overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    await page.getByTestId("save-writing-prefs-btn").click();
    await expect(page.getByTestId("writing-prefs-status")).toContainText(
      "Writing preferences saved in this browser."
    );

    await page.reload();
    await expect(page.getByTestId("writing-pref-spelling")).toHaveValue("uk");
    await expect(page.getByTestId("writing-pref-length")).toHaveValue("concise");
    await expect(page.getByTestId("writing-pref-tone")).toHaveValue("formal");

    await page.getByTestId("reset-writing-prefs-btn").click();
    await expect(page.getByTestId("writing-pref-spelling")).toHaveValue("us");
    await expect(page.getByTestId("writing-pref-length")).toHaveValue("balanced");
    await expect(page.getByTestId("writing-pref-tone")).toHaveValue("direct");
  }
});

test("RF-32 document override on variant R2 sends override preferences while keeping master R1 on workspace default", async ({
  page,
}) => {
  const variantId = "r2-variant";
  const variantSource = source.replace("HarborLedger", "HarborLedger Variant");
  const sentRequests: Array<{ writingPreferences?: Record<string, string>; reviewMode?: string }> = [];

  await page.addInitScript(() => {
    localStorage.setItem(
      "resumeforge_ai_settings",
      JSON.stringify({ provider: "ollama", model: "llama3" })
    );
  });

  await page.route("**/api/**", async (route) => {
    const reqUrl = new URL(route.request().url());
    const pathname = reqUrl.pathname;
    if (pathname === "/api/demo-config") {
      return route.fulfill({ json: { demoMode: false } });
    }
    if (pathname === "/api/auth/me") {
      return route.fulfill({
        json: {
          success: true,
          guest: false,
          data: { id: "review-user", username: "Candidate", email: "review@example.test" },
        },
      });
    }
    if (pathname === "/api/resumes") {
      return route.fulfill({
        json: {
          success: true,
          data: [{ id: "r1-master", title: "Master Resume", isMaster: true, typstSource: source }],
        },
      });
    }
    if (pathname === `/api/variants/${variantId}`) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            id: variantId,
            title: "R2 Backend Variant",
            typstContent: variantSource,
            jobId: "job-1",
            masterResumeId: "r1-master",
          },
        },
      });
    }
    if (pathname === "/api/jobs/extract") {
      return route.fulfill({
        json: {
          success: true,
          data: {
            requiredSkills: ["TypeScript"],
            preferredSkills: [],
            domainTerms: [],
            roleTitle: "Backend Engineer",
          },
        },
      });
    }
    if (pathname === "/api/jobs") {
      return route.fulfill({ json: { success: true, data: { id: "job-1" } } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await mockPatchReview(page);
  await page.route("**/api/ai/generate-patches", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.review?.mode === "preview") {
      return route.fallback();
    }
    sentRequests.push({
      writingPreferences: body?.writingPreferences,
      reviewMode: body?.review?.mode,
    });
    return route.fulfill({
      json: {
        success: true,
        data: {
          verified: [
            {
              id: "patch-1",
              operation: "MODIFY_BULLET",
              targetSection: "Experience",
              before: "- Built HarborLedger Variant with TypeScript.",
              after: "- Optimised HarborLedger Variant with TypeScript.",
              rationale: "Emphasise TypeScript delivery.",
              confidence: 0.9,
              evidenceIds: ["example"],
            },
          ],
          gaps: [],
        },
      },
    });
  });

  // Open R2 variant in Editor, customize override to UK + Concise + Formal
  await page.goto(`/editor?variantId=${variantId}`);
  await page.getByTestId("expand-ai-sidebar-btn").click();
  await page.getByTestId("ai-tab-tailor").click();
  await expect(page.getByTestId("writing-style-override")).toBeVisible();
  await page.getByTestId("writing-style-toggle").click();
  await page.getByTestId("writing-override-spelling").selectOption("uk");
  await page.getByTestId("writing-override-length").selectOption("concise");
  await page.getByTestId("writing-override-tone").selectOption("formal");
  await expect(page.getByTestId("writing-style-source-badge")).toHaveText("Document override");

  await page
    .getByPlaceholder(/Paste the job posting here/)
    .fill("Backend Engineer building TypeScript services.");
  await page.getByRole("button", { name: "Generate Suggestions" }).click();
  await approveReview(page);

  await expect.poll(() => sentRequests.length).toBe(1);
  expect(sentRequests[0].writingPreferences).toEqual({
    spelling: "uk",
    bulletLength: "concise",
    tone: "formal",
  });

  // Open R1 Master in Editor -> still uses Default (not R2's override)
  await page.goto("/editor");
  await expect(page.getByTestId("doc-badge-master")).toBeVisible();
  const expandBtn = page.getByTestId("expand-ai-sidebar-btn");
  if (await expandBtn.isVisible().catch(() => false)) {
    await expandBtn.click();
  }
  await page.getByTestId("ai-tab-tailor").click();
  await expect(page.getByTestId("writing-style-source-badge")).toHaveText("Default");
  await expect(page.getByTestId("writing-style-override")).toContainText(
    "US English · Balanced · Direct"
  );
});

test("RF-32 resetting preferences preserves saved cover letters and keeps no-key template verbatim", async ({
  page,
}) => {
  const savedSummary =
    "I optimized PostgreSQL query behavior and cut p95 latency by 42% (180 ms).";
  const savedLetterText =
    "Original saved cover letter wording about optimizing PostgreSQL services.";

  await page.addInitScript(() => {
    localStorage.setItem(
      "resumeforge_ai_settings",
      JSON.stringify({ provider: "ollama", model: "llama3" })
    );
  });

  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (pathname === "/api/auth/me") {
      return route.fulfill({
        json: {
          success: true,
          guest: false,
          data: { id: "review-user", username: "Candidate", email: "review@example.test" },
        },
      });
    }
    if (pathname === "/api/resumes") {
      return route.fulfill({
        json: {
          success: true,
          data: [{ id: "r1-master", title: "Master Resume", isMaster: true, typstSource: source }],
        },
      });
    }
    if (pathname === "/api/evidence") {
      return route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: "ev-1",
              type: "project",
              title: "Query Indexer",
              organization: "Dockside",
              dates: "2026",
              verifiedSummary: savedSummary,
              tags: ["PostgreSQL"],
              status: "verified",
              bullets: [],
            },
          ],
        },
      });
    }
    if (pathname === "/api/jobs/saved-job-1") {
      return route.fulfill({
        json: {
          success: true,
          data: {
            id: "saved-job-1",
            company: "Dockside",
            roleTitle: "Backend Engineer",
            rawDescription: "Build PostgreSQL services.",
            extractedRequirements: JSON.stringify({
              requiredSkills: ["PostgreSQL"],
              preferredSkills: [],
              domainTerms: [],
            }),
          },
        },
      });
    }
    if (pathname === "/api/cover-letters") {
      return route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: "cl-1",
              jobId: "saved-job-1",
              title: "Cover Letter — Dockside Backend Engineer",
              salutation: "Dear Dockside hiring team,",
              openingParagraph: "I am applying for the Backend Engineer role at Dockside.",
              bodyParagraphs: [savedLetterText],
              closingParagraph: "Thank you for considering my application.",
              fullMarkdown: `# Cover Letter — Dockside Backend Engineer\n\nDear Dockside hiring team,\n\nI am applying for the Backend Engineer role at Dockside.\n\n${savedLetterText}\n\nThank you for considering my application.\n\nSincerely,\nCandidate`,
              evidenceCitations: ["ev-1"],
            },
          ],
        },
      });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });

  // Set non-default preferences in Settings, then reset them
  await page.goto("/settings");
  await page.getByTestId("writing-pref-spelling").selectOption("uk");
  await page.getByTestId("save-writing-prefs-btn").click();
  await page.getByTestId("reset-writing-prefs-btn").click();

  // Reopen saved cover letter in Tailor -> saved wording remains intact
  await page.goto("/tailor?jobId=saved-job-1&tab=cover-letter");
  const panel = page.getByTestId("cover-letter-panel");
  await expect(panel).toContainText(savedLetterText);

  // Draft without AI -> verified summary is preserved verbatim
  await page.getByTestId("draft-without-ai-btn").click();
  await page.getByTestId("confirm-regenerate-cover-letter-btn").click();
  await expect(panel).toContainText(savedSummary);
});
