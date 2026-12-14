import { expect, test } from "@playwright/test";
import { approveReview, mockPatchReview } from "./fixtures/patch-review";

const MASTER_SOURCE = [
  "= Candidate",
  "== Experience",
  "- Built HarborLedger services with TypeScript.",
  "- Maintained PostgreSQL migrations for billing.",
].join("\n");

const BATCH_ID = "22222222-2222-4222-8222-222222222222";
const REV_1 = "1".repeat(64);
const REV_2 = "2".repeat(64);

const PATCH_1 = {
  id: "patch-1111-1111-4111-8111-111111111111",
  operation: "MODIFY_BULLET",
  targetSection: "Experience",
  before: "- Built HarborLedger services with TypeScript.",
  after: "- Built HarborLedger TypeScript APIs for billing workflows.",
  rationale: "Highlight TypeScript services.",
  confidence: 0.9,
  evidenceIds: ["ev-1"],
};

const PATCH_2 = {
  id: "patch-2222-2222-4222-8222-222222222222",
  operation: "MODIFY_BULLET",
  targetSection: "Experience",
  before: "- Maintained PostgreSQL migrations for billing.",
  after: "- Automated PostgreSQL schema migrations for billing pipelines.",
  rationale: "Highlight PostgreSQL automation.",
  confidence: 0.9,
  evidenceIds: ["ev-1"],
};

const ALT_1 = {
  id: "patch-3333-3333-4333-8333-333333333333",
  alternateOf: PATCH_1.id,
  operation: "MODIFY_BULLET",
  targetSection: "Experience",
  before: PATCH_1.before,
  after: "- Engineered HarborLedger TypeScript services with automated checks.",
  rationale: "Emphasize reliability and TypeScript engineering.",
  confidence: 0.88,
  evidenceIds: ["ev-1"],
};

