// Run against a local production build. Each sample uses a fresh guest browser
// context. No seed scripts, saved sessions, writes, or external provider calls.
import { chromium } from "@playwright/test";
import { strict as assert } from "node:assert";
import { gzipSync } from "node:zlib";

const origin = new URL(process.argv[2] || "http://127.0.0.1:3177");
assert(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname));
const runs = Number(process.argv[3] || 5);
assert(Number.isInteger(runs) && runs > 0 && runs % 2 === 1, "Use an odd number of browser runs");
const browser = await chromium.launch();
const median = xs => {
  const sorted = xs.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : +((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2);
};
const summarize = samples => Object.fromEntries(Object.keys(samples[0]).map(key => [
  key, median(samples.map(s => s[key])),
]));

async function measure(route, selector, replay) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const errors = [];
    page.on("pageerror", e => errors.push(e.name));
    await page.addInitScript(selector => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector(selector)) return;
        window.contentReady = Math.round(performance.now());
        observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
      new PerformanceObserver(events => {
        window.lcp = Math.round(events.getEntries().at(-1).startTime);
      }).observe({ type: "largest-contentful-paint", buffered: true });
    }, selector);
    if (replay) {
      // Upper bound on the benefit of a feed cache. This bypasses the network
      // and database but still parses the real payload and renders all cards.
      await page.addInitScript(body => {
        const original = window.fetch;
        window.fetch = (input, init) => {
          const url = new URL(input instanceof Request ? input.url : input, location.href);
          if (url.pathname === "/api/connectors/jobs" && url.searchParams.get("view") === "summary") {
            return Promise.resolve(new Response(body, { headers: { "Content-Type": "application/json" } }));
          }
          return original.call(window, input, init);
        };
      }, replay);
    }
    const res = await page.goto(new URL(route, origin).href);
    assert.equal(res.status(), 200);
    await page.locator(selector).first().waitFor();
    await page.waitForTimeout(1500);
    const metrics = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource");
      const feed = entries.filter(e => e.name.includes("/api/connectors/jobs?"));
      const bytes = rows => rows.reduce((total, r) => total + r.encodedBodySize, 0);
      return {
        contentMs: window.contentReady, lcpMs: window.lcp || 0,
        resourceBytes: bytes(entries), requests: entries.length,
        scriptBytes: bytes(entries.filter(r => r.name.split("?")[0].endsWith(".js"))),
        wasmRequests: entries.filter(e => e.name.includes(".wasm")).length,
        feedRequests: feed.length, feedBytes: bytes(feed),
        apiRequests: entries.filter(e => e.name.includes("/api/")).length,
      };
    });
    if (route === "/tracker/feed") {
      const rows = page.locator('[data-testid^="job-card-"]');
      metrics.rows = await rows.count();
      if (replay) {
        assert.equal(metrics.rows, JSON.parse(replay).data.length);
        assert.equal(metrics.feedRequests, 0);
      }
      const start = await page.evaluate(() => performance.now());
      await page.locator('[data-testid^="preview-job-title-"]').first().click();
      await page.locator('[data-testid="discover-job-preview-body"]').filter({ hasText: /.{80}/s }).first().waitFor({ timeout: 5000 });
      metrics.previewMs = Math.round(await page.evaluate(() => performance.now()) - start);
    }
    assert.deepEqual(errors, []);
    return metrics;
  } finally {
    await page.close();
  }
}

try {
  if (process.argv.includes("--replay")) {
    const response = await fetch(new URL("/api/connectors/jobs?page=1&limit=30&postedWithin=all&sort=auto&view=summary", origin));
    const body = await response.text();
    assert(response.ok && JSON.parse(body).data.length);
    const samples = { served: [], replayed: [] };
    for (let i = 0; i <= runs; i++) {
      const order = i % 2 ? ["replayed", "served"] : ["served", "replayed"];
      for (const mode of order) {
        const result = await measure("/tracker/feed", '[data-testid^="job-card-"]', mode === "replayed" ? body : undefined);
        if (mode === "served") assert.equal(result.feedRequests, 1);
        if (i) samples[mode].push(result);
      }
    }
    for (const [view, rows] of Object.entries(samples)) {
      console.log(JSON.stringify({ view, median: summarize(rows), samples: rows }));
    }
  } else {
    for (const [route, selector] of [
      ["/", ".forge-hero h1"],
      ["/tracker/feed", '[data-testid^="job-card-"]'],
      ["/tailor", "#tailor-job-description"],
    ]) {
      const samples = [];
      for (let i = 0; i <= runs; i++) {
        const sample = await measure(route, selector);
        if (i) samples.push(sample);
      }
      console.log(JSON.stringify({ route, median: summarize(samples), samples }));
    }
    for (const view of ["full", "summary"]) {
      const samples = [];
      for (let i = 0; i <= runs * 2; i++) {
        const start = performance.now();
        const res = await fetch(new URL("/api/connectors/jobs?sort=newest&limit=30&view=" + view, origin));
        assert.equal(res.status, 200);
        const data = await res.text();
        const ms = +(performance.now() - start).toFixed(2);
        const json = JSON.parse(data);
        assert(json.success && json.data.length);
        if (i) samples.push({ ms, bytes: Buffer.byteLength(data), gzipBytes: gzipSync(data).length, rows: json.data.length });
      }
      console.log(JSON.stringify({ view, median: summarize(samples), samples }));
    }
  }
} finally {
  await browser.close();
}
