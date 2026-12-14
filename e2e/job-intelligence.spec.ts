import { expect, test } from "@playwright/test";

test("RF-07 shows remote residency excerpts, missing skill practice link, and viewer-scoped requirement corrections", async ({
  page,
}) => {
  let sharedJobMutated = false;

  const jobRecord = {
    id: "job-rf07-1",
    company: "Northwind",
    roleTitle: "Backend Engineer",
    status: "SAVED",
    source: "manual",
    rawDescription:
      "Remote — must reside in Canada. Strong PostgreSQL indexing experience required. Python APIs preferred.",
    notes: "Location: Remote\nPosted: 2026-12-10",
    extractedRequirements: {
      requiredSkills: ["Python", "PostgreSQL"],
      preferredSkills: [],
      domainTerms: [],
    },
    requirementsStatus: "ready",
    createdAt: "2026-12-10T00:00:00.000Z",
    applicationUpdatedAt: "2026-12-13T00:00:00.000Z",
    variants: [],
    coverLetters: [],
  };

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const pathname = new URL(req.url()).pathname;

    if (pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (pathname === "/api/auth/me") {
      return route.fulfill({
        json: {
          success: true,
          guest: false,
          data: { id: "user-rf07", username: "Candidate", email: "rf07@example.test" },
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
              type: "experience",
              title: "Python APIs",
              organization: "Northwind",
              dates: "2025",
              verifiedSummary: "Built Python backend services.",
              tags: ["Python"],
              status: "verified",
              bullets: [],
            },
          ],
        },
      });
    }
    if (pathname === "/api/jobs") {
      return route.fulfill({
        json: { success: true, data: [jobRecord] },
      });
    }
    if (pathname === `/api/jobs/${jobRecord.id}`) {
      if (req.method() !== "GET") {
        sharedJobMutated = true;
      }
      return route.fulfill({
        json: { success: true, data: jobRecord },
      });
    }
    if (pathname === "/api/practice/problems") {
      return route.fulfill({ json: { success: true, data: [] } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await page.goto("/tracker");
  const panel = page.getByTestId("job-intelligence-panel");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("job-intelligence-workplace")).toHaveText(
    "Remote · Residency restricted"
  );
  await expect(panel).toContainText("must reside in Canada");

  // Select missing skill PostgreSQL -> displays exact source excerpt + Practice link
  await expect(page.getByTestId("job-intelligence-panel")).toContainText("Not checked yet");
  const pgBtn = page.getByTestId("intelligence-missing-skill-PostgreSQL");
  await pgBtn.click();
  await expect(page.getByTestId("missing-skill-excerpt")).toContainText(
    "Strong PostgreSQL indexing experience required."
  );
  const practiceLink = page.getByTestId("missing-skill-practice-link");
  await expect(practiceLink).toHaveAttribute("href", /\/practice\?.*skill=PostgreSQL/);

  // Apply viewer-scoped correction -> persists locally without mutating shared posting
  await page.getByTestId("missing-skill-correct-btn").click();
  await expect(pgBtn).toContainText("not required");
  expect(sharedJobMutated).toBe(false);

  // Reload confirms viewer correction persists in workspaceStorage
  await page.reload();
  await expect(page.getByTestId("intelligence-missing-skill-PostgreSQL")).toContainText(
    "not required"
  );

  // Follow Practice link -> PracticeWorkspace renders focused skill banner
  await page.getByTestId("missing-skill-practice-link").click();
  await expect(page.getByTestId("practice-gap-skill-banner")).toContainText("How would you use PostgreSQL");
  await expect(page.getByTestId("practice-gap-skill-banner")).toContainText(
    "Focused practice for missing skill: PostgreSQL"
  );
});
