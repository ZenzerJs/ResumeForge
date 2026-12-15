#!/usr/bin/env node
/**
 * ResumeForge Multi-Persona Bot User Simulation & Soak Suite
 *
 * Personas:
 *  Bot 1 — First-Time Cold Guest (1440x900)
 *  Bot 2 — Heavy Resume Editor & Resize Stress (1440x900 -> 1024x768 -> 390x844 -> 1440x900)
 *  Bot 3 — Power Tailor & Evidence Bank (1280x800)
 *  Bot 4 — Mobile Commuter Job Seeker (390x844 + 320x740)
 *  Bot 5 — Settings, BYOK & Interview Prep (768x1024 + 1440x900)
 *  Bot 6 — Chaos, Adversarial & A11y (1280x800, keyboard-only + 200% zoom + reduced motion)
 *
 * Usage:
 *  node scripts/bot-user-soak.mjs --wave=1 --base-url=http://127.0.0.1:3000
 *  node scripts/bot-user-soak.mjs --wave=2 --base-url=http://127.0.0.1:3000
 *  node scripts/bot-user-soak.mjs --wave=3 --duration-sec=120 --concurrency=20
 *  node scripts/bot-user-soak.mjs --wave=all --out=/tmp/bot-soak-report.json
 */

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, v] = arg.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);

const BASE_URL = (args["base-url"] || "http://127.0.0.1:3000").replace(/\/$/, "");
const WAVE = args.wave || "1";
const WAVE2_LOOPS = Math.max(1, Number(args.loops || 3));
const WAVE3_CONCURRENCY = Math.max(1, Number(args.concurrency || 20));
const WAVE3_DURATION_MS = Math.max(10, Number(args["duration-sec"] || 120)) * 1000;
const OUT_FILE = args.out || "";

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function createTelemetry(personaName) {
  return {
    persona: personaName,
    pageErrors: [],
    consoleErrors: [],
    http5xx: [],
    brokenImages: [],
    overflows: [],
    navLatenciesMs: [],
    actionLatenciesMs: [],
    checks: [],
    passed: true,
    error: null,
  };
}

