import { expect, test, type Page } from "@playwright/test";

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString();
}

function jobFixture(input: {
  id: string;
  company: string;
  roleTitle: string;
  applyUrl: string;
  postedDaysAgo: number;
  requiredSkills: string[];
  preferredSkills?: string[];
}) {
  const posted = isoDaysAgo(input.postedDaysAgo);
  return {
    id: input.id,
    company: input.company,
    roleTitle: input.roleTitle,
    applyUrl: input.applyUrl,
    notes: `Apply Link: ${input.applyUrl} | Posted: ${posted}`,
    postedDate: posted,
    createdAt: posted,
    status: "SAVED",
    source: "manual",
    extractedRequirements: {
      requiredSkills: input.requiredSkills,
      preferredSkills: input.preferredSkills ?? [],
      domainTerms: [],
    },
    requirementsStatus: "ready",
    variants: [],
    coverLetters: [],
  };
}

function roadmapJobs() {
  const backendRecentUrl = "https://boards.greenhouse.io/northwind/jobs/101";
  return [
    jobFixture({
      id: "backend-recent",
      company: "Northwind",
      roleTitle: "Backend Engineer",
      applyUrl: backendRecentUrl,
      postedDaysAgo: 1,
      requiredSkills: ["Docker", "TypeScript"],
    }),
    jobFixture({
      id: "backend-old",
      company: "Northwind",
      roleTitle: "Backend Engineer",
      applyUrl: "https://boards.greenhouse.io/northwind/jobs/102",
      postedDaysAgo: 45,
      requiredSkills: ["Docker"],
    }),
    jobFixture({
      id: "frontend-recent",
      company: "Northwind",
      roleTitle: "Frontend Engineer",
      applyUrl: "https://boards.greenhouse.io/northwind/jobs/103",
      postedDaysAgo: 2,
      requiredSkills: ["React"],
      preferredSkills: ["Docker"],
    }),
    jobFixture({
      id: "backend-duplicate",
      company: "Northwind",
      roleTitle: "Backend Engineer",
      applyUrl: `${backendRecentUrl}?utm_source=linkedin&gh_src=copy`,
      postedDaysAgo: 1,
      requiredSkills: ["Docker", "TypeScript"],
    }),
    jobFixture({
      id: "J0",
      company: "Valid but Unparsed Co",
      roleTitle: "Backend Engineer",
      applyUrl: "https://boards.greenhouse.io/northwind/jobs/100",
      postedDaysAgo: 1,
      requiredSkills: [],
      preferredSkills: [],
    }),
  ];
}

const plannedDockerEvidence = {
  id: "evidence-docker-plan",
  type: "project",
  title: "[PLANNED] Docker capstone",
  organization: "Independent",
  dates: "2026",
  verifiedSummary: "Plan to containerize a service.",
  tags: ["Docker"],
  status: "draft",
  bullets: [
    {
      id: "planned-bullet",
      text: "[PLANNED] Containerize the service with Docker.",
      technologies: ["Docker"],
      verified: false,
    },
  ],
};

async function mockRoadmapApi(page: Page, jobs: unknown[]) {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;

    if (pathname === "/api/demo-config") {
      return route.fulfill({ json: { demoMode: false, signupEnabled: true } });
    }
    if (pathname === "/api/auth/me") {
      return route.fulfill({
        json: {
          success: true,
          guest: false,
          data: { id: "user-rf37", username: "Candidate", email: "rf37@example.test" },
        },
      });
    }
    if (pathname === "/api/jobs") {
      return route.fulfill({ json: { success: true, data: jobs } });
    }
    if (pathname === "/api/evidence") {
      return route.fulfill({ json: { success: true, data: [plannedDockerEvidence] } });
    }
    if (pathname === "/api/evidence/usage") {
      return route.fulfill({ json: { userId: "user-rf37", data: [] } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
}

test("RF-37-3 · filters the roadmap, expands exact contributing jobs, and links gaps to practice", async ({ page }) => {
  await mockRoadmapApi(page, roadmapJobs());
  await page.goto("/library");

  const panel = page.getByTestId("skill-gap-roadmap-panel");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("skill-gap-summary")).toHaveText(
    "3 eligible distinct roles · 1 excluded · 1 duplicates folded"
  );
  await expect(page.getByTestId("skill-gap-exclusion-J0")).toContainText(
    "No extractable required or preferred skills"
  );
  await expect(page.getByTestId("skill-gap-date-range")).toContainText(/\d{4}-\d{2}-\d{2}/);

  const dockerRow = page.getByTestId("skill-gap-row-Docker");
  await expect(dockerRow).toBeVisible();
  await expect(page.getByTestId("skill-gap-coverage-Docker")).toHaveText("Planned — unverified");
  await expect(dockerRow).toContainText("[PLANNED] Docker capstone");
  await expect(page.getByTestId("skill-gap-practice-link-Docker")).toHaveAttribute(
    "href",
    "/practice?skill=Docker"
  );

  await page.getByTestId("skill-gap-required-count-Docker").click();
  const requiredJobs = page.getByTestId("skill-gap-contributing-jobs-Docker-required");
  await expect(requiredJobs).toBeVisible();
  await expect(requiredJobs.getByRole("listitem")).toHaveCount(2);
  await expect(requiredJobs).toContainText("Northwind — Backend Engineer");
  await expect(requiredJobs).not.toContainText("backend-duplicate");
  await expect(requiredJobs).not.toContainText("J0");

  await page.getByTestId("skill-gap-preferred-count-Docker").click();
  const preferredJobs = page.getByTestId("skill-gap-contributing-jobs-Docker-preferred");
  await expect(preferredJobs).toBeVisible();
  await expect(preferredJobs.getByRole("listitem")).toHaveCount(1);
  await expect(preferredJobs).toContainText("Northwind — Frontend Engineer");

  await page.getByTestId("skill-gap-role-filter").fill("frontend");
  await expect(page.getByTestId("skill-gap-summary")).toHaveText(
    "1 eligible distinct roles · 0 excluded · 1 duplicates folded"
  );
  await expect(page.getByTestId("skill-gap-preferred-count-Docker")).toContainText("1/1");

  await page.getByTestId("skill-gap-role-filter").fill("");
  await page.getByTestId("skill-gap-role-family-filter").selectOption("backend");
  await page.getByTestId("skill-gap-time-filter").selectOption("7d");
  await expect(page.getByTestId("skill-gap-summary")).toHaveText(
    "1 eligible distinct roles · 1 excluded · 1 duplicates folded"
  );
  await expect(page.getByTestId("skill-gap-required-count-Docker")).toContainText("1/1");
});

test("RF-37-3 · empty state explains how to begin when no usable roles exist", async ({ page }) => {
  await mockRoadmapApi(page, []);
  await page.goto("/library");

  const empty = page.getByTestId("skill-gap-empty-state");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("No usable roles yet");
  await expect(empty).toContainText("save or extract a job with a full description");
  await expect(empty).toContainText("add verified evidence");
  await expect(empty.getByRole("link", { name: /save or extract a job/i })).toHaveAttribute("href", "/tracker");
});
