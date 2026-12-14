import { createHash, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const legacyKey = "resumeforge_typst_source";
const guestKey = "resumeforge_guest_source_v2";
const legacyMarker = "LegacyQuarantineRF09";
const guestMarker = "GuestDraftRF09";
const source = (marker: string) => `= ${marker}\nSynthetic résumé for storage verification.\n`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function account(name: string) {
  const user = { id: name, username: name, email: `${name}@example.invalid` };
  const master = {
    id: `resume-${name}`, isMaster: true, title: `${name} Master`,
    typstSource: source(`${name}Source`),
  };
  return { user, master };
}

const alice = account("AliceRF09");
const ben = account("BenRF09");

async function mockWorkspace(context: BrowserContext, initial: typeof alice | null = null) {
  const state = {
    owner: initial,
    leaks: 0,
    resumeWrites: 0,
    resumeReads: 0,
  };
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href.includes(legacyMarker) || request.postData()?.includes(legacyMarker)) state.leaks++;
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    if (!url.pathname.startsWith("/api/")) {
      return request.method() === "GET" ? route.continue() : route.abort();
    }
    const reply = (json: unknown) => route.fulfill({ json });
    switch (url.pathname) {
      case "/api/demo-config":
        return reply({ demoMode: false });
      case "/api/auth/logout":
        state.owner = null;
        return reply({ success: true });
      case "/api/auth/login":
        state.owner = ben;
        return reply({ success: true });
      case "/api/auth/me":
        return reply({ success: true, data: state.owner?.user ?? null, guest: !state.owner });
    }
    if (url.pathname.startsWith("/api/resumes") && request.method() !== "GET") {
      state.resumeWrites++;
      return route.abort();
    }
    if (url.pathname === "/api/resumes") {
      state.resumeReads++;
      return reply({ success: true, data: state.owner ? [state.owner.master] : [] });
    }
    return reply({ success: true, data: [] });
  });
  return state;
}

async function showSource(page: Page) {
  const panel = page.getByTestId("panel-code");
  await panel.getByTestId("editor-mode-code").click();
  const code = panel.locator(".cm-content");
  await expect(code).toBeVisible();
  return code;
}

async function editGuest(page: Page) {
  await page.goto("/editor");
  await page.getByTestId("start-blank-resume-btn").click();
  const code = await showSource(page);
  await code.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(source(guestMarker));
  await expect(code).toContainText(guestMarker);
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain(guestMarker);
}

async function loginBen(page: Page) {
  await page.goto("/login?next=/editor");
  await page.getByTestId("login-email-input").fill(ben.user.email);
  await page.getByTestId("login-password-input").fill(randomUUID());
  await page.getByTestId("login-submit-btn").click();
  await page.waitForURL("**/editor");
}

async function blockLocalWrite(page: Page, key: string) {
  await page.evaluate(blockedKey => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === blockedKey) {
        sessionStorage.setItem("rf-test-write-blocked", name);
        throw new DOMException("Synthetic storage limit", "QuotaExceededError");
      }
      original.call(this, name, value);
    };
    window.addEventListener("rf-test-restore", () => {
      Storage.prototype.setItem = original;
    }, { once: true });
  }, key);
}

async function visibleData(page: Page) {
  return page.evaluate(() => [
    document.body.textContent,
    ...Array.from(document.querySelectorAll("input, textarea"), el => (el as HTMLInputElement).value),
  ].join("\n"));
}

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