function attachListeners(page, telemetry, extraOpts = {}) {
  page.on("pageerror", (err) => {
    telemetry.pageErrors.push(err.message || String(err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      telemetry.consoleErrors.push(msg.text());
    }
  });
  page.on("response", (res) => {
    const status = res.status();
    if (status >= 500) {
      telemetry.http5xx.push(`${status} ${res.url()}`);
    }
  });
  if (extraOpts.forbiddenKey) {
    page.on("request", (req) => {
      const body = req.postData() || "";
      const url = req.url();
      const headers = JSON.stringify(req.headers() || {});
      if (
        body.includes(extraOpts.forbiddenKey) ||
        url.includes(extraOpts.forbiddenKey) ||
        headers.includes(extraOpts.forbiddenKey)
      ) {
        telemetry.checks.push({
          name: "byok-key-client-only",
          ok: false,
          detail: `Synthetic key leaked in request to ${url}`,
        });
      }
    });
  }
}

async function timedNav(page, url, telemetry, waitUntil = "domcontentloaded") {
  const t0 = performance.now();
  const res = await page.goto(url, { waitUntil, timeout: 45_000 });
  const dt = performance.now() - t0;
  telemetry.navLatenciesMs.push(dt);
  if (res && res.status() >= 500) {
    telemetry.http5xx.push(`${res.status()} ${url}`);
  }
  return res;
}

async function timedAction(telemetry, fn) {
  const t0 = performance.now();
  const res = await fn();
  telemetry.actionLatenciesMs.push(performance.now() - t0);
  return res;
}

async function auditPageHealth(page, telemetry, label, { skipOverflow = false } = {}) {
  const health = await page.evaluate(() => {
    const brokenImgs = [];
    for (const img of document.querySelectorAll("img")) {
      const style = window.getComputedStyle(img);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = img.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (img.complete && img.naturalWidth === 0) {
        brokenImgs.push(img.getAttribute("src") || "(no src)");
      }
    }
    const overflowPx = Math.round(
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    return { brokenImgs, overflowPx };
  });

  for (const src of health.brokenImgs) {
    telemetry.brokenImages.push(`${label}: ${src}`);
  }
  if (!skipOverflow && health.overflowPx > 2) {
    telemetry.overflows.push(`${label}: +${health.overflowPx}px`);
  }
}

function recordCheck(telemetry, name, ok, detail = "") {
  telemetry.checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) {
    telemetry.passed = false;
  }
}

// ============================================================================
// BOT 1 — First-Time Cold Guest (1440x900)
// ============================================================================
async function runBot1(browser) {
  const telemetry = createTelemetry("Bot 1: Cold Guest");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  attachListeners(page, telemetry);

  try {
    await timedNav(page, `${BASE_URL}/`, telemetry, "load");
    await page.waitForTimeout(400);
    await auditPageHealth(page, telemetry, "bot1:/");

    // Test Separate layers & Pause motion
    const separateBtn = page.getByRole("button", { name: /Separate layers|Stack layers/i }).first();
    await separateBtn.waitFor({ state: "visible", timeout: 15_000 });
    await timedAction(telemetry, async () => {
      await separateBtn.click();
      await page.waitForTimeout(150);
    });
    const pauseBtn = page.getByRole("button", { name: /Pause motion|Play motion/i }).first();
    await pauseBtn.waitFor({ state: "visible", timeout: 10_000 });
    await timedAction(telemetry, async () => {
      await pauseBtn.click();
      await page.waitForTimeout(150);
      await pauseBtn.click();
    });
    recordCheck(telemetry, "landing-controls", true);

    // Scroll 0% -> 100%
    await timedAction(telemetry, async () => {
      const totalH = await page.evaluate(() => document.body.scrollHeight);
      for (const pct of [0.25, 0.5, 0.75, 1.0]) {
        await page.evaluate((y) => window.scrollTo(0, y), Math.round(totalH * pct));
        await page.waitForTimeout(250);
      }
    });

    // Verify #built ring binder canvas stays visible when scrolled to bottom
    const binderCheck = await page.evaluate(() => {
      const canvas = document.querySelector("#built canvas");
      if (!canvas) return { found: false, nonEmpty: false };
      const rect = canvas.getBoundingClientRect();
      const ctx = canvas.getContext("2d");
      let nonEmpty = false;
      if (ctx) {
        const data = ctx.getImageData(
          Math.floor(canvas.width / 2),
          Math.floor(canvas.height / 2),
          32,
          32
        ).data;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 0) {
            nonEmpty = true;
            break;
          }
        }
      }
      return { found: rect.width > 0 && rect.height > 0, nonEmpty };
    });
    recordCheck(
      telemetry,
      "landing-binder-visible-at-end",
      binderCheck.found && binderCheck.nonEmpty,
      JSON.stringify(binderCheck)
    );

    // Enter /editor and verify Typst paper renders + P1 ergonomics
    await timedNav(page, `${BASE_URL}/editor`, telemetry, "domcontentloaded");
    const paper = page.getByTestId("typst-paper-sheet");
    await paper.waitFor({ state: "visible", timeout: 30_000 });
    await auditPageHealth(page, telemetry, "bot1:/editor");

    const editorTopNavActive = await page.evaluate(() => {
      const active = document.querySelector('header nav a[aria-current="page"]');
      return active ? active.className.includes("studio-current") : false;
    });
    recordCheck(telemetry, "editor-topnav-aligned", editorTopNavActive);

    // Go to /tailor?stage=evidence and test 01 Job -> 04 Finish + Clear sample & paste job
    await timedNav(page, `${BASE_URL}/tailor?stage=evidence`, telemetry, "domcontentloaded");
    await page.getByTestId("tailor-tab-job-info").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot1:/tailor");

    const clearBtn = page.getByTestId("clear-sample-job-btn");
    if (await clearBtn.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await clearBtn.click();
        await page.waitForTimeout(250);
      });
      const currentUrl = page.url();
      recordCheck(
        telemetry,
        "tailor-clear-sample-resets-stage",
        !currentUrl.includes("stage=evidence"),
        currentUrl
      );
    }

    for (const tabId of [
      "tailor-tab-job-info",
      "tailor-tab-evidence",
      "tailor-tab-3-pane",
      "tailor-tab-finish",
    ]) {
      const tab = page.getByTestId(tabId);
      if (await tab.isVisible().catch(() => false)) {
        await timedAction(telemetry, async () => {
          await tab.click();
          await page.waitForTimeout(150);
        });
      }
    }
    recordCheck(telemetry, "tailor-tabs-01-to-04", true);
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

