import { expect, test, type Page } from "@playwright/test";

const account = {
  id: "account-user-rf10",
  email: "rf10@example.com",
  username: "rf10user",
};

type MigrationPayload = {
  evidenceItems?: Array<{ clientId?: string; bullets?: Array<{ clientId?: string } | string> }>;
  resumeItems?: Array<{ clientId?: string }>;
  jobItems?: Array<{
    clientId?: string;
    coverLetters?: Array<{ clientId?: string; evidenceCitations?: string[] }>;
    events?: Array<{ clientId?: string }>;
    status?: string;
    notes?: string;
    requisitionKey?: string;
  }>;
  [key: string]: unknown;
};

function migrationIdMap(body: MigrationPayload) {
  const evidence: Record<string, string> = {};
  const bullets: Record<string, string> = {};
  for (const item of body.evidenceItems ?? []) {
    if (!item.clientId) continue;
    evidence[item.clientId] = `db-evidence-${item.clientId}`;
    for (const bullet of item.bullets ?? []) {
      if (typeof bullet !== "string" && bullet.clientId) {
        bullets[bullet.clientId] = `db-bullet-${bullet.clientId}`;
      }
    }
  }
  const resumes: Record<string, string> = {};
  for (const resume of body.resumeItems ?? []) {
    if (resume.clientId) resumes[resume.clientId] = `db-resume-${resume.clientId}`;
  }
  const jobs: Record<string, string> = {};
  const applications: Record<string, string> = {};
  const coverLetters: Record<string, string> = {};
  const events: Record<string, string> = {};
  for (const job of body.jobItems ?? []) {
    if (!job.clientId) continue;
    jobs[job.clientId] = `db-job-${job.clientId}`;
    applications[job.clientId] = `db-application-${job.clientId}`;
    for (const letter of job.coverLetters ?? []) {
      if (letter.clientId) coverLetters[letter.clientId] = `db-letter-${letter.clientId}`;
    }
    for (const event of job.events ?? []) {
      if (event.clientId) events[event.clientId] = `db-event-${event.clientId}`;
    }
  }
  return { resumes, evidence, bullets, jobs, applications, coverLetters, events };
}

async function mockAuthenticatedApp(page: Page, migrationPayloads: MigrationPayload[]) {
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/demo-config") {
      return route.fulfill({ json: { demoMode: false, signupEnabled: true } });
    }
    if (path === "/api/auth/me") {
      return route.fulfill({ json: { success: true, guest: false, data: account } });
    }
    if (path === "/api/resumes") {
      return route.fulfill({
        json: {
          success: true,
          data: [{ id: "existing-master", title: "Existing master", typstSource: "= Existing", isMaster: true }],
        },
      });
    }
    if (path === "/api/auth/migrate-guest-drafts" && request.method() === "POST") {
      const body = request.postDataJSON() as MigrationPayload;
      migrationPayloads.push(body);
      return route.fulfill({
        json: {
          success: true,
          data: {
            resumeId: null,
            isMaster: false,
            evidenceCount: body.evidenceItems?.length ?? 0,
            jobCount: body.jobItems?.length ?? 0,
            requiresReviewCount: 0,
            idMap: migrationIdMap(body),
          },
        },
      });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
}

function seedFullGuestWorkspace() {
  const job = {
    id: "guest-job-rf10",
    ingestedJobId: "ingested-req-123",
    company: "Stripe",
    roleTitle: "Backend Engineer",
    rawDescription: "Build payment infrastructure with Go and Postgres.",
    source: "connector",
    extractedRequirements: { requiredSkills: ["Go"], preferredSkills: [], domainTerms: ["payments"] },
    status: "APPLIED",
    appliedAt: "2026-01-05T12:00:00.000Z",
    notes: "Hiring manager: Sam",
    createdAt: "2026-01-01T12:00:00.000Z",
    coverLetterDraft: {
      title: "Stripe Backend Engineer",
      salutation: "Dear Stripe team,",
      openingParagraph: "I build reliable payment systems.",
      bodyParagraphs: ["At Example Co, I scaled job processing."],
      closingParagraph: "I would welcome a conversation.",
      fullMarkdown: "# Stripe\n\nI build reliable payment systems.",
      evidenceCitations: ["guest-evidence-rf10"],
    },
  };
  localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([job]));
  localStorage.setItem("resumeforge_guest_evidence", JSON.stringify([
    {
      id: "guest-evidence-rf10",
      type: "experience",
      title: "Payments Platform",
      verifiedSummary: "Scaled payment infrastructure.",
      status: "verified",
      tags: ["Go"],
      bullets: [{ id: "guest-bullet-rf10", text: "Scaled payment infrastructure to 50k msg/s.", verified: true }],
    },
  ]));
  localStorage.setItem("rf:v2:guest:resumeforge_application_events", JSON.stringify([
    {
      id: "guest-event-rf10",
      actor: "guest",
      applicationId: "guest-application:guest-job-rf10",
      jobId: "guest-job-rf10",
      eventType: "applied",
      occurredAt: "2026-01-05T12:00:00.000Z",
      recordedAt: "2026-01-05T12:00:01.000Z",
    },
  ]));
}