test("RF-09-1 migrated legacy content stays recoverable and private on guest routes", async ({ page, context }) => {
  const state = await mockWorkspace(context);
  await page.route("**/seed-storage", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("/seed-storage");
  await page.evaluate(([key, draft]) => {
    localStorage.setItem(key, draft);
    localStorage.setItem("resumeforge_draft_migrated", "true");
  }, [legacyKey, source(legacyMarker)]);
  for (const path of ["/editor", "/", "/tailor"]) {
    await page.goto(path);
    if (path === "/editor") await showSource(page);
    else await expect(page.getByTestId(path === "/" ? "landing-hero-copy-glass" : "jd-textarea")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect.soft((await visibleData(page)).includes(legacyMarker), path).toBe(false);
  }
  state.owner = alice;
  await page.goto("/editor");
  await expect(await showSource(page)).toContainText("AliceRF09Source");
  expect(await visibleData(page)).not.toContain(legacyMarker);
  expect(state.leaks).toBe(0);
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBe(source(legacyMarker));
  expect(await page.evaluate(key => localStorage.getItem(key), guestKey)).toBeNull();
});

test("RF-09-2 sign-out clears both tabs and Back cannot restore Alice after Ben signs in", async ({ page, context }) => {
  const state = await mockWorkspace(context);
  await editGuest(page);
  state.owner = alice;
  await page.reload();
  await page.getByTestId("dismiss-migration-btn").click();
  await expect(await showSource(page)).toContainText("AliceRF09Source");
  expect(await visibleData(page)).not.toContain(guestMarker);
  const other = await context.newPage();
  await other.goto("/editor");
  await expect(await showSource(other)).toContainText("AliceRF09Source");
  await page.bringToFront();
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.waitForURL("**/");
  await other.bringToFront();
  await expect.poll(async () => (await visibleData(other)).includes(alice.user.username)).toBe(false);
  await expect(await showSource(other)).toContainText(guestMarker);
  await loginBen(page);
  await other.bringToFront();
  await expect(other.getByTitle(ben.user.username)).toBeVisible();
  await expect(await showSource(other)).toContainText("BenRF09Source");
  expect(await visibleData(other)).not.toMatch(/AliceRF09|GuestDraftRF09/);
  await other.reload();
  await expect(await showSource(other)).toContainText("BenRF09Source");
  expect(await visibleData(other)).not.toContain(alice.user.username);
  // Revisit the actual pre-logout Editor history entry.
  await page.goBack(); // Login
  await expect(page).toHaveURL(url => url.pathname === "/login");
  await expect(page.getByTestId("login-email-input")).toBeVisible();
  await page.goBack(); // Home
  await expect(page).toHaveURL(url => url.pathname === "/");
  await expect(page.getByTitle(ben.user.username)).toBeVisible();
  await page.goBack(); // Alice's Editor
  await expect(page).toHaveURL(url => url.pathname === "/editor");
  await expect(await showSource(page)).toContainText("BenRF09Source");
  expect(await visibleData(page)).not.toContain(alice.user.username);
  expect(await other.evaluate(key => localStorage.getItem(key), guestKey)).toBe(source(guestMarker));
});

test("RF-09-2 sign-out reaches an unfocused tab when the storage notification fails", async ({ page, context }) => {
  await mockWorkspace(context, alice);
  const other = await context.newPage();
  await other.goto("/editor");
  await expect(await showSource(other)).toContainText("AliceRF09Source");
  await page.bringToFront();
  await page.goto("/editor");
  await expect(page.getByTitle(alice.user.username)).toBeVisible();
  const signal = "resumeforge_session_changed";
  await blockLocalWrite(page, signal);
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.waitForURL("**/");
  expect(await page.evaluate(() => sessionStorage.getItem("rf-test-write-blocked"))).toBe(signal);
  // Keep focus on the signed-out tab so focus revalidation cannot mask a missing broadcast.
  await expect(other.getByTestId("start-blank-resume-btn")).toBeVisible();
  expect(await visibleData(other)).not.toContain(alice.user.username);
});

test("RF-09-3 a pending session blocks ownership reads and writes and late Alice cannot hydrate Ben", async ({ page, context }) => {
  const state = await mockWorkspace(context, alice);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/auth/me", async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: alice.user, guest: false } });
  }, { times: 1 });
  const session = page.waitForRequest("**/api/auth/me");
  await page.goto("/editor");
  await session;
  try {
    await expect.soft(page.locator('[aria-busy="true"]:visible').first()).toBeVisible();
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.getByRole("button", { name: "Sign Out" })).toBeVisible();
    expect(state.resumeReads).toBe(0);
    expect(state.resumeWrites).toBe(0);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(alice.user.username);
    // Sign-out navigates Home to Home, so a URL check alone can complete too early.
    await Promise.all([
      other.waitForEvent("framenavigated", frame => frame === other.mainFrame()),
      other.getByRole("button", { name: "Sign Out" }).click(),
    ]);
    await expect(other.getByRole("link", { name: "Sign In", exact: true }).first()).toBeVisible();
    await loginBen(other);
    await expect(await showSource(other)).toContainText("BenRF09Source");
  } finally {
    release();
  }
  await page.bringToFront();
  await expect(page.getByTitle(ben.user.username)).toBeVisible();
  await expect(await showSource(page)).toContainText("BenRF09Source");
  expect(await visibleData(page)).not.toContain(alice.user.username);
});

