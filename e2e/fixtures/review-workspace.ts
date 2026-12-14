import type { Page } from "@playwright/test";

export const source = "= Candidate\n#text(\"candidate@example.test\") 212-555-0199\n== Experience\n- Built HarborLedger with TypeScript.";

export async function mockReviewWorkspace(page: Page) {
  const master = { id: "master", title: "Master Resume", isMaster: true, typstSource: source };
  const category = { score: 10, maxScore: 10, percentage: 100, findings: [] };
  await page.addInitScript(() => {
    localStorage.setItem("resumeforge_ai_settings", JSON.stringify({ provider: "ollama", model: "llama3" }));
  });
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: false, data: { id: "review-user", username: "Candidate", email: "review@example.test" } } });
    let data: unknown = [];
    if (path === "/api/resumes") data = [master];
    if (path === "/api/resumes/save-master") data = master;
    if (path === "/api/jobs") data = { id: "synthetic-job" };
    if (path === "/api/jobs/extract") {
      data = { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [], roleTitle: "Software Engineer" };
    }
    if (path === "/api/ats/evaluate") {
      data = {
        overallScore: 100, selectedProfile: route.request().postDataJSON().roleProfile,
        baseHealth: category, requiredMatch: category, preferredMatch: category, roleEvidence: category,
        skillEvaluations: [], gaps: [],
      };
    }
    return route.fulfill({ json: { success: true, data } });
  });
}
