import { expect, test } from "@playwright/test";
import { fingerprintPostingText } from "@/lib/jobs/posting-changes";

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

test("RF-19-3 declining preserves the saved posting; accepting later updates only the working copy", async ({
  page,
}) => {
  let sharedJobMutated = false;
  const checkedAt = "2026-12-13T12:00:00.000Z";
  const baselineDescription =
    "Location: Remote\n\nBuild APIs with Python and PostgreSQL. Apply by January 15, 2027.";
  const updatedDescription =
    "Location: Toronto, ON\n\nThis is an on-site role. Build APIs with Python and Go. Applications close on February 2, 2027.";

  const jobRecord = {
    id: "job-rf19-1",
    company: "Northwind",
    roleTitle: "Backend Engineer",
    status: "APPLIED",
    source: "manual",
    rawDescription: baselineDescription,
    notes: "Location: Remote\nPosted: 2026-12-10\nApply Link: https://boards.greenhouse.io/northwind/jobs/101",
    extractedRequirements: {
      requiredSkills: ["Python", "PostgreSQL"],
      preferredSkills: [],
      domainTerms: [],
    },
    requirementsStatus: "ready",
    createdAt: "2026-12-10T00:00:00.000Z",
    applicationUpdatedAt: "2026-12-13T00:00:00.000Z",
    appliedVariantId: "variant-rf19-1",
    variants: [
      {
        id: "variant-rf19-1",
        variantTitle: "Original backend submission",
      },
    ],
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
          data: { id: "user-rf19", username: "Candidate", email: "rf19@example.test" },
        },
      });
    }
    if (pathname === "/api/evidence") {
      return route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: "ev-python",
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
    if (pathname === `/api/jobs/${jobRecord.id}/posting-changes`) {
      if (req.method() !== "POST") {
        return route.fulfill({ status: 405, json: { success: false, error: "Method not allowed" } });
      }
      return route.fulfill({
        json: {
          success: true,
          data: {
            hasMeaningfulChange: true,
            changes: [
              {
                field: "requiredSkills",
                label: "Required skills",
                before: "Python, PostgreSQL",
                after: "Python, Go",
                added: ["Go"],
                removed: ["PostgreSQL"],
              },
              {
                field: "location",
                label: "Location / remote eligibility",
                before: "Remote",
                after: "Toronto, ON · On-site",
              },
              {
                field: "deadline",
                label: "Application deadline",
                before: "January 15, 2027",
                after: "February 2, 2027",
              },
            ],
            availabilityState: "available",
            lastSuccessfulCheckAt: checkedAt,
            checkedAt,
            baseline: {
              rawDescription: baselineDescription,
              notes: jobRecord.notes,
              contentFingerprint: fingerprintPostingText(baselineDescription),
            },
            candidate: {
              rawDescription: updatedDescription,
              notes:
                "Apply Link: https://boards.greenhouse.io/northwind/jobs/101\nLocation: Toronto, ON",
              extractedRequirements: {
                requiredSkills: ["Python", "Go"],
                preferredSkills: [],
                domainTerms: [],
              },
              salaryLabel: null,
              contentFingerprint: fingerprintPostingText(updatedDescription),
            },
            fetchError: null,
          },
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
  const requirementsCard = page.getByTestId("skills-and-requirements-card");
  await expect(requirementsCard).toContainText("PostgreSQL");
  await expect(requirementsCard).not.toContainText("Go");

  await page.getByTestId("check-posting-changes-btn").click();
  const banner = page.getByTestId("posting-changes-banner");
  await expect(banner).toBeVisible();
  await expect(page.getByTestId("posting-change-requiredSkills")).toContainText("Python, PostgreSQL");
  await expect(page.getByTestId("posting-change-requiredSkills")).toContainText("Python, Go");
  await expect(page.getByTestId("posting-change-location")).toContainText("Remote");
  await expect(page.getByTestId("posting-change-location")).toContainText("Toronto, ON · On-site");
  await expect(page.getByTestId("posting-change-deadline")).toContainText("January 15, 2027");
  await expect(page.getByTestId("posting-change-deadline")).toContainText("February 2, 2027");

  await page.getByTestId("keep-saved-posting-btn").click();
  await expect(requirementsCard).toContainText("PostgreSQL");
  await expect(requirementsCard).not.toContainText("Go");
  expect(sharedJobMutated).toBe(false);

  await page.reload();
  await expect(requirementsCard).toContainText("PostgreSQL");
  await expect(requirementsCard).not.toContainText("Go");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Keeping the saved posting");

  await page.getByTestId("review-posting-changes-btn").click();
  await page.getByTestId("update-working-copy-btn").click();
  await expect(requirementsCard).toContainText("Go");
  await expect(requirementsCard).not.toContainText("PostgreSQL");
  await expect(page.getByText("This is an on-site role.")).toBeVisible();
  await expect(page.getByTestId("intelligence-missing-skill-Go")).toBeVisible();
  await expect(page.getByTestId("sent-variant-select")).toHaveValue("variant-rf19-1");
  expect(sharedJobMutated).toBe(false);

  await page.reload();
  await expect(requirementsCard).toContainText("Go");
  await expect(requirementsCard).not.toContainText("PostgreSQL");
  await expect(page.getByText("This is an on-site role.")).toBeVisible();
  await expect(page.getByTestId("sent-variant-select")).toHaveValue("variant-rf19-1");
  expect(sharedJobMutated).toBe(false);
});