test("RF-10 jobs-only guest sees full inventory and migrates jobs, notes, status events, evidence, and cover letters", async ({ page }) => {
  const migrationPayloads: MigrationPayload[] = [];
  await page.addInitScript(seedFullGuestWorkspace);
  await mockAuthenticatedApp(page, migrationPayloads);

  await page.goto("/tracker");
  const modal = page.getByTestId("guest-migration-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("guest-migration-inventory")).toBeVisible();
  await expect(page.getByTestId("inventory-jobs")).toContainText("1");
  await expect(page.getByTestId("inventory-notes")).toContainText("1");
  await expect(page.getByTestId("inventory-statuses")).toContainText("1");
  await expect(page.getByTestId("inventory-cover-letters")).toContainText("1");
  await expect(page.getByTestId("inventory-events")).toContainText("1");
  await expect(page.getByTestId("inventory-evidence")).toContainText("1");
  await expect(page.getByTestId("inventory-resumes")).toContainText("0");
  await expect(page.getByTestId("guest-migration-conflict-preview")).toContainText("No guest master resume");

  await page.getByTestId("confirm-migrate-draft-btn").click();
  await expect(modal).toBeHidden();

  expect(migrationPayloads.length).toBe(2);
  expect(migrationPayloads[0]?.evidenceOnly).toBe(true);
  expect(migrationPayloads[0]?.evidenceItems?.[0]?.clientId).toBe("guest-evidence-rf10");
  expect(String(migrationPayloads[0]?.idempotencyKey)).toContain(":evidence:0");
  expect(migrationPayloads[0]?.accountUserId).toBe(account.id);

  const jobPayload = migrationPayloads[1]?.jobItems?.[0];
  expect(jobPayload?.clientId).toBe("guest-job-rf10");
  expect(jobPayload?.status).toBe("APPLIED");
  expect(jobPayload?.notes).toContain("Hiring manager");
  expect(jobPayload?.requisitionKey).toBe("ingested:ingested-req-123");
  expect(jobPayload?.coverLetters?.[0]?.evidenceCitations).toEqual(["guest-evidence-rf10"]);
  expect(jobPayload?.events?.[0]?.clientId).toBe("guest-event-rf10");
  expect(String(migrationPayloads[1]?.idempotencyKey)).toContain(":job:0");

  const localAfter = await page.evaluate(() => ({
    jobs: localStorage.getItem("resumeforge_guest_jobs"),
    evidence: localStorage.getItem("resumeforge_guest_evidence"),
    events: localStorage.getItem("rf:v2:guest:resumeforge_application_events"),
  }));
  expect(localAfter.jobs).toBeNull();
  expect(localAfter.evidence).toBeNull();
  expect(localAfter.events).toBeNull();
});

test("RF-10 dismiss can reopen, master conflict defaults to safe draft import, and replacement requires confirmation", async ({ page }) => {
  const migrationPayloads: MigrationPayload[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("resumeforge_guest_source_v2", "= Jordan Lee\n== EXPERIENCE\n*Northstar* -- Platform Engineer\n- Built migration tooling.");
    localStorage.setItem("rf:v2:guest:resumeforge_has_guest_draft", "true");
  });
  await mockAuthenticatedApp(page, migrationPayloads);

  await page.goto("/tracker");
  const modal = page.getByTestId("guest-migration-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("master-conflict-preview")).toContainText("import as a separate draft");

  await page.getByTestId("dismiss-migration-btn").click();
  await expect(modal).toBeHidden();
  const reopen = page.getByTestId("reopen-guest-migration-btn");
  await expect(reopen).toBeVisible();
  await reopen.click();
  await expect(modal).toBeVisible();

  await page.getByTestId("strategy-replace-master").check();
  await expect(page.getByTestId("confirm-migrate-draft-btn")).toBeDisabled();
  await page.getByTestId("confirm-replace-master-checkbox").check();
  await expect(page.getByTestId("confirm-migrate-draft-btn")).toBeEnabled();

  await page.getByTestId("strategy-import-draft").check();
  await page.getByTestId("confirm-migrate-draft-btn").click();
  await expect(modal).toBeHidden();
  expect(migrationPayloads.length).toBe(1);
  expect(migrationPayloads[0]?.conflictStrategy).toBe("IMPORT_AS_DRAFT");
  expect(migrationPayloads[0]?.confirmReplaceMaster).toBeUndefined();
  expect(migrationPayloads[0]?.resumeItems?.[0]?.clientId).toBe("workspace-master");
});
