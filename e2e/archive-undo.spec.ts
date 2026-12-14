import { expect, test, type Page } from "@playwright/test";

const jobsKey = "resumeforge_guest_jobs";
const jobId = "rf15-archive-job";
const applicationUpdatedAt = "2026-01-05T12:00:00.000Z";

function guestJob(overrides: Record<string, unknown> = {}) {
  return {
    id: jobId,
    userId: null,
    roleTitle: "Platform Engineer",
    company: "Archive Co",
    location: "Toronto, ON",
    status: "APPLIED",
    source: "manual",
    createdAt: "2026-01-01T12:00:00.000Z",
    applicationUpdatedAt,
    appliedAt: "2026-01-02T12:00:00.000Z",
    appliedVariantId: "variant-rf15",
    rawDescription: "Build accessible product systems.",
    notes: "Location: Toronto, ON\nApplied: https://example.com/apply",
    variants: [{ id: "variant-rf15", variantTitle: "Platform cut", status: "REVIEWED", createdAt: "2026-01-03T12:00:00.000Z" }],
    coverLetters: [{ id: "letter-rf15", title: "Archive Co letter", status: "DRAFT", createdAt: "2026-01-04T12:00:00.000Z" }],
    coverLetterDraft: {
      subject: "Platform Engineer at Archive Co",
      body: "I build accessible product systems.",
      evidenceCitations: ["evidence-rf15", "bullet-rf15"],
    },
    ...overrides,
  };
}

async function mockGuestWorkspace(page: Page, jobs: unknown[]) {
  await page.addInitScript(({ key, rows }) => {
    if (window.localStorage.getItem("rf15_e2e_seeded") !== "1") {
      window.localStorage.setItem("rf15_e2e_seeded", "1");
      window.localStorage.setItem("resumeforge_demo_mode", "0");
      window.localStorage.setItem(key, JSON.stringify(rows));
    }
  }, { key: jobsKey, rows: jobs });

  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const payload = path === "/api/demo-config"
      ? { demoMode: false }
      : path === "/api/auth/me"
        ? { success: true, guest: true, data: null }
        : { success: true, guest: true, data: [], jobs: [] };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
}

async function seedGuestJobs(page: Page, jobs: unknown[]) {
  await mockGuestWorkspace(page, jobs);
  await page.goto("/tracker");
  await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
}

async function archiveFirstJob(page: Page) {
  await page.getByTestId(`more-actions-btn-${jobId}`).click();
  await page.getByTestId(`archive-job-btn-${jobId}`).click();
  await expect(page.getByTestId("archive-job-confirm-modal")).toBeVisible();
  await page.getByTestId("confirm-archive-job-btn").click();
}

async function storedFirstJob(page: Page) {
  return page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "[]")[0], jobsKey);
}

test.describe("RF-15 archive undo", () => {
  test("guest archive is confirmed, immediately undoable, and preserves local data", async ({ page }) => {
    const original = guestJob();
    await seedGuestJobs(page, [original]);
    await archiveFirstJob(page);

    await expect(page.getByTestId("archive-undo-notice")).toBeVisible();
    await expect(page.getByTestId("archive-undo-notice")).toContainText("Archived Platform Engineer");
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
    await expect(page.getByTestId(`job-status-select-${jobId}`)).toHaveValue("ARCHIVED");

    const archived = await storedFirstJob(page);
    expect(archived).toMatchObject({
      id: jobId,
      status: "ARCHIVED",
      appliedVariantId: "variant-rf15",
      variants: original.variants,
      coverLetters: original.coverLetters,
      coverLetterDraft: original.coverLetterDraft,
    });

    await page.getByTestId("archive-undo-btn").focus();
    await expect(page.getByTestId("archive-undo-btn")).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
    await expect(page.getByTestId(`job-status-select-${jobId}`)).toHaveValue("APPLIED");
    const restored = await storedFirstJob(page);
    expect(restored).toMatchObject({
      id: jobId,
      status: "APPLIED",
      applicationUpdatedAt,
      appliedVariantId: "variant-rf15",
      variants: original.variants,
      coverLetters: original.coverLetters,
      coverLetterDraft: original.coverLetterDraft,
    });
  });

  test("archived view restores a reloaded guest row without losing drafts or citations", async ({ page }) => {
    const archivedSeed = guestJob({ status: "ARCHIVED" });
    await seedGuestJobs(page, [guestJob()]);

    await archiveFirstJob(page);
    await expect(page.getByTestId(`job-status-select-${jobId}`)).toHaveValue("ARCHIVED");
    await page.reload();
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();

    await page.goto("/tracker/archived");
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
    await expect(page.getByTestId(`job-status-select-${jobId}`)).toHaveValue("ARCHIVED");

    await page.getByTestId(`more-actions-btn-${jobId}`).click();
    await page.getByTestId(`restore-job-btn-${jobId}`).click();
    await expect(page.getByTestId("archive-undo-notice")).toContainText("Restored Platform Engineer");
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toHaveCount(0);

    const restored = await storedFirstJob(page);
    for (const [key, value] of Object.entries(archivedSeed.coverLetterDraft as Record<string, unknown>)) {
      expect(restored.coverLetterDraft[key]).toEqual(value);
    }
    expect(restored.status).toBe("APPLIED");
    expect(restored.variants).toEqual(archivedSeed.variants);
  });

  test("cancelling archive confirmation performs zero guest storage writes", async ({ page }) => {
    await seedGuestJobs(page, [guestJob()]);
    await page.evaluate(() => {
      const target = window as unknown as { __rf15LocalWrites: number };
      target.__rf15LocalWrites = 0;
      const originalSetItem = window.localStorage.setItem.bind(window.localStorage);
      window.localStorage.setItem = ((key: string, value: string) => {
        target.__rf15LocalWrites += 1;
        return originalSetItem(key, value);
      }) as typeof Storage.prototype.setItem;
    });

    await page.getByTestId(`more-actions-btn-${jobId}`).click();
    await page.getByTestId(`archive-job-btn-${jobId}`).click();
    await expect(page.getByTestId("archive-job-confirm-modal")).toBeVisible();
    await page.getByTestId("cancel-archive-job-btn").click();

    await expect(page.getByTestId("archive-job-confirm-modal")).toHaveCount(0);
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
    expect((await storedFirstJob(page)).status).toBe("APPLIED");
    const writeCount = await page.evaluate(() => (window as unknown as { __rf15LocalWrites: number }).__rf15LocalWrites);
    expect(writeCount).toBe(0);
  });

  test("a failed guest archive keeps the row, focuses its row action, and announces an alert", async ({ page }) => {
    await seedGuestJobs(page, [guestJob()]);
    await page.evaluate((key) => {
      const originalSetItem = window.localStorage.setItem.bind(window.localStorage);
      window.localStorage.setItem = ((storageKey: string, value: string) => {
        if (storageKey === key) throw new Error("quota");
        return originalSetItem(storageKey, value);
      }) as typeof Storage.prototype.setItem;
    }, jobsKey);

    await archiveFirstJob(page);

    const alert = page.getByTestId("archive-undo-notice");
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toContainText("Unable to archive Platform Engineer");
    await expect(page.getByTestId(`tracker-job-card-${jobId}`)).toBeVisible();
    expect((await storedFirstJob(page)).status).toBe("APPLIED");
    await expect(page.getByTestId(`more-actions-btn-${jobId}`)).toBeFocused();
  });
});
