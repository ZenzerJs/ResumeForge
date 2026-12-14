import { expect, test, type Page } from "@playwright/test";
import type { JobItem } from "../src/components/tracker/job-types";

const job = {
  id: "guest-job-command",
  company: "Example Studio",
  roleTitle: "Backend Engineer",
  source: "pasted",
  status: "SAVED",
  createdAt: "2026-01-01T00:00:00.000Z",
  rawDescription: "Develop TypeScript services for the studio.",
  extractedRequirements: { requiredSkills: ["TypeScript"], preferredSkills: [], domainTerms: [] },
} satisfies JobItem;

async function mockWorkspace(page: Page, signedIn = false) {
  const user = signedIn ? { id: "search-user", email: "search@example.test", username: "search" } : null;
  const writes: string[] = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.abort();
    }
    if (path === "/api/demo-config") return route.fulfill({ json: { demoMode: false } });
    if (path === "/api/auth/me") return route.fulfill({ json: { success: true, guest: !user, data: user } });
    return route.fulfill({ json: { success: true, guest: !user, data: [] } });
  });
  if (!signedIn) {
    await page.addInitScript(saved => localStorage.setItem("resumeforge_guest_jobs", JSON.stringify([saved])), job);
  }
  return writes;
}

const trigger = (page: Page) => page.getByRole("button", { name: "Search workspace" });
const search = (page: Page) => page.getByRole("combobox", { name: "Search workspace" });

test("RF-24-1 keyboard navigation skips composition and restores focus on Escape", async ({ page }) => {
  await mockWorkspace(page);
  await page.goto("/");
  await expect(page.getByTestId("hero-resume-role-btn")).toBeVisible();
  await trigger(page).focus();
  await trigger(page).dispatchEvent("keydown", { key: "k", ctrlKey: true, isComposing: true });
  await expect(search(page)).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger(page)).toBeFocused();

  await page.keyboard.press("Meta+k");
  await expect(search(page)).toBeFocused();
  const selected = page.getByRole("option", { selected: true });
  await expect(selected).toContainText("Editor");
  await page.keyboard.press("ArrowDown");
  await expect(selected).toContainText("Evidence Bank");
  await page.keyboard.press("ArrowUp");
  await expect(selected).toContainText("Editor");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(url => url.pathname === "/library");
  await expect(search(page)).toBeHidden();
});

test.describe("RF-24-1 touch navigation", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a guest can open a saved job without sending a search to the server", async ({ page }) => {
    const writes = await mockWorkspace(page);
    await page.goto("/");
    await expect(page.getByTestId("hero-resume-role-btn")).toBeVisible();
    await trigger(page).tap();
    await search(page).fill("Backend");
    const result = page.getByRole("option").filter({ hasText: job.roleTitle });
    await expect(result).toContainText(job.company);
    await result.tap();
    await expect(page).toHaveURL(url => url.pathname === "/tailor" && url.searchParams.get("jobId") === job.id);
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue(job.roleTitle);
    expect(writes).toEqual([]);
  });
});

// Pause after parsing so aborting fetch alone cannot prevent a late result.
async function holdNextSearch(page: Page) {
  await page.evaluate(() => {
    delete document.documentElement.dataset.searchPending;
    const parse = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await parse.call(this);
      if (this.url && new URL(this.url).pathname === "/api/command-search") {
        Response.prototype.json = parse;
        document.documentElement.dataset.searchPending = "true";
        await new Promise(resolve => window.addEventListener("release-search", resolve, { once: true }));
      }
      return body;
    };
  });
}

async function releaseSearch(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("release-search"));
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

