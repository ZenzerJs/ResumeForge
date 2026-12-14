import { expect, test, type Page } from "@playwright/test";

function rate(numerator: number, denominator: number) {
  return { numerator, denominator, value: denominator === 0 ? 0 : numerator / denominator };
}

function cohortRow(index: number, outcome: string, submittedAt: string, firstResponseAt: string | null) {
  return {
    applicationId: `application-${index}`,
    jobId: `job-${index}`,
    company: `Cohort Co ${index}`,
    roleTitle: `Engineer ${index}`,
    status: outcome === "interview" ? "INTERVIEWING" : outcome === "rejected" ? "REJECTED" : "APPLIED",
    variantId: index <= 5 ? "variant-core" : null,
    variantTitle: index <= 5 ? "Core platform variant" : "No variant sent",
    submittedAt,
    outcome,
    hadInterview: outcome === "interview",
    firstResponseAt,
    latestResponseAt: firstResponseAt,
    latestResponseEventType: outcome === "rejected" ? "rejection" : outcome === "response" ? "response" : outcome === "interview" ? "interview" : null,
    correctionCount: 0,
    duplicateEventsIgnored: 0,
  };
}

function outcomeCohort(filtered: boolean) {
  const rows = filtered
    ? [
        cohortRow(1, "interview", "2025-01-01T10:00:00.000Z", "2025-01-05T10:00:00.000Z"),
        cohortRow(2, "interview", "2025-01-02T10:00:00.000Z", "2025-01-06T10:00:00.000Z"),
        cohortRow(3, "interview", "2025-01-03T10:00:00.000Z", "2025-01-07T10:00:00.000Z"),
      ]
    : [
        cohortRow(1, "interview", "2025-01-01T10:00:00.000Z", "2025-01-05T10:00:00.000Z"),
        cohortRow(2, "interview", "2025-01-02T10:00:00.000Z", "2025-01-06T10:00:00.000Z"),
        cohortRow(3, "interview", "2025-01-03T10:00:00.000Z", "2025-01-07T10:00:00.000Z"),
        cohortRow(4, "response", "2025-01-04T10:00:00.000Z", "2025-01-08T10:00:00.000Z"),
        cohortRow(5, "rejected", "2025-01-05T10:00:00.000Z", "2025-01-09T10:00:00.000Z"),
        cohortRow(6, "pending", "2025-01-06T10:00:00.000Z", null),
        cohortRow(7, "pending", "2025-01-07T10:00:00.000Z", null),
        cohortRow(8, "pending", "2025-01-08T10:00:00.000Z", null),
        cohortRow(9, "pending", "2025-01-09T10:00:00.000Z", null),
        cohortRow(10, "pending", "2025-01-10T10:00:00.000Z", null),
      ];
  const submitted = rows.length;
  const interviews = rows.filter((row) => row.hadInterview).length;
  const responses = rows.filter((row) => row.firstResponseAt !== null).length;
  const pending = rows.filter((row) => row.outcome === "pending").length;
  const sufficient = submitted >= 10;

  return {
    definition: {
      cohort: "Submitted applications grouped by the effective applied event occurredAt, falling back to submittedAt or application.appliedAt.",
      response: "Only effective interview, offer, rejection, or explicit employer response events count. Exports and saved drafts never count.",
      minimumSampleSize: 10,
    },
    window: filtered
      ? { from: "2025-01-01T00:00:00.000Z", to: "2025-01-03T23:59:59.999Z" }
      : { from: null, to: null },
    counts: {
      submitted,
      interviews,
      responses,
      pending,
      unknown: 0,
      offers: 0,
      rejections: rows.filter((row) => row.outcome === "rejected").length,
      employerResponses: rows.filter((row) => row.outcome === "response").length,
    },
    rates: {
      interview: rate(interviews, submitted),
      response: rate(responses, submitted),
    },
    sample: {
      size: submitted,
      minimum: 10,
      sufficient,
      trendsSuppressed: !sufficient,
    },
    excluded: {
      notSubmitted: 0,
      missingSubmissionDate: 0,
      synthetic: 0,
      archived: 0,
      outsideWindow: 0,
    },
    applications: [...rows].reverse(),
    insightNotes: sufficient
      ? ["This cohort meets the minimum sample size for descriptive comparisons. Comparisons summarize tracked outcomes only and are not recommendations."]
      : [],
  };
}