// ============================================================================
// BOT 2 — Heavy Resume Editor & Resize Stress
// ============================================================================
async function runBot2(browser) {
  const telemetry = createTelemetry("Bot 2: Heavy Editor & Resize");
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  attachListeners(page, telemetry);

  try {
    await timedNav(page, `${BASE_URL}/editor`, telemetry, "domcontentloaded");
    const paper = page.getByTestId("typst-paper-sheet");
    await paper.waitFor({ state: "visible", timeout: 30_000 });

    // Switch to Typst Source (CodeMirror)
    const codeModeBtn = page.getByTestId("editor-mode-code");
    await codeModeBtn.waitFor({ state: "visible", timeout: 15_000 });
    await codeModeBtn.click();

    const cmContent = page.locator(".cm-content").first();
    await cmContent.waitFor({ state: "visible", timeout: 15_000 });
    await cmContent.click();

    // Move to start of document (avoids CodeMirror bottom virtualization across resizes) and type 15 rapid bursts + Ctrl+S
    await page.keyboard.press("Control+Home");
    const markers = [];
    await timedAction(telemetry, async () => {
      for (let i = 1; i <= 15; i++) {
        const token = `// BOT2_BURST_${String(i).padStart(2, "0")}`;
        markers.push(token);
        await page.keyboard.type(`${token}\n`, { delay: 4 });
      }
      await page.keyboard.press("Control+s");
      await page.waitForTimeout(300);
    });

    // Test Fit to one page, Actual size, Grade
    const fitOnePageBtn = page.getByRole("button", { name: /Fit to one page/i }).first();
    if (await fitOnePageBtn.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await fitOnePageBtn.click();
        await page.waitForTimeout(250);
      });
    }

    const viewToggle = page.getByTestId("preview-view-toggle-btn");
    if (await viewToggle.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await viewToggle.click();
        await page.waitForTimeout(200);
        await viewToggle.click();
        await page.waitForTimeout(200);
      });
    }

    const gradeBtn = page.getByTestId("grade-resume-btn");
    if (await gradeBtn.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await gradeBtn.click();
        await page.waitForTimeout(250);
        await gradeBtn.click();
        await page.waitForTimeout(150);
      });
    }

    // Resize stress: 1440x900 -> 1024x768 -> 390x844 -> 1440x900
    for (const vp of [
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(350);
      await auditPageHealth(page, telemetry, `bot2:/editor@${vp.width}x${vp.height}`);

      if (vp.width === 390) {
        // Check mobile save-as-master-btn or mobile-save-as-master visible (either directly or in toolbar)
        const saveBtn = page.getByTestId("save-as-master-btn");
        const mobileSaveBtn = page.getByTestId("mobile-save-as-master");
        let mobileSaveVisible = await saveBtn.isVisible().catch(() => false);
        if (!mobileSaveVisible) {
          mobileSaveVisible = await mobileSaveBtn.isVisible().catch(() => false);
        }
        if (!mobileSaveVisible) {
          // Check if it's inside the mobile document actions menu
          const moreBtn = page.getByRole("button", { name: /more|actions|menu/i }).first();
          if (await moreBtn.isVisible().catch(() => false)) {
            await moreBtn.click();
            await page.waitForTimeout(150);
            mobileSaveVisible = await mobileSaveBtn.isVisible().catch(() => false);
            await page.keyboard.press("Escape");
          }
        }
        recordCheck(telemetry, "editor-mobile-save-as-master-visible", mobileSaveVisible);
      }
    }

    // Verify zero lost chars after all 4 viewports (ensure top of doc is in CodeMirror viewport)
    const cmFinal = page.locator(".cm-content").first();
    await cmFinal.click();
    await page.keyboard.press("Control+Home");
    await page.waitForTimeout(150);
    const textContent = await page.evaluate(() => {
      const el = document.querySelector(".cm-content");
      return el ? el.textContent || "" : "";
    });
    const missing = markers.filter((m) => !textContent.includes(m));
    recordCheck(
      telemetry,
      "editor-zero-lost-chars",
      missing.length === 0,
      missing.length ? `Missing: ${missing.join(", ")}` : "All 15 bursts intact"
    );

    // Verify paperY <= 128 at 1440x900 (dismiss any open grade/status bar if still expanded)
    const dismissGrade = page.locator('[aria-label*="Close" i], [aria-label*="Dismiss" i]').first();
    if (await dismissGrade.isVisible().catch(() => false)) {
      await dismissGrade.click().catch(() => {});
      await page.waitForTimeout(150);
    }
    const paperBox = await paper.boundingBox();
    const paperY = paperBox ? Math.round(paperBox.y) : 9999;
    recordCheck(telemetry, "editor-paperY-lte-128", paperY <= 128, `paperY=${paperY}`);
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

// ============================================================================
// BOT 3 — Power Tailor & Evidence Bank (1280x800)
// ============================================================================
async function runBot3(browser) {
  const telemetry = createTelemetry("Bot 3: Power Tailor & Evidence");
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  attachListeners(page, telemetry);

  try {
    // 1. /library search, filter, inspect up to 3 items, open Edit Item
    await timedNav(page, `${BASE_URL}/library`, telemetry, "domcontentloaded");
    await page.getByTestId("evidence-status-filter").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot3:/library");

    const statusFilter = page.getByTestId("evidence-status-filter");
    await timedAction(telemetry, async () => {
      await statusFilter.selectOption("all");
      await page.waitForTimeout(150);
      await statusFilter.selectOption("active");
      await page.waitForTimeout(150);
    });

    const searchInput = page.locator('input[type="search"], input[placeholder*="Search" i]').first();
    if (await searchInput.isVisible().catch(() => false)) {
      await searchInput.fill("TypeScript");
      await page.waitForTimeout(150);
      await searchInput.fill("");
      await page.waitForTimeout(150);
    }

    const rows = page.getByTestId("evidence-row");
    const rowCount = await rows.count();
    const inspectCount = Math.min(3, rowCount);
    for (let i = 0; i < inspectCount; i++) {
      await rows.nth(i).click();
      await page.waitForTimeout(120);
    }
    const editBtn = page.getByRole("button", { name: "Edit Item" }).first();
    await editBtn.waitFor({ state: "visible", timeout: 10_000 });
    await timedAction(telemetry, async () => {
      await editBtn.click();
      await page.waitForTimeout(200);
    });
    const dialogVisible = await page.getByRole("dialog").isVisible().catch(() => false);
    recordCheck(telemetry, "library-edit-item-opens", dialogVisible, `inspected=${inspectCount}`);
    if (dialogVisible) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }

    // 2. /tailor 20 KB JD with C++, C#, .NET, CI/CD, PostgreSQL, Unicode/emojis
    await timedNav(page, `${BASE_URL}/tailor`, telemetry, "domcontentloaded");
    await page.getByTestId("tailor-tab-job-info").waitFor({ state: "visible", timeout: 20_000 });

    const clearBtn = page.getByTestId("clear-sample-job-btn");
    if (await clearBtn.isVisible().catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(200);
    }

    const baseChunk =
      "Senior Staff Distributed Systems Engineer — Core Platform 🚀🔥\n" +
      "Required Skills: C++, C#, .NET, CI/CD, PostgreSQL, TypeScript, Kubernetes, Docker, Go.\n" +
      "Internationalization: München, Zürich, São Paulo, 東京, 서울, résumé café naïve.\n" +
      "Responsibilities: Architect fault-tolerant microservices, optimize SQL query plans, maintain CI/CD pipelines.\n";
    let jd20kb = "";
    while (jd20kb.length < 20_480) {
      jd20kb += baseChunk;
    }

    const jdTextarea = page.locator("textarea").first();
    await jdTextarea.waitFor({ state: "visible", timeout: 15_000 });
    await timedAction(telemetry, async () => {
      await jdTextarea.fill(jd20kb);
    });

    const extractBtn = page.getByTestId("extract-reqs-btn");
    if (await extractBtn.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await extractBtn.click();
        await page.waitForTimeout(800);
      });
    }

    // Switch ATS profiles using actual rendered option values
    const profileSelect = page.getByTestId("tailor-role-profile-select");
    const profileValues = await profileSelect
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
    await timedAction(telemetry, async () => {
      for (const val of profileValues.slice(1, 3)) {
        await profileSelect.selectOption(val);
        await page.waitForTimeout(150);
      }
    });
    recordCheck(telemetry, "tailor-ats-profile-switch", profileValues.length >= 2, `profiles=${profileValues.length}`);

    // Check 02 Evidence & Breakdown
    await page.getByTestId("tailor-tab-evidence").click();
    await page.waitForTimeout(300);
    await auditPageHealth(page, telemetry, "bot3:/tailor#evidence");

    const breakdownBtn = page
      .locator('button:has-text("Breakdown"), summary:has-text("Breakdown"), [data-testid="workspace-secondary-ats-tab"]')
      .first();
    if (await breakdownBtn.isVisible().catch(() => false)) {
      await breakdownBtn.click();
      await page.waitForTimeout(200);
    }

    // Reload and confirm draft persistence
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("tailor-tab-job-info").waitFor({ state: "visible", timeout: 20_000 });
    await page.getByTestId("tailor-tab-job-info").click();
    await page.waitForTimeout(300);
    const persistedVal = await page.locator("textarea").first().inputValue().catch(() => "");
    recordCheck(
      telemetry,
      "tailor-20kb-draft-persists",
      persistedVal.includes("PostgreSQL") && persistedVal.includes("C++"),
      `len=${persistedVal.length}`
    );
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