test("RF-09-3 failed session offers retry without exposing or overwriting the guest draft", async ({ page, context }) => {
  const state = await mockWorkspace(context);
  await editGuest(page);
  state.owner = ben;
  const reads = state.resumeReads;
  await page.route("**/api/auth/me", route => route.fulfill({ status: 503 }));
  await page.reload();
  const retry = page.getByRole("button", { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  expect(await visibleData(page)).not.toMatch(/BenRF09|GuestDraftRF09/);
  expect(state.resumeReads).toBe(reads);
  expect(state.resumeWrites).toBe(0);
  expect(await page.evaluate(key => localStorage.getItem(key), guestKey)).toBe(source(guestMarker));
  await page.unroute("**/api/auth/me");
  await retry.click();
  await page.getByTestId("dismiss-migration-btn").click();
  await expect(await showSource(page)).toContainText("BenRF09Source");
  expect(await visibleData(page)).not.toContain(guestMarker);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
  { width: 675, height: 450, label: "200% zoom equivalent" },
]) {
  test(`RF-09-3 keyboard retry with reduced motion at ${viewport.label ?? viewport.width + "px"}`, async ({ page, context }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const state = await mockWorkspace(context, ben);
    await page.route("**/api/auth/me", route => route.fulfill({ status: 503 }));
    await page.goto("/editor");
    const alert = page.getByRole("alert").filter({ hasText: /session/i });
    const retry = page.getByRole("button", { name: "Try again" });
    await expect(alert).toBeVisible();
    await expect(retry).toBeInViewport({ ratio: 1 });
    expect(state.resumeReads).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The skip link, when present, precedes the first workspace control.
    await page.keyboard.press("Tab");
    if (!(await retry.evaluate(button => button.matches(":focus")))) await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    expect(await retry.evaluate(button => {
      const style = getComputedStyle(button);
      const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      return button.matches(":focus-visible") && (outline || style.boxShadow !== "none");
    })).toBe(true);
    await page.unroute("**/api/auth/me");
    await page.keyboard.press("Enter");
    await expect(alert).toHaveCount(0);
    await expect.poll(() => state.resumeReads).toBeGreaterThan(0);
    await expect(page.getByTestId("editor-loading-state")).toHaveCount(0);
  });
}

test("RF-09-4 pagehide flushes the pending guest edit before autosave", async ({ page, context }) => {
  await mockWorkspace(context);
  await editGuest(page);
  await page.getByTestId("panel-code").locator(".cm-content").press("ControlOrMeta+End");
  await page.keyboard.insertText("PendingRF09");
  const result = await page.evaluate(([key, legacy]) => {
    const before = localStorage.getItem(key);
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    return { before, after: localStorage.getItem(key), legacy: localStorage.getItem(legacy) };
  }, [guestKey, legacyKey]);
  expect(result.before).toBe(source(guestMarker));
  expect(result.after).toContain("PendingRF09");
  expect(result.legacy).toBeNull();
});

test("RF-09-4 guest edits remain recoverable after a storage quota failure", async ({ page, context }) => {
  const state = await mockWorkspace(context);
  await editGuest(page);
  await blockLocalWrite(page, guestKey);
  const code = page.getByTestId("panel-code").locator(".cm-content");
  await code.press("ControlOrMeta+End");
  await page.keyboard.insertText("UnsavedRF09");
  await page.keyboard.press("ControlOrMeta+s");
  const warning = page.getByText("This browser couldn’t save your draft", { exact: false });
  const toast = page.getByTestId("shortcut-save-toast");
  await expect(warning).toBeVisible();
  await expect(toast).toHaveCount(0);
  await expect(code).toContainText("UnsavedRF09");
  await page.evaluate(() => sessionStorage.removeItem("rf-test-write-blocked"));
  await code.press("ControlOrMeta+End");
  await page.keyboard.insertText("StillEditableRF09");
  await expect(code).toContainText("StillEditableRF09");
  // Let autosave hit the same quota error before retrying outside the shortcut repeat lock.
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("rf-test-write-blocked"))).toBe(guestKey);
  await expect(toast).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), guestKey)).toBe(source(guestMarker));
  await page.evaluate(() => window.dispatchEvent(new Event("rf-test-restore")));
  await page.keyboard.press("ControlOrMeta+s");
  await expect(toast).toBeVisible();
  await expect(warning).toHaveCount(0);
  await page.reload();
  await expect(await showSource(page)).toContainText("UnsavedRF09StillEditableRF09");
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull();
  expect(state.resumeWrites).toBe(0);
});

test("RF-09-4 a new guest draft survives reload and browser restart without touching a master", async ({ playwright, baseURL }, testInfo) => {
  const before = hash(alice.master.typstSource);
  const launch = () => playwright.chromium.launchPersistentContext(testInfo.outputPath("guest-profile"), {
    baseURL, serviceWorkers: "block",
  });
  const first = await launch();
  try {
    const state = await mockWorkspace(first);
    const page = await first.newPage();
    await editGuest(page);
    await page.reload();
    await expect(await showSource(page)).toContainText(guestMarker);
    expect(await page.evaluate(key => localStorage.getItem(key), guestKey)).toBe(source(guestMarker));
    expect(state.resumeWrites).toBe(0);
    expect.soft(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull();
  } finally {
    await first.close();
  }
  const reopened = await launch();
  try {
    const state = await mockWorkspace(reopened);
    const page = await reopened.newPage();
    await page.goto("/editor");
    await expect(await showSource(page)).toContainText(guestMarker);
    state.owner = alice;
    await page.reload();
    await page.getByTestId("dismiss-migration-btn").click();
    const master = await showSource(page);
    await expect(master).toContainText("AliceRF09Source");
    expect(state.resumeWrites).toBe(0);
    const loaded = (await master.locator(".cm-line").allTextContents()).join("\n");
    expect(hash(loaded)).toBe(before);
  } finally {
    await reopened.close();
  }
});