function outcomePayload(filtered: boolean) {
  return {
    success: true,
    guest: false,
    data: {
      funnel: { SAVED: 0, APPLIED: 6, INTERVIEWING: 3, OFFER: 0, REJECTED: 1 },
      interviewRate: 0.3,
      medianResponseDays: 4,
      variants: [
        {
          variantId: "variant-core",
          variantTitle: "Core platform variant",
          company: null,
          roleTitle: null,
          applications: 5,
          interviews: 3,
          offers: 0,
          interviewRate: 0.6,
        },
      ],
      recentEvents: [],
      cohort: outcomeCohort(filtered),
    },
  };
}

async function mockApi(page: Page) {
  const outcomeRequests: string[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/demo-config") {
      return route.fulfill({ json: { demoMode: false } });
    }
    if (url.pathname === "/api/auth/me") {
      return route.fulfill({
        json: {
          success: true,
          guest: false,
          data: { id: "account-rf39", email: "rf39@example.com", username: "rf39user" },
        },
      });
    }
    if (url.pathname === "/api/stats/outcomes") {
      outcomeRequests.push(`${url.pathname}${url.search}`);
      return route.fulfill({ json: outcomePayload(url.searchParams.has("from") || url.searchParams.has("to")) });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
  return outcomeRequests;
}

test("RF-39 shows exact cohort denominators, filters the active window, and suppresses small-cohort comparisons", async ({ page }) => {
  const outcomeRequests = await mockApi(page);
  await page.goto("/tracker/outcomes");

  await expect(page.getByTestId("outcome-cohort")).toBeVisible();
  await expect(page.getByTestId("outcome-submitted-count")).toHaveText("10");
  await expect(page.getByTestId("outcome-interview-count")).toHaveText("3/10 · 30%");
  await expect(page.getByTestId("outcome-response-count")).toHaveText("5/10 · 50%");
  await expect(page.getByTestId("outcome-pending-count")).toHaveText("5");
  await expect(page.getByTestId("outcome-unknown-count")).toHaveText("0");
  await expect(page.getByTestId("outcome-rate-summary")).toContainText("Interviews 3/10 · 30%");
  await expect(page.getByTestId("outcome-trend-note")).toContainText("minimum for descriptive comparisons");
  await expect(page.getByTestId("outcome-variants")).toBeVisible();
  await expect(page.getByTestId("outcome-active-window")).toContainText("All submission dates");
  await expect(page.getByTestId("outcome-cohort-row")).toHaveCount(10);

  await page.getByTestId("outcome-date-from").fill("2025-01-01");
  await page.getByTestId("outcome-date-to").fill("2025-01-03");
  await page.getByTestId("outcome-apply-window").click();

  await expect(page.getByTestId("outcome-submitted-count")).toHaveText("3");
  await expect(page.getByTestId("outcome-interview-count")).toHaveText("3/3 · 100%");
  await expect(page.getByTestId("outcome-response-count")).toHaveText("3/3 · 100%");
  await expect(page.getByTestId("outcome-small-cohort-notice")).toContainText("suppressed for this filtered cohort: it has 3 submitted applications");
  await expect(page.getByTestId("outcome-variants")).toHaveCount(0);
  await expect(page.getByTestId("outcome-cohort-row")).toHaveCount(3);
  await expect(page.getByTestId("outcome-active-window")).toContainText("Active window:");
  await expect(page.getByTestId("outcome-definition")).toContainText("Exports and saved drafts never count");
  expect(outcomeRequests.some((request) => request.includes("from=2025-01-01") && request.includes("to=2025-01-03"))).toBe(true);
});