test("RF-34 compares one optional alternate per bullet, rejects both cleanly, and applies only the selected option while preserving prior decisions", async ({
  page,
}) => {
  let alternateCalls = 0;
  let appliedIds: string[] = [];

  await page.addInitScript(() => {
    localStorage.setItem(
      "resumeforge_ai_settings",
      JSON.stringify({
        provider: "ollama",
        model: "llama3",
        verifiedProviders: { ollama: true },
      })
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
          data: [
            {
              id: "r1-master",
              title: "Master Resume",
              isMaster: true,
              isProtected: true,
              typstSource: MASTER_SOURCE,
              factSnapshot: {
                version: 1,
                snapshotAt: "2026-12-13T00:00:00.000Z",
                employers: [],
                titles: [],
                dateRanges: [],
                metrics: [],
                skills: ["TypeScript", "PostgreSQL"],
                evidenceIds: ["ev-1"],
              },
            },
          ],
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
              title: "HarborLedger",
              organization: "Dockside",
              dates: "2026",
              verifiedSummary:
                "Engineered HarborLedger TypeScript services and PostgreSQL migrations.",
              tags: ["TypeScript", "PostgreSQL"],
              status: "verified",
              bullets: [],
            },
          ],
        },
      });
    }
    if (pathname === "/api/jobs/extract") {
      return route.fulfill({
        json: {
          success: true,
          data: {
            requiredSkills: ["TypeScript", "PostgreSQL"],
            preferredSkills: [],
            domainTerms: [],
            roleTitle: "Backend Engineer",
          },
        },
      });
    }
    if (pathname === "/api/jobs") {
      return route.fulfill({ json: { success: true, data: { id: "job-rf34" } } });
    }
    if (pathname === "/api/ats/evaluate") {
      return route.fulfill({
        json: {
          success: true,
          data: {
            overallScore: 92,
            selectedProfile: "Backend",
            baseHealth: { score: 10, maxScore: 10, percentage: 100, findings: [] },
            requiredMatch: { score: 10, maxScore: 10, percentage: 100, findings: [] },
            preferredMatch: { score: 10, maxScore: 10, percentage: 100, findings: [] },
            roleEvidence: { score: 10, maxScore: 10, percentage: 100, findings: [] },
            skillEvaluations: [],
            gaps: [],
          },
        },
      });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });

  await mockPatchReview(page);

  await page.route("**/api/ai/generate-patches", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.review?.mode === "preview") return route.fallback();
    return route.fulfill({
      json: {
        success: true,
        data: {
          verified: [PATCH_1, PATCH_2],
          rejected: [],
          gaps: [],
          masterResumeId: "r1-master",
          batch: {
            batchId: BATCH_ID,
            revisionToken: REV_1,
            baseTypstSource: MASTER_SOURCE,
            jobId: "job-rf34",
          },
        },
      },
    });
  });

  await page.route("**/api/ai/generate-alternate-patch", async (route) => {
    alternateCalls++;
    await new Promise((resolve) => setTimeout(resolve, 120));
    return route.fulfill({
      json: {
        success: true,
        data: {
          alternate: ALT_1,
          batch: {
            batchId: BATCH_ID,
            revisionToken: REV_2,
            baseTypstSource: MASTER_SOURCE,
            jobId: "job-rf34",
          },
        },
      },
    });
  });

  await page.route("**/api/ai/apply-patches", async (route) => {
    const body = route.request().postDataJSON();
    appliedIds = body.acceptedPatchIds;
    return route.fulfill({
      json: {
        success: true,
        data: {
          variantId: "var-rf34",
          variantTitle: body.variantTitle,
          typstContent: MASTER_SOURCE.replace(PATCH_1.before, ALT_1.after).replace(
            PATCH_2.before,
            PATCH_2.after
          ),
        },
      },
    });
  });

  await page.goto("/tailor");
  await page
    .getByTestId("jd-textarea")
    .fill("Backend Engineer building TypeScript and PostgreSQL systems.");
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId("req-skill-TypeScript")).toBeVisible();

  await page.getByTestId("generate-patches-btn").click();
  await approveReview(page);

  await expect(page.getByTestId(`patch-card-${PATCH_1.id}`)).toBeVisible();
  await expect(page.getByTestId(`patch-card-${PATCH_2.id}`)).toBeVisible();
  expect(alternateCalls).toBe(0);

  // Accept bullet 2 first so we can verify its decision stays intact
  await page.getByTestId(`accept-patch-${PATCH_2.id}`).click();
  await expect(page.getByTestId(`patch-card-${PATCH_2.id}`)).toContainText("Accepted");

  // Double-click Compare alternate on bullet 1 -> only 1 alternate request sent
  await page.getByTestId(`request-alternate-${PATCH_1.id}`).dblclick();
  await expect(page.getByTestId(`alternate-compare-${PATCH_1.id}`)).toBeVisible();
  expect(alternateCalls).toBe(1);

  // Bullet 2 remains Accepted
  await expect(page.getByTestId(`patch-card-${PATCH_2.id}`)).toContainText("Accepted");

  // Comparison displays Option A vs Option B wording and character counts
  const compare = page.getByTestId(`alternate-compare-${PATCH_1.id}`);
  await expect(compare).toContainText(`Option A · Original (${PATCH_1.after.length} chars)`);
  await expect(compare).toContainText(`Option B · Alternate (${ALT_1.after.length} chars)`);

  // Reject both -> original bullet 1 stays untouched (rejected) and bullet 2 remains accepted
  await page.getByTestId(`reject-both-${PATCH_1.id}`).click();
  await expect(page.getByTestId(`patch-card-${PATCH_1.id}`)).toContainText("Rejected");
  await expect(page.getByTestId(`patch-card-${PATCH_2.id}`)).toContainText("Accepted");

  // Select Option B (alternate) and apply -> only ALT_1 and PATCH_2 are applied (never PATCH_1)
  await page.getByTestId(`accept-patch-${ALT_1.id}`).click();
  await expect(page.getByTestId(`accept-patch-${ALT_1.id}`)).toHaveText("Selected");
  await expect(page.getByTestId(`select-original-${PATCH_1.id}`)).toHaveText("Use Option A");

  await page.getByRole("button", { name: /Apply 2 accepted/i }).click();
  await expect.poll(() => appliedIds.length).toBe(2);
  expect(new Set(appliedIds)).toEqual(new Set([ALT_1.id, PATCH_2.id]));
  expect(appliedIds).not.toContain(PATCH_1.id);
});
