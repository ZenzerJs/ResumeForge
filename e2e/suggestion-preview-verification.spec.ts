import { approveReview, mockPatchReview } from "./fixtures/patch-review";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import { extractResumeFacts } from "../src/lib/facts/extract";

const artifacts = path.join("test-results", "suggestion-preview-run", "screenshots");

const base = `#set page(width: 8.5in, height: 11in, margin: 0.8in)
= Work Experience
- Built reliable services for a large and growing customer base with care and collaboration.
- Repeated phrase
- Repeated phrase
#pagebreak()
= Projects
- Improved the deployment process for engineering teams.
`;
const deploymentExcerpt = "Simplified deployments for engineering teams.";
const platformExcerpt = "Built reliable platforms for a large and growing customer base with care and collaboration.";
const patches = [
  {
    id: "one", operation: "MODIFY_BULLET", targetSection: "Work Experience",
    before: "- Built reliable services for a large and growing customer base with care and collaboration.",
    after: `- ${platformExcerpt}`,
    evidenceIds: ["evidence-1"], rationale: "Clarify scope", confidence: 0.9,
    claimReview: { kind: "quote", sources: [{ id: "evidence-1", text: platformExcerpt }] },
  },
  {
    id: "two", operation: "MODIFY_BULLET", targetSection: "Projects",
    before: "- Improved the deployment process for engineering teams.",
    after: "- Streamlined the deployment process for engineering teams.",
    evidenceIds: ["evidence-2"], rationale: "Clarify impact", confidence: 0.9,
    claimReview: { kind: "review", sources: [{ id: "evidence-2", text: deploymentExcerpt }] },
  },
  { id: "duplicate", operation: "MODIFY_BULLET", targetSection: "Work Experience", before: "- Repeated phrase", after: "- Different phrase", evidenceIds: ["evidence-3"], rationale: "Ambiguous", confidence: 0.8 },
];
const evidence = patches.map((patch, index) => ({
  id: patch.evidenceIds[0],
  title: ["Service platform project", "Deployment tooling project", "Documentation project"][index],
  type: "project",
  status: "verified",
  tags: [],
  verifiedSummary: patch.claimReview?.sources[0].text ?? patch.after.slice(2),
  bullets: [{
    id: `bullet-${patch.id}`,
    text: patch.claimReview?.sources[0].text ?? patch.after.slice(2),
    technologies: [],
    verified: true,
  }],
}));

async function prepare(page: Page, source = base) {
  const writes: string[] = [];
  await page.addInitScript(({ source, evidence, masterFacts }) => {
    if (!sessionStorage.getItem("suggestion-preview-fixture")) {
      localStorage.setItem("rf:v2:demo:resumeforge_typst_source", source);
      localStorage.setItem("rf:v2:demo:resumeforge_guest_evidence", JSON.stringify(evidence));
      localStorage.setItem("rf:v2:demo:resumeforge_demo_master_facts", JSON.stringify(masterFacts));
      localStorage.setItem("resumeforge_ai_settings", JSON.stringify({ provider: "gemini", apiKey: "synthetic-test-key" }));
      sessionStorage.setItem("suggestion-preview-fixture", "true");
    }
    const OriginalWorker = window.Worker;
    (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount = 0;
    window.Worker = class SpyWorker extends OriginalWorker {
      postMessage(message: unknown, optionsOrTransfer?: StructuredSerializeOptions | Transferable[]) {
        if (message && typeof message === "object" && (message as { kind?: string }).kind === "pdf") {
          (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount += 1;
        }
        if (Array.isArray(optionsOrTransfer)) {
          return super.postMessage(message, optionsOrTransfer);
        }
        return super.postMessage(message, optionsOrTransfer);
      }
    } as typeof Worker;
  }, { source, evidence, masterFacts: extractResumeFacts(source, evidence) });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.includes("apply") || pathname.includes("export") ||
        (request.method() !== "GET" && /master|resumes/.test(pathname))) writes.push(pathname);
    const data = pathname === "/api/demo-config" ? { demoMode: true }
      : pathname === "/api/demo/generate-patches" ? { success: true, data: { verified: patches, rejected: [], gaps: [], demo: true } }
      : { success: false, error: "Synthetic test endpoint unavailable" };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
  });
  await page.goto("/tailor");
  await page.getByTestId("jd-textarea").fill("Platform Engineer\nBuild TypeScript services and deployment tools.");
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId("req-skill-TypeScript")).toBeVisible();
  await expect(page.getByTestId("generate-patches-btn")).toBeVisible();
  await mockPatchReview(page);
  await page.getByTestId("generate-patches-btn").click();
  await approveReview(page);
  await page.getByTestId("tailor-tab-3-pane").click();
  const preview = page.getByRole("region", { name: "Resume suggestion preview" });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("img", { name: "Resume page 1" })).toBeVisible({ timeout: 90000 });
  return { preview, writes };
}

