import { createHash } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  EVIDENCE_STORAGE_KEY,
  exportWorkspaceBackup,
  HAS_GUEST_DRAFT_STORAGE_KEY,
  JOBS_STORAGE_KEY,
  RESUME_STORAGE_KEY,
  type BackupStorageLike,
  type WorkspaceBackupFile,
} from "../src/lib/backup/workspace-backup";

const guestSourceKey = "resumeforge_guest_source_v2";
const backupStateKey = "rf:v2:guest:resumeforge_workspace_backup_state";
const existingMaster = "= Existing R1\n\n* Original protected master content.\n";
const incomingMaster = "= Incoming backup master\n\n* Imported master content.\n";

const originalEvidence = [{
  id: "evidence-original",
  type: "work",
  title: "Original evidence",
  organization: "Original Co",
  dates: "2020 – 2024",
  verifiedSummary: "Original verified evidence.",
  tags: ["Original"],
  status: "verified",
  createdAt: "2024-01-01T00:00:00.000Z",
  bullets: [],
}];
const originalJobs = [{
  id: "job-original",
  company: "Original Co",
  roleTitle: "Original Role",
  rawDescription: "Original job description.",
  source: "pasted",
  extractedRequirements: { requiredSkills: [], preferredSkills: [], domainTerms: [] },
  status: "SAVED",
  createdAt: "2024-01-01T00:00:00.000Z",
}];
const incomingEvidence = [{
  id: "evidence-imported",
  type: "work",
  title: "Imported evidence",
  organization: "Imported Co",
  dates: "2021 – 2024",
  verifiedSummary: "Imported verified evidence.",
  tags: ["Imported"],
  status: "verified",
  createdAt: "2024-02-01T00:00:00.000Z",
  bullets: [],
}];
const incomingJobs = [{
  id: "job-imported",
  company: "Imported Co",
  roleTitle: "Imported Role",
  rawDescription: "Imported job description.",
  source: "pasted",
  extractedRequirements: { requiredSkills: [], preferredSkills: [], domainTerms: [] },
  status: "SAVED",
  createdAt: "2024-02-01T00:00:00.000Z",
}];

function memoryStorage(): BackupStorageLike & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: (key) => { entries.delete(key); },
  };
}

async function buildBackup(): Promise<WorkspaceBackupFile> {
  const storage = memoryStorage();
  storage.setItem(RESUME_STORAGE_KEY, incomingMaster);
  storage.setItem(HAS_GUEST_DRAFT_STORAGE_KEY, "true");
  storage.setItem(EVIDENCE_STORAGE_KEY, JSON.stringify(incomingEvidence));
  storage.setItem(JOBS_STORAGE_KEY, JSON.stringify(incomingJobs));
  return exportWorkspaceBackup({
    storage,
    now: () => new Date("2024-02-05T00:00:00.000Z"),
  });
}

async function mockGuestWorkspace(context: BrowserContext) {
  await context.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (pathname === "/api/auth/me") {
      return route.fulfill({ json: { success: true, data: null, guest: true } });
    }
    return route.fulfill({ json: { success: true, data: [] } });
  });
}

async function seedGuestWorkspace(page: Page) {
  await page.addInitScript(({ master, evidence, jobs }) => {
    localStorage.setItem("resumeforge_guest_source_v2", master);
    localStorage.setItem("resumeforge_has_guest_draft", "true");
    localStorage.setItem("resumeforge_guest_evidence", evidence);
    localStorage.setItem("resumeforge_guest_jobs", jobs);
  }, {
    master: existingMaster,
    evidence: JSON.stringify(originalEvidence),
    jobs: JSON.stringify(originalJobs),
  });
}

async function openBackupSettings(page: Page, context: BrowserContext) {
  await mockGuestWorkspace(context);
  await seedGuestWorkspace(page);
  await page.goto("/settings");
  await expect(page.getByTestId("workspace-backup-settings")).toBeVisible();
}

async function chooseBackupFile(page: Page, backup: WorkspaceBackupFile) {
  await page.getByTestId("backup-import-file").setInputFiles({
    name: "workspace-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup, null, 2)),
  });
  await expect(page.getByTestId("backup-import-preview")).toBeVisible();
  await expect(page.getByTestId("backup-preview-validity")).toHaveText("valid");
}

async function localStorageSnapshot(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const entries: Record<string, string> = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key) entries[key] = localStorage.getItem(key) ?? "";
    }
    return entries;
  });
}

function hash(value: string | null): string {
  return createHash("sha256").update(value ?? "").digest("hex");
}

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

test("RF-16-3 restoring over R1 defaults to a separate draft and leaves R1 untouched", async ({ page, context }) => {
  const backup = await buildBackup();
  await openBackupSettings(page, context);
  await chooseBackupFile(page, backup);

  await expect(page.getByTestId("backup-conflict-report")).toContainText("Create separate draft (default)");
  const beforeHash = hash(await page.evaluate((key) => localStorage.getItem(key), guestSourceKey));
  await page.getByTestId("confirm-backup-import-btn").click();
  await expect(page.getByTestId("backup-import-status")).toContainText("incoming master was saved as a separate draft");

  const afterSource = await page.evaluate((key) => localStorage.getItem(key), guestSourceKey);
  expect(hash(afterSource)).toBe(beforeHash);
  expect(afterSource).toBe(existingMaster);

  const stateRaw = await page.evaluate((key) => localStorage.getItem(key), backupStateKey);
  expect(stateRaw).toBeTruthy();
  const state = JSON.parse(stateRaw ?? "{}") as {
    resumes?: Array<{ typstSource?: string; isMaster?: boolean }>;
  };
  expect(state.resumes?.some((resume) =>
    resume.isMaster === false && resume.typstSource === incomingMaster
  )).toBe(true);
});

test("RF-16-3 cancelling the import preview leaves all workspace storage hashes unchanged", async ({ page, context }) => {
  const backup = await buildBackup();
  await openBackupSettings(page, context);
  await chooseBackupFile(page, backup);

  const before = await localStorageSnapshot(page);
  const beforeMasterHash = hash(await page.evaluate((key) => localStorage.getItem(key), guestSourceKey));
  await page.getByTestId("cancel-backup-import-btn").click();
  await expect(page.getByTestId("backup-import-preview")).toHaveCount(0);
  await expect(page.getByTestId("backup-import-status")).toContainText("hashes are unchanged");

  expect(await localStorageSnapshot(page)).toEqual(before);
  expect(hash(await page.evaluate((key) => localStorage.getItem(key), guestSourceKey))).toBe(beforeMasterHash);
});

test("RF-16-3 a simulated quota failure rolls back staged writes and preserves original data", async ({ page, context }) => {
  const backup = await buildBackup();
  await openBackupSettings(page, context);
  await chooseBackupFile(page, backup);
  const before = await localStorageSnapshot(page);

  await page.evaluate((blockedKey) => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === blockedKey) {
        throw new DOMException("Synthetic backup quota failure", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    };
  }, "resumeforge_guest_jobs");

  await page.getByTestId("confirm-backup-import-btn").click();
  await expect(page.getByTestId("backup-import-status")).toContainText("Original workspace data was restored");
  expect(await localStorageSnapshot(page)).toEqual(before);
  expect(await page.evaluate((key) => localStorage.getItem(key), "resumeforge_guest_evidence"))
    .toBe(JSON.stringify(originalEvidence));
  expect(await page.evaluate((key) => localStorage.getItem(key), "resumeforge_guest_jobs"))
    .toBe(JSON.stringify(originalJobs));
  expect(await page.evaluate((key) => localStorage.getItem(key), guestSourceKey)).toBe(existingMaster);
});
