import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

const backend = {
  id: "J1", title: "Backend Engineer", fitStatus: "missing-evidence",
  requirements: { requiredSkills: ["Python", "PostgreSQL"], preferredSkills: ["Docker"] },
  description: "Python and PostgreSQL are required. Docker is preferred.",
};

const unknowns = [
  { id: "J0", title: "Product Specialist", fitStatus: "missing-requirements" },
  { id: "failed", title: "Support Engineer", fitStatus: "parse-failed" },
  { id: "pending", title: "Release Engineer", fitStatus: "pending" },
].map(job => ({
  ...job,
  description: "Join our growing product team and work with customers around the world.",
  requirements: { requiredSkills: [], preferredSkills: [] },
}));

function scored(id: string, requiredSkills: string[], preferredSkills: string[], score: number) {
  const matched = (skills: string[]) => skills.filter(skill => skill === "Python");
  const missing = (skills: string[]) => skills.filter(skill => skill !== "Python");
  return {
    id, title: `Engineer ${id}`, description: "Build reliable software.",
    fitStatus: "scored", requirements: { requiredSkills, preferredSkills },
    blendedScore: score,
    scoreBreakdown: { atsScore: score, recencyScore: score, locationScore: score, salaryScore: score, finalScore: score },
    compatibility: {
      overallScore: score, requiredScore: requiredSkills.length ? score : 80,
      preferredScore: preferredSkills.length ? score : 70,
      matchedSkills: matched(requiredSkills), missingSkills: missing(requiredSkills),
      matchedPreferred: matched(preferredSkills), missingPreferred: missing(preferredSkills),
      totalRequiredCount: requiredSkills.length, totalPreferredCount: preferredSkills.length,
      matchedEvidenceCount: score ? 1 : 0, compatibilityTier: "LOW",
    },
  };
}

async function discover(page: Page, signedIn = false) {
  let extractionRecovered = false;
  const jobs = [
    ...unknowns,
    ...(signedIn ? [
      scored("required", ["Python", "PostgreSQL"], [], 50),
      scored("preferred", [], ["Python", "Docker"], 50),
      scored("zero", ["PostgreSQL"], [], 0),
    ] : [backend]),
  ];
  const user = signedIn ? { id: "alice", username: "alice", email: "alice@example.invalid" } : null;
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || request.method() !== "GET") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (url.pathname === "/api/auth/me") return route.fulfill({ json: { success: true, data: user, guest: !user } });
    if (url.pathname !== "/api/connectors/jobs") return route.fulfill({ json: { success: true, data: [] } });
    const id = url.searchParams.get("id");
    if (id) return route.fulfill({ json: { success: true, data: jobs.find(job => job.id === id) } });
    const data = jobs.map(({ description, requirements, ...job }) => ({
      ...job, externalId: job.id, source: "GREENHOUSE", companyName: "Example Studio",
      ...(job.id === "failed" && extractionRecovered ? { fitStatus: "missing-requirements" } : {}),
      location: "Toronto", workplaceType: "REMOTE", isCanadianEligible: true,
      applyUrl: "https://example.invalid/jobs/" + job.id,
      postedAt: null, createdAt: "2026-09-21T15:00:00Z",
      salaryMin: null, salaryMax: null, salaryCurrency: null, trackedJob: null,
      ...(url.searchParams.get("view") === "text" ? { description } : {}),
      ...(!signedIn && url.searchParams.get("view") === "text" ? { requirements } : {}),
    }));
    return route.fulfill({ json: {
      success: true, data, hasEvidence: signedIn, meta: { total: data.length, totalPages: 1 },
    } });
  });
  await page.goto("/tracker/feed");
  await expect(page.getByTestId(/^job-card-/)).toHaveCount(jobs.length);
  return () => { extractionRecovered = true; };
}

test("RF-01-3 guest can review unknown jobs and compare verified tags without a fit score", async ({ page }) => {
  await discover(page);
  const j1 = page.getByTestId("job-card-J1");
  await expect(page.getByText(/Add verified skills to your Evidence Bank/i)).toBeVisible();
  await expect(j1).toContainText(/Unscored/i);
  await expect(j1).not.toContainText(/\d+%/);
  await expect(j1.getByRole("link", { name: /Add evidence/i })).toHaveAttribute("href", "/library");
  const j0 = page.getByTestId("job-card-J0");
  await expect(j0.getByRole("button", { name: /review posting/i })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("resumeforge_guest_evidence", JSON.stringify([
    { id: "E1", title: "API project", status: "verified", tags: ["Python", "Redis"], verifiedSummary: "Built a Python API with Redis." },
    { id: "E2", title: "Database prototype", status: "draft", tags: ["PostgreSQL", "Docker"] },
  ])));
  await page.reload();
  await expect(page.getByText(/Personal fit requires verified account skills/i)).toBeVisible();
  await expect(j1).toContainText(/1 of 2 tags mentioned/i);
  await expect(j1).not.toContainText(/\d+%/);
  await expect(j1.getByRole("button", { name: /blended score/i })).toHaveCount(0);
  await expect(j1.getByTestId("tech-pill-verified-Python")).toBeVisible();
  await expect(j1.getByTestId("tech-pill-missing-PostgreSQL")).toBeVisible();
  await expect(j0).toContainText(/Unscored/i);
  await expect(j0).not.toContainText(/\d+%/);
  await j0.getByRole("button", { name: /review posting/i }).click();
  await expect(page.getByTestId("discover-job-preview-body")).toContainText(unknowns[0].description);
});

test("RF-01-3 missing, failed and pending requirements stay unscored even with account evidence", async ({ page }) => {
  const recoverExtraction = await discover(page, true);
  for (const { id } of unknowns) {
    const card = page.getByTestId(`job-card-${id}`);
    await expect(card).toContainText(id === "pending" ? /Checking fit/i : /Unscored/i);
    await expect(card).not.toContainText(/\d+%/);
    await expect(card.getByRole("button", { name: /blended score/i })).toHaveCount(0);
  }
  const failed = page.getByTestId("job-card-failed");
  recoverExtraction();
  await failed.getByRole("button", { name: /Retry extraction/i }).click();
  await expect(failed.getByRole("button", { name: /Review posting/i })).toBeVisible();
  await expect(failed).not.toContainText(/\d+%/);
});

test("RF-01-3 a scored account sees real zero and unavailable components without fallback percentages", async ({ page }) => {
  await discover(page, true);
  for (const [id, required, preferred] of [
    ["required", "50%", "N/A"],
    ["preferred", "N/A", "50%"],
    ["zero", "0%", "N/A"],
  ]) {
    const card = page.getByTestId(`job-card-${id}`);
    await expect(card).toContainText(id === "zero" ? "Skill fit 0%" : "Skill fit 50%");
    await expect(card).toContainText(`Required ${required}`);
    await expect(card).toContainText(`Preferred ${preferred}`);
    await expect(card).not.toContainText(/Unscored|70%|75%|80%/i);
  }
});