for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "narrow", width: 390, height: 844 }]) {
  test(`${viewport.name} real renderer and suggestion decisions`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    const { preview, writes } = await prepare(page);
    await expect(preview.getByRole("img", { name: "Resume page 2" })).toBeVisible({ timeout: 90000 });
    await expect(preview.getByRole("button", { name: "Review suggestion 1, pending" })).toBeVisible();
    await expect(preview.getByRole("button", { name: "Review suggestion 2, pending" })).toBeAttached();
    await expect(preview.getByRole("button", { name: /Review suggestion 3/ })).toHaveCount(0);
    await expect(preview.getByText(/1 conflicting or invalid suggestion/)).toBeVisible();
    const original = await preview.getByRole("img", { name: "Resume page 1" }).getAttribute("src");
    const countAfterOriginal = await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount);
    expect(countAfterOriginal).toBe(3);

    await preview.getByRole("button", { name: "Suggested", exact: true }).click();
    await expect.poll(async () => preview.getByRole("img", { name: "Resume page 1" }).getAttribute("src"), { timeout: 90000 }).not.toBe(original);
    await expect(preview.getByRole("button", { name: "Review suggestion 1, pending" })).toBeVisible({ timeout: 90000 });
    await expect(preview.getByRole("button", { name: "Review suggestion 2, pending" })).toBeAttached({ timeout: 90000 });
    await expect(preview.getByText(/no verified location/)).toHaveCount(0);
    const countAfterFirstSuggested = await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount);
    expect(countAfterFirstSuggested).toBe(6);

    // Switching back and forth reuses cached renders and probes with zero new PDF compiles
    await preview.getByRole("button", { name: "Original", exact: true }).click();
    await preview.getByRole("button", { name: "Suggested", exact: true }).click();
    await preview.getByRole("button", { name: "Original", exact: true }).click();
    await expect.poll(async () => preview.getByRole("img", { name: "Resume page 1" }).getAttribute("src"), { timeout: 90000 }).toBe(original);
    await expect(preview.getByRole("button", { name: "Original", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount)).toBe(countAfterFirstSuggested);

    await preview.getByRole("button", { name: "Suggested", exact: true }).click();
    await expect.poll(async () => preview.getByRole("img", { name: "Resume page 1" }).getAttribute("src"), { timeout: 90000 }).not.toBe(original);
    expect(await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount)).toBe(countAfterFirstSuggested);
    const geometry = await preview.getByRole("button", { name: "Review suggestion 1, pending" }).evaluate(button => {
      const marker = button.getBoundingClientRect();
      const pageRect = button.parentElement!.getBoundingClientRect();
      const highlight = button.previousElementSibling!.getBoundingClientRect();
      return { highlightLeft: highlight.left, x: marker.x, y: marker.y, right: marker.right, bottom: marker.bottom, pageX: pageRect.x, pageY: pageRect.y, pageRight: pageRect.right, pageBottom: pageRect.bottom };
    });
    expect(geometry.right).toBeLessThanOrEqual(geometry.highlightLeft + 1);
    expect(geometry.x).toBeGreaterThanOrEqual(geometry.pageX - 14);
    expect(geometry.y).toBeGreaterThanOrEqual(geometry.pageY - 14);
    expect(geometry.right).toBeLessThanOrEqual(geometry.pageRight + 14);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.pageBottom + 14);
    const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);
    mkdirSync(artifacts, { recursive: true });
    await preview.screenshot({ path: path.join(artifacts, `${viewport.name}-suggested.png`), style: "header { visibility: hidden !important; }" });
    await page.getByTestId("review-tab-gaps").click();
    await preview.getByRole("button", { name: "Review suggestion 1, pending" }).click();
    const firstCard = page.getByTestId("patch-card-one");
    await expect(firstCard).toBeFocused();
    await expect(firstCard.getByText("Clarify scope")).toBeVisible();
    await expect(preview.getByText("Clarify scope")).toHaveCount(0);
    await expect(preview.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);
    const citation = firstCard.getByTestId("citation-details-one");
    await expect(citation.locator("summary")).toContainText("Service platform project");
    await expect(citation.locator("summary")).toContainText("verified");
    await expect(citation.getByText("evidenceId: evidence-1")).toBeHidden();
    await citation.locator("summary").click();
    await expect(citation.getByText("evidenceId: evidence-1")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount)).toBe(countAfterFirstSuggested);

    await firstCard.getByRole("button", { name: "Accept suggestion 1" }).click();
    await expect(preview.getByRole("button", { name: "Review suggestion 1, accepted" })).toBeVisible({ timeout: 90000 });
    expect(await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount)).toBe(countAfterFirstSuggested);

    const secondMarker = preview.getByRole("button", { name: "Review suggestion 2, pending" });
    await secondMarker.focus();
    await secondMarker.press("Enter");
    const secondCard = page.getByTestId("patch-card-two");
    await expect(secondCard).toBeFocused();
    await expect(secondCard.getByText("Clarify impact")).toBeVisible();
    await secondCard.getByRole("button", { name: "Reject suggestion 2" }).click();
    await expect(preview.getByRole("button", { name: "Review suggestion 2, rejected" })).toBeAttached({ timeout: 90000 });
    await expect(preview.getByRole("button", { name: "Review suggestion 1, accepted" })).toBeVisible();
    await expect(page.getByTestId("patch-sticky-action-bar")).toContainText(/1 accepted.*1 rejected/);
    await expect.poll(async () => preview.getByRole("img", { name: "Resume page 1" }).getAttribute("src"), { timeout: 90000 }).not.toBe(original);
    const countAfterReject = await page.evaluate(() => (window as unknown as { __pdfCompileCount: number }).__pdfCompileCount);
    expect(countAfterReject).toBeGreaterThan(countAfterFirstSuggested);
    await secondCard.getByRole("button", { name: "Undo decision for suggestion 2" }).click();
    await expect(preview.getByRole("button", { name: "Review suggestion 2, pending" })).toBeAttached({ timeout: 90000 });
    expect(await page.evaluate(() => localStorage.getItem("rf:v2:demo:resumeforge_typst_source"))).toBe(base);
    expect(writes).toEqual([]);
    await preview.screenshot({ path: path.join(artifacts, `${viewport.name}-rejected.png`), style: "header { visibility: hidden !important; }" });
    await page.evaluate(() => { localStorage.setItem("rf:v2:demo:resumeforge_typst_source", "changed elsewhere"); window.dispatchEvent(new Event("focus")); });
    await expect(page.getByText(/Preview unavailable: this proposal no longer matches/)).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("RF-33 keyboard review rejects a paraphrase and exports only the accepted suggestion in a one-page PDF", async ({ page }) => {
  const source = base.replace("#pagebreak()\n", "");
  const { preview, writes } = await prepare(page, source);
  const draft = () => page.evaluate(() => localStorage.getItem("rf:v2:demo:resumeforge_typst_source"));
  const master = () => page.evaluate(() => localStorage.getItem("rf:v2:demo:resumeforge_demo_master_facts"));
  const frozen = await master();
  expect(frozen).toBeTruthy();
  const apply = page.getByTestId("apply-patches-btn");
  await preview.getByRole("button", { name: "Review suggestion 2, pending" }).press("Enter");
  const card = page.getByTestId("patch-card-two");
  await expect(card).toBeFocused();
  await expect(card.getByText(patches[1].before, { exact: true })).toBeVisible();
  await expect(card.getByText(patches[1].after, { exact: true })).toBeVisible();
  const review = card.getByTestId("claim-review-two");
  await expect(review.getByText(/Needs review/i)).toBeVisible();
  await expect(review.getByText(deploymentExcerpt)).toBeVisible();
  await expect(card).not.toContainText("% evidence match");
  await expect(apply).toBeDisabled();
  expect(await draft()).toBe(source);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(card.getByRole("button", { name: "Accept suggestion 2" })).toBeFocused();
  await page.keyboard.press("Tab");
  const reject = card.getByRole("button", { name: "Reject suggestion 2" });
  await expect(reject).toBeFocused();
  mkdirSync(artifacts, { recursive: true });
  await card.screenshot({ path: path.join(artifacts, "claim-review.png"), style: "header { visibility: hidden !important; }" });
  await page.keyboard.press("Space");
  await expect(reject).toHaveAttribute("aria-pressed", "true");
  await expect(apply).toBeDisabled();
  expect(await draft()).toBe(source);

  await preview.getByRole("button", { name: "Review suggestion 1, pending" }).press("Enter");
  await expect(page.getByTestId("claim-review-one")).toContainText("Quoted wording");
  await page.getByTestId("accept-patch-one").press("Enter");
  await expect(apply).toBeEnabled();
  expect(await draft()).toBe(source);
  await apply.press("Enter");
  await expect(page.getByTestId("apply-success")).toBeVisible({ timeout: 30000 });
  expect(await draft()).toContain(source.replace(patches[0].before, patches[0].after));
  expect(await master()).toBe(frozen);
  expect(writes).toEqual([]);
  await page.getByTestId("open-variant-in-editor-btn").click();
  await expect(page).toHaveURL(/\/editor\?/);
  await page.getByTestId("export-dropdown-btn").first().click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("export-pdf-menu-item").click();
  const download = await downloadPromise;
  const pdfPath = await download.path();
  expect(pdfPath).toBeTruthy();

  const parser = new PDFParse({ data: await readFile(pdfPath!) });
  try {
    const result = await parser.getText();
    const text = result.text.replace(/\s+/g, " ");
    expect(result.total).toBe(1);
    expect(text).toContain(patches[0].after.slice(2));
    expect(text).toContain(patches[1].before.slice(2));
    expect(text).not.toContain(patches[1].after.slice(2));
  } finally {
    await parser.destroy();
  }
});