test("RF-24-2 delayed searches cannot replace newer results or repopulate a departed workspace", async ({ page }) => {
  await mockWorkspace(page, true);
  await page.route("**/api/command-search", route => {
    expect(route.request().method()).toBe("POST");
    const { query } = route.request().postDataJSON();
    return route.fulfill({ json: { items: [{ kind: "job", id: query, title: query + " Engineer", context: job.company }] } });
  });
  await page.goto("/");
  await expect(page.getByTestId("hero-start-tailoring-btn")).toBeVisible();
  await trigger(page).click();
  await holdNextSearch(page);
  await search(page).fill("backend");
  await expect(page.locator("html")).toHaveAttribute("data-search-pending", "true");
  await search(page).fill("platform");
  const newest = page.getByRole("option").filter({ hasText: "platform Engineer" });
  await expect(newest).toBeVisible();
  await releaseSearch(page);
  await expect(newest).toBeVisible();
  await expect(page.getByText("backend Engineer")).toBeHidden();

  await holdNextSearch(page);
  await search(page).fill("systems");
  await expect(page.locator("html")).toHaveAttribute("data-search-pending", "true");
  await page.evaluate(() => window.dispatchEvent(new Event("resumeforge:leaving-workspace")));
  await expect(search(page)).toBeHidden();
  await releaseSearch(page);
  await expect(search(page)).toBeHidden();
  await expect(page.getByText(/(platform|systems) Engineer/)).toBeHidden();
});

async function editGuestDraft(page: Page) {
  await page.goto("/editor");
  await page.getByTestId("editor-mode-code").first().click();
  const editor = page.locator(".cm-content").first();
  await editor.click();
  await page.keyboard.press("Control+End");
  const edit = "Guest draft for command navigation";
  await page.keyboard.insertText("\n\n" + edit);
  await expect(editor).toContainText(edit);

  const chooseJob = async () => {
    await trigger(page).focus();
    await page.keyboard.press("Control+k");
    await search(page).fill("Backend");
    await page.getByRole("option").filter({ hasText: job.roleTitle }).click();
  };
  return { edit, editor, chooseJob };
}

test("RF-24-3 a failed guest draft save keeps the editor and the unsaved text available", async ({ page }) => {
  const writes = await mockWorkspace(page);
  const { edit, editor, chooseJob } = await editGuestDraft(page);
  await chooseJob();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "resumeforge_guest_source_v2") throw new DOMException("Storage full", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "Save draft and continue" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Copy your edits before leaving");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === "/editor");
  await expect(editor).toContainText(edit);
  expect(writes).toEqual([]);
});

for (const choice of ["Save draft and continue", "Leave without saving"]) {
  test(`RF-24-3 guest can cancel and then choose ${choice} before opening a saved job`, async ({ page }) => {
    const writes = await mockWorkspace(page);
    const { edit, editor, chooseJob } = await editGuestDraft(page);
    await chooseJob();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/editor");
    await expect(search(page)).toBeHidden();
    await expect(editor).toContainText(edit);

    await chooseJob();
    await page.getByRole("button", { name: choice, exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/tailor" && url.searchParams.get("jobId") === job.id);
    // Leaving may retain a browser autosave. Only an explicit save guarantees persistence.
    if (choice === "Save draft and continue") {
      const draft = await page.evaluate(() => localStorage.getItem("resumeforge_guest_source_v2"));
      expect(draft).toContain(edit);
    }
    expect(writes).toEqual([]);
  });
}

test("RF-24 guest evidence selection focuses the matching expanded card", async ({ page }) => {
  const writes = await mockWorkspace(page);
  const evidence = {
    id: "guest-evidence-search",
    title: "Systems Engineer",
    organization: "Example Labs",
    dates: "2023 - Present",
    verifiedSummary: "Verified distributed systems experience",
    tags: ["Go"],
    status: "verified",
    bullets: [{ id: "b1", text: "Implemented consensus protocols", verified: true }],
  };
  await page.addInitScript(item => localStorage.setItem("resumeforge_guest_evidence", JSON.stringify([item])), evidence);
  await page.goto("/");
  await expect(page.getByTestId("hero-resume-role-btn")).toBeVisible();
  await trigger(page).click();
  await search(page).fill("Systems");
  const result = page.getByRole("option").filter({ hasText: evidence.title });
  await expect(result).toContainText(evidence.organization);
  await result.click();
  await expect(page).toHaveURL(url => url.pathname === "/library" && url.searchParams.get("evidenceId") === evidence.id);
  const card = page.getByTestId("evidence-item-card").filter({ hasText: evidence.title });
  await expect(card).toBeFocused();
  await expect(card.getByText(evidence.bullets[0].text)).toBeVisible();
  expect(writes).toEqual([]);
});