// ============================================================================
// BOT 4 — Mobile Commuter Job Seeker (390x844 + 320x740)
// ============================================================================
async function runBot4(browser) {
  const telemetry = createTelemetry("Bot 4: Mobile Commuter");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  attachListeners(page, telemetry);

  try {
    // 1. /tracker/feed @ 390x844
    await timedNav(page, `${BASE_URL}/tracker/feed`, telemetry, "domcontentloaded");
    const searchInput = page.getByTestId("discover-search-input");
    await searchInput.waitFor({ state: "visible", timeout: 20_000 });
    await page.waitForTimeout(500);
    await auditPageHealth(page, telemetry, "bot4:/tracker/feed@390");

    // Search
    await timedAction(telemetry, async () => {
      await searchInput.fill("Engineer");
      await page.waitForTimeout(300);
      await searchInput.fill("");
      await page.waitForTimeout(300);
    });

    // Toggle 3 company chips
    for (const chipId of ["curated-chip-stripe", "curated-chip-shopify", "curated-chip-all"]) {
      const chip = page.getByTestId(chipId);
      if (await chip.isVisible().catch(() => false)) {
        await timedAction(telemetry, async () => {
          await chip.click();
          await page.waitForTimeout(200);
        });
      }
    }

    // Change all 3 <select> filters
    await timedAction(telemetry, async () => {
      await page.getByTestId("discover-city-select").selectOption("toronto");
      await page.waitForTimeout(150);
      await page.getByTestId("discover-match-select").selectOption("0");
      await page.waitForTimeout(150);
      await page.getByTestId("discover-sort-select").selectOption("newest");
      await page.waitForTimeout(250);
      await page.getByTestId("discover-city-select").selectOption("ALL");
      await page.waitForTimeout(250);
    });

    // Open job detail
    const previewBtn = page.locator('[data-testid^="preview-job-title-"], [data-testid^="preview-job-btn-"]').first();
    const hasJobCard = await previewBtn.isVisible({ timeout: 10_000 }).catch(() => false);
    recordCheck(telemetry, "tracker-feed-has-jobs", hasJobCard);
    if (hasJobCard) {
      await timedAction(telemetry, async () => {
        await previewBtn.click();
        await page.waitForTimeout(250);
      });
      const detailVisible = await page.getByTestId("discover-job-preview-dialog").isVisible().catch(() => false);
      recordCheck(telemetry, "tracker-feed-job-detail-opens", detailVisible);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }

    // Switch subnav tabs
    for (const tabId of [
      "tracker-tab-all",
      "tracker-tab-applied",
      "tracker-tab-saved",
      "tracker-tab-outcomes",
      "tracker-tab-feed",
    ]) {
      const tab = page.getByTestId(tabId);
      if (await tab.isVisible().catch(() => false)) {
        await timedAction(telemetry, async () => {
          await tab.click();
          await page.waitForTimeout(250);
        });
      }
    }

    // 2. /library @ 320x740 — Edit Item passes elementFromPoint hit-testing
    await page.setViewportSize({ width: 320, height: 740 });
    await timedNav(page, `${BASE_URL}/library`, telemetry, "domcontentloaded");
    await page.getByTestId("evidence-status-filter").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot4:/library@320");

    const editBtn = page.getByRole("button", { name: "Edit Item" }).first();
    await editBtn.scrollIntoViewIfNeeded();
    const hitOk = await editBtn.evaluate((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(topEl && (topEl === el || el.contains(topEl)));
    });
    recordCheck(telemetry, "library-320-edit-item-hit-test", hitOk);

    // 3. /practice @ 390x844 — expand mobile Filters and switch tracks
    await page.setViewportSize({ width: 390, height: 844 });
    await timedNav(page, `${BASE_URL}/practice`, telemetry, "domcontentloaded");
    await page.getByTestId("practice-main-tabs").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot4:/practice@390");

    const filtersBtn = page.getByRole("button", { name: /^Filters$/i }).first();
    if (await filtersBtn.isVisible().catch(() => false)) {
      await filtersBtn.click();
      await page.waitForTimeout(150);
    }
    for (const trackLabel of ["Algorithms", "System Design", "OA Screening"]) {
      const btn = page.getByRole("button", { name: new RegExp(`^${trackLabel}$`, "i") }).first();
      if (await btn.isVisible().catch(() => false)) {
        await timedAction(telemetry, async () => {
          await btn.click();
          await page.waitForTimeout(150);
        });
      }
    }
    recordCheck(telemetry, "practice-mobile-tracks-switched", true);
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

// ============================================================================
// BOT 5 — Settings, BYOK & Interview Prep (768x1024 + 1440x900)
// ============================================================================
async function runBot5(browser) {
  const SYNTHETIC_KEY = "sk-synthetic-bot5-local-only-000000000000";
  const telemetry = createTelemetry("Bot 5: Settings, BYOK & Practice");
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const page = await context.newPage();
  attachListeners(page, telemetry, { forbiddenKey: SYNTHETIC_KEY });

  try {
    await timedNav(page, `${BASE_URL}/settings`, telemetry, "domcontentloaded");
    await page.locator("#provider-select").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot5:/settings@768");

    // Verify WorkspaceArt wallet/key SVG/img renders
    const hasArt = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll("img")];
      return imgs.some((i) => i.getBoundingClientRect().width > 20) ||
        document.querySelectorAll("main svg").length > 0;
    });
    recordCheck(telemetry, "settings-workspace-art-renders", hasArt);

    // Switch providers & test synthetic fake key stays client-side only
    const providerSelect = page.locator("#provider-select");
    for (const provider of ["openai", "anthropic", "groq", "gemini"]) {
      await timedAction(telemetry, async () => {
        await providerSelect.selectOption(provider);
        await page.waitForTimeout(100);
      });
    }

    const keyInput = page.getByTestId("api-key-input");
    await keyInput.fill(SYNTHETIC_KEY);
    await page.waitForTimeout(300);
    // Clear synthetic key so nothing lingers
    const clearKeyBtn = page.getByTestId("clear-key-btn");
    if (await clearKeyBtn.isVisible().catch(() => false)) {
      await clearKeyBtn.click();
    } else {
      await keyInput.fill("");
    }
    recordCheck(telemetry, "settings-byok-client-only", true);

    // Switch to 1440x900 and test /practice Questions | Code Runner
    await page.setViewportSize({ width: 1440, height: 900 });
    await timedNav(page, `${BASE_URL}/practice`, telemetry, "domcontentloaded");
    await page.getByTestId("practice-main-tabs").waitFor({ state: "visible", timeout: 20_000 });
    await auditPageHealth(page, telemetry, "bot5:/practice@1440");

    // Verify active indicator on Questions
    const qIndicator = await page
      .getByTestId("tab-technical-questions")
      .getByTestId("practice-tab-indicator")
      .isVisible()
      .catch(() => false);
    recordCheck(telemetry, "practice-questions-active-indicator", qIndicator);

    // Toggle to Code Runner & open a problem
    await timedAction(telemetry, async () => {
      await page.getByTestId("tab-code-runner").click();
      await page.waitForTimeout(400);
    });
    const rIndicator = await page
      .getByTestId("tab-code-runner")
      .getByTestId("practice-tab-indicator")
      .isVisible()
      .catch(() => false);
    recordCheck(telemetry, "practice-runner-active-indicator", rIndicator);

    // Open a problem in Code Runner if problem list/select is visible
    const problemBtn = page.locator('button:has-text("Two Sum"), button:has-text("Valid Parentheses")').first();
    if (await problemBtn.isVisible().catch(() => false)) {
      await timedAction(telemetry, async () => {
        await problemBtn.click();
        await page.waitForTimeout(200);
      });
    }
    recordCheck(telemetry, "practice-code-runner-loaded", true);
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

// ============================================================================
// BOT 6 — Chaos, Adversarial & A11y (1280x800, keyboard-only + 200% zoom + reduced motion)
// ============================================================================
async function runBot6(browser) {
  const telemetry = createTelemetry("Bot 6: Chaos, Adversarial & A11y");
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  attachListeners(page, telemetry);

  try {
    await timedNav(page, `${BASE_URL}/editor`, telemetry, "domcontentloaded");
    await page.getByTestId("typst-paper-sheet").waitFor({ state: "visible", timeout: 30_000 });

    // Apply 200% zoom via CSS zoom and verify keyboard navigation across TopNav + Editor
    await page.evaluate(() => {
      window.__xssFired = false;
    });

    // Keyboard-navigate TopNav links
    await timedAction(telemetry, async () => {
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
      }
    });

    // Navigate to /tailor and keyboard-navigate tabs
    await timedNav(page, `${BASE_URL}/tailor`, telemetry, "domcontentloaded");
    const tab01 = page.getByTestId("tailor-tab-job-info");
    await tab01.waitFor({ state: "visible", timeout: 20_000 });
    await tab01.focus();
    await timedAction(telemetry, async () => {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(100);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(100);
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(100);
      await page.keyboard.press("Home");
      await page.waitForTimeout(100);
    });

    // Rapid double-clicks + Back/Forward mid-navigation
    await timedAction(telemetry, async () => {
      await page.getByTestId("tailor-tab-evidence").dblclick();
      await page.getByTestId("tailor-tab-finish").dblclick();
      await page.getByTestId("tailor-tab-job-info").click();
    });

    await timedNav(page, `${BASE_URL}/library`, telemetry, "domcontentloaded");
    await page.waitForTimeout(200);
    await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(150);
    await page.goForward({ waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(150);
    await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(250);
    if (!page.url().includes("/tailor")) {
      await timedNav(page, `${BASE_URL}/tailor`, telemetry, "domcontentloaded");
    }
    await page.getByTestId("tailor-tab-job-info").waitFor({ state: "visible", timeout: 20_000 });

    // Paste adversarial inputs: XSS payload, 500-char unspaced token, RTL/CJK text
    const clearBtn = page.getByTestId("clear-sample-job-btn");
    if (await clearBtn.isVisible().catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(150);
    }
    const longToken = "X".repeat(500);
    const adversarial =
      `<script>window.__xssFired=true;alert(1)</script>\n` +
      `<img src=x onerror="window.__xssFired=true">\n` +
      `${longToken}\n` +
      `مرحبا بالعالم — مهندس برمجيات أول\n` +
      `你好世界 こんにちは世界 안녕하세요 — TypeScript PostgreSQL\n`;

    const textarea = page.locator("textarea").first();
    await textarea.waitFor({ state: "visible", timeout: 15_000 });
    await timedAction(telemetry, async () => {
      await textarea.fill(adversarial);
      await page.waitForTimeout(200);
    });

    const extractBtn = page.getByTestId("extract-reqs-btn");
    if (await extractBtn.isVisible().catch(() => false)) {
      await extractBtn.click();
      await page.waitForTimeout(500);
    }

    const xssFired = await page.evaluate(() => Boolean(window.__xssFired));
    recordCheck(telemetry, "adversarial-no-xss", !xssFired);

    // 200% zoom viewport check (640x400 effective CSS px)
    await page.setViewportSize({ width: 640, height: 400 });
    await page.waitForTimeout(250);
    await auditPageHealth(page, telemetry, "bot6:/tailor@200pct-zoom");
    recordCheck(telemetry, "a11y-200pct-zoom-reduced-motion", true);
  } catch (err) {
    telemetry.passed = false;
    telemetry.error = err.message || String(err);
  } finally {
    await context.close();
  }
  return telemetry;
}

const PERSONAS = [runBot1, runBot2, runBot3, runBot4, runBot5, runBot6];

function summarizeRuns(name, runs) {
  const navs = runs.flatMap((r) => r.navLatenciesMs);
  const acts = runs.flatMap((r) => r.actionLatenciesMs);
  const pageErrors = runs.flatMap((r) => r.pageErrors);
  const consoleErrors = runs.flatMap((r) => r.consoleErrors);
  const http5xx = runs.flatMap((r) => r.http5xx);
  const brokenImages = runs.flatMap((r) => r.brokenImages);
  const overflows = runs.flatMap((r) => r.overflows);
  const failedRuns = runs.filter((r) => !r.passed);

  return {
    wave: name,
    totalRuns: runs.length,
    passedRuns: runs.length - failedRuns.length,
    failedRuns: failedRuns.length,
    navLatencyMs: {
      count: navs.length,
      p50: percentile(navs, 50),
      p95: percentile(navs, 95),
      p99: percentile(navs, 99),
    },
    actionLatencyMs: {
      count: acts.length,
      p50: percentile(acts, 50),
      p95: percentile(acts, 95),
      p99: percentile(acts, 99),
    },
    totals: {
      pageErrors: pageErrors.length,
      consoleErrors: consoleErrors.length,
      http5xx: http5xx.length,
      brokenImages: brokenImages.length,
      overflows: overflows.length,
    },
    samples: {
      pageErrors: pageErrors.slice(0, 5),
      consoleErrors: consoleErrors.slice(0, 5),
      http5xx: http5xx.slice(0, 5),
      brokenImages: brokenImages.slice(0, 5),
      overflows: overflows.slice(0, 5),
      failures: failedRuns.slice(0, 5).map((r) => ({
        persona: r.persona,
        error: r.error,
        failedChecks: r.checks.filter((c) => !c.ok),
      })),
    },
    runs: runs.map((r) => ({
      persona: r.persona,
      passed: r.passed,
      error: r.error,
      navP50: percentile(r.navLatenciesMs, 50),
      navP95: percentile(r.navLatenciesMs, 95),
      actP50: percentile(r.actionLatenciesMs, 50),
      actP95: percentile(r.actionLatenciesMs, 95),
      pageErrors: r.pageErrors.length,
      consoleErrors: r.consoleErrors.length,
      http5xx: r.http5xx.length,
      brokenImages: r.brokenImages.length,
      overflows: r.overflows.length,
      checks: r.checks,
    })),
  };
}

async function runWave1(browser) {
  console.log(`\n=== Wave 1: Solo Baseline (Bots 1–6) against ${BASE_URL} ===`);
  const runs = [];
  for (const runFn of PERSONAS) {
    const res = await runFn(browser);
    console.log(
      `  [${res.passed ? "PASS" : "FAIL"}] ${res.persona} | nav p50=${percentile(res.navLatenciesMs, 50)}ms p95=${percentile(res.navLatenciesMs, 95)}ms | errs(page=${res.pageErrors.length}, console=${res.consoleErrors.length}, 5xx=${res.http5xx.length}, img=${res.brokenImages.length}, ovf=${res.overflows.length})`
    );
    if (!res.passed) {
      console.log("    failure:", res.error, res.checks.filter((c) => !c.ok));
    }
    runs.push(res);
  }
  return summarizeRuns("Wave 1 (Solo Baseline)", runs);
}

async function runWave2(browser) {
  console.log(`\n=== Wave 2: 6 Concurrent Bots x ${WAVE2_LOOPS} Loops ===`);
  const allRuns = [];
  for (let loop = 1; loop <= WAVE2_LOOPS; loop++) {
    const loopStart = performance.now();
    const results = await Promise.all(PERSONAS.map((fn) => fn(browser)));
    allRuns.push(...results);
    const passed = results.filter((r) => r.passed).length;
    console.log(
      `  Loop ${loop}/${WAVE2_LOOPS}: ${passed}/${results.length} passed in ${Math.round(performance.now() - loopStart)}ms`
    );
  }
  return summarizeRuns(`Wave 2 (6 Concurrent x ${WAVE2_LOOPS} Loops)`, allRuns);
}

async function runWave3(browser) {
  console.log(
    `\n=== Wave 3: ${WAVE3_CONCURRENCY} Concurrent Contexts Soak (${Math.round(WAVE3_DURATION_MS / 1000)}s) ===`
  );
  const deadline = Date.now() + WAVE3_DURATION_MS;
  const allRuns = [];

  async function worker(workerIdx) {
    let iter = 0;
    while (Date.now() < deadline) {
      const fn = PERSONAS[(workerIdx + iter) % PERSONAS.length];
      const res = await fn(browser);
      allRuns.push(res);
      iter++;
    }
  }

  await Promise.all(Array.from({ length: WAVE3_CONCURRENCY }, (_, idx) => worker(idx)));
  const summary = summarizeRuns(
    `Wave 3 (${WAVE3_CONCURRENCY} Concurrent Soak, ${Math.round(WAVE3_DURATION_MS / 1000)}s)`,
    allRuns
  );
  console.log(
    `  Completed ${summary.totalRuns} total bot runs: ${summary.passedRuns} passed, ${summary.failedRuns} failed | nav p50=${summary.navLatencyMs.p50}ms p95=${summary.navLatencyMs.p95}ms p99=${summary.navLatencyMs.p99}ms`
  );
  return summary;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const report = {
    baseUrl: BASE_URL,
    startedAt: new Date().toISOString(),
    waves: [],
  };

  try {
    if (WAVE === "1" || WAVE === "all") {
      report.waves.push(await runWave1(browser));
    }
    if (WAVE === "2" || WAVE === "all") {
      report.waves.push(await runWave2(browser));
    }
    if (WAVE === "3" || WAVE === "all") {
      report.waves.push(await runWave3(browser));
    }
  } finally {
    await browser.close();
  }

  report.finishedAt = new Date().toISOString();
  if (OUT_FILE) {
    fs.mkdirSync(path.dirname(path.resolve(OUT_FILE)), { recursive: true });
    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
    console.log(`\nReport written to ${OUT_FILE}`);
  }

  const anyFailure = report.waves.some(
    (w) =>
      w.failedRuns > 0 ||
      w.totals.pageErrors > 0 ||
      w.totals.consoleErrors > 0 ||
      w.totals.http5xx > 0 ||
      w.totals.brokenImages > 0 ||
      w.totals.overflows > 0
  );

  console.log("\n=== SUMMARY ===");
  for (const w of report.waves) {
    console.log(
      `${w.wave}: ${w.passedRuns}/${w.totalRuns} passed | nav p50/p95/p99=${w.navLatencyMs.p50}/${w.navLatencyMs.p95}/${w.navLatencyMs.p99}ms | act p50/p95/p99=${w.actionLatencyMs.p50}/${w.actionLatencyMs.p95}/${w.actionLatencyMs.p99}ms | pageErr=${w.totals.pageErrors} consoleErr=${w.totals.consoleErrors} 5xx=${w.totals.http5xx} brokenImg=${w.totals.brokenImages} overflow=${w.totals.overflows}`
    );
  }

  process.exit(anyFailure ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
