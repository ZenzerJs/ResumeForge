import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const AXE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");

interface AxeViolation {
  id: string;
  impact: string | null;
  nodes: Array<{ html: string; target: string[] }>;
}

async function assertZeroAriaValidAttrValueViolations(page: Page, contextLabel: string) {
  const hasAxe = await page.evaluate(() => Boolean((window as unknown as { axe?: unknown }).axe));
  if (!hasAxe) {
    await page.addScriptTag({ path: AXE_PATH });
  }
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: { run: (opts: unknown) => Promise<{ violations: AxeViolation[] }> };
    }).axe;
    const result = await axe.run({
      runOnly: { type: "rule", values: ["aria-valid-attr-value"] },
    });
    return result.violations;
  });
  expect(
    violations,
    `Expected zero aria-valid-attr-value violations on ${contextLabel}, got: ${JSON.stringify(violations)}`
  ).toEqual([]);
}

async function assertTablistSemantics(page: Page, tablistSelector: string, label: string) {
  const result = await page.evaluate((selector) => {
    const tablist = document.querySelector(selector);
    if (!tablist) return { found: false, tabs: [] as Array<Record<string, unknown>> };
    const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]')).map((tab) => {
      const id = tab.getAttribute("id");
      const controls = tab.getAttribute("aria-controls");
      const selected = tab.getAttribute("aria-selected");
      const panel = controls ? document.getElementById(controls) : null;
      return {
        text: (tab.textContent || "").trim(),
        id,
        controls,
        selected,
        panelExists: Boolean(panel),
        panelRole: panel?.getAttribute("role") ?? null,
        panelLabelledBy: panel?.getAttribute("aria-labelledby") ?? null,
        panelMatchesTrigger: Boolean(id && panel && panel.getAttribute("aria-labelledby") === id),
      };
    });
    return { found: true, tabs };
  }, tablistSelector);

  expect(result.found, `Expected tablist ${tablistSelector} to exist on ${label}`).toBe(true);
  expect(result.tabs.length, `Expected tabs inside ${tablistSelector} on ${label}`).toBeGreaterThan(0);
  for (const tab of result.tabs) {
    expect(tab.id, `Tab "${tab.text}" on ${label} must have an id`).toBeTruthy();
    expect(tab.controls, `Tab "${tab.text}" on ${label} must have aria-controls`).toBeTruthy();
    expect(tab.panelExists, `Tab "${tab.text}" aria-controls="${tab.controls}" on ${label} must exist in DOM`).toBe(true);
    expect(tab.panelRole, `Controlled panel for "${tab.text}" on ${label} must have role="tabpanel"`).toBe("tabpanel");
    expect(tab.panelMatchesTrigger, `Controlled panel for "${tab.text}" on ${label} must have aria-labelledby="${tab.id}"`).toBe(true);
  }
}

test.describe("Shared Tabs primitive accessibility & keyboard navigation", () => {
  test("/editor: AI Assistant, Code/Visual mode, and Confirm Master dialog tabs", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/editor", { waitUntil: "domcontentloaded" });

    // Wait for editor input mode tablist
    const modeTablist = '[role="tablist"][aria-label="Editor input mode"]';
    await expect(page.locator(modeTablist)).toBeVisible({ timeout: 20_000 });
    await assertTablistSemantics(page, modeTablist, "/editor mode tablist");

    // Keyboard navigation on Editor input mode
    const visualTab = page.getByTestId("editor-mode-visual");
    const codeTab = page.getByTestId("editor-mode-code");
    await visualTab.click();
    await expect(visualTab).toHaveAttribute("aria-selected", "true");
    await visualTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(codeTab).toBeFocused();
    await expect(codeTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(visualTab).toBeFocused();
    await expect(visualTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(codeTab).toBeFocused();
    await expect(codeTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(visualTab).toBeFocused();

    // Open AI Assistant sidebar if collapsed
    const aiModeTabs = '[data-testid="ai-mode-tabs"]';
    if (!(await page.locator(aiModeTabs).isVisible())) {
      const toggleBtn = page.getByTestId("toggle-ai-sidebar-btn").first();
      if (await toggleBtn.isVisible()) {
        await toggleBtn.click();
      }
    }
    if (await page.locator(aiModeTabs).isVisible()) {
      await assertTablistSemantics(page, aiModeTabs, "/editor AI assistant");
      const chatTab = page.getByTestId("ai-tab-chat");
      const tailorTab = page.getByTestId("ai-tab-tailor");
      await chatTab.focus();
      await page.keyboard.press("ArrowRight");
      await expect(tailorTab).toBeFocused();
      await expect(tailorTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("ArrowLeft");
      await expect(chatTab).toBeFocused();
      await expect(chatTab).toHaveAttribute("aria-selected", "true");
    }

    await assertZeroAriaValidAttrValueViolations(page, "/editor with AI Assistant");

    // Open Confirm Master dialog if the button is available
    const saveMasterBtn = page.getByTestId("save-as-master-btn");
    if (await saveMasterBtn.isVisible() && (await saveMasterBtn.isEnabled())) {
      await saveMasterBtn.click();
      const masterTablist = '[role="tablist"][aria-label="Master freeze inspection views"]';
      await expect(page.locator(masterTablist)).toBeVisible({ timeout: 10_000 });
      await assertTablistSemantics(page, masterTablist, "confirm-master-dialog");
      await assertZeroAriaValidAttrValueViolations(page, "confirm-master-dialog");

      const factsTab = page.getByTestId("confirm-dialog-tab-facts");
      const diffTab = page.getByTestId("confirm-dialog-tab-diff");
      await factsTab.focus();
      await page.keyboard.press("ArrowRight");
      await expect(diffTab).toBeFocused();
      await expect(diffTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(factsTab).toBeFocused();
      await page.keyboard.press("Escape");
    }
  });

  test("/library: Evidence views tablist with sliding indicator", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const evidence = await request.post("/api/evidence", {
      data: {
        type: "experience",
        title: "Tabs accessibility evidence fixture",
        verifiedSummary: "Created for a keyboard navigation test.",
        status: "verified",
      },
    });
    expect(evidence.ok()).toBeTruthy();
    const evidenceId = (await evidence.json()).data.id as string;

    try {
      await page.goto("/library", { waitUntil: "domcontentloaded" });

      const tablist = '[role="tablist"][aria-label="Evidence views"]';
      await expect(page.locator(tablist)).toBeVisible({ timeout: 20_000 });
      await assertTablistSemantics(page, tablist, "/library");
      await assertZeroAriaValidAttrValueViolations(page, "/library");

      const libraryTab = page.locator(tablist).getByRole("tab", { name: /^Library/i });
      const reviewTab = page.locator(tablist).getByRole("tab", { name: /^Review Queue/i });
      await libraryTab.focus();
      await page.keyboard.press("ArrowRight");
      await expect(reviewTab).toBeFocused();
      await expect(reviewTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(libraryTab).toBeFocused();
      await expect(libraryTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("End");
      await expect(reviewTab).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(libraryTab).toBeFocused();
    } finally {
      await request.delete(`/api/evidence/${evidenceId}`);
    }
  });

  test("/practice: Practice workspace views tablist", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/practice", { waitUntil: "domcontentloaded" });

    const tablist = '[data-testid="practice-main-tabs"]';
    await expect(page.locator(tablist)).toBeVisible({ timeout: 20_000 });
    await assertTablistSemantics(page, tablist, "/practice");
    await assertZeroAriaValidAttrValueViolations(page, "/practice");

    const questionsTab = page.getByTestId("tab-technical-questions");
    const runnerTab = page.getByTestId("tab-code-runner");
    await questionsTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(runnerTab).toBeFocused();
    await expect(runnerTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(questionsTab).toBeFocused();
    await expect(questionsTab).toHaveAttribute("aria-selected", "true");
  });

  test("/tracker: Display mode tablist and Apply Prep Sheet modal tabs", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const job = await request.post("/api/jobs", {
      data: {
        company: "Acme Cloud",
        roleTitle: "Tabs accessibility job fixture",
        rawDescription: "Build TypeScript services and test keyboard navigation.",
        source: "pasted",
        personal: true,
      },
    });
    expect(job.ok()).toBeTruthy();
    const jobId = (await job.json()).data.id as string;

    try {
      await page.goto("/tracker", { waitUntil: "domcontentloaded" });

      const tablist = '[role="tablist"][aria-label="Tracker display mode"]';
      await expect(page.locator(tablist)).toBeVisible({ timeout: 20_000 });
      await assertTablistSemantics(page, tablist, "/tracker");
      await assertZeroAriaValidAttrValueViolations(page, "/tracker");

      const splitTab = page.getByTestId("tracker-view-split");
      const kanbanTab = page.getByTestId("tracker-view-kanban");
      await splitTab.focus();
      await page.keyboard.press("ArrowRight");
      await expect(kanbanTab).toBeFocused();
      await expect(kanbanTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(splitTab).toBeFocused();
      await expect(splitTab).toHaveAttribute("aria-selected", "true");

      // Open Apply Prep Sheet modal from the selected job detail pane
      await page.getByTestId(`tracker-job-card-${jobId}`).click();
      const prepBtn = page.getByTestId("open-prep-sheet-btn");
      await expect(prepBtn).toBeVisible({ timeout: 10_000 });
      await prepBtn.click();
      const prepTablist = '[role="tablist"][aria-label="Prep sheet sections"]';
      await expect(page.locator(prepTablist)).toBeVisible({ timeout: 10_000 });
      await assertTablistSemantics(page, prepTablist, "apply-prep-sheet-modal");
      await assertZeroAriaValidAttrValueViolations(page, "apply-prep-sheet-modal");

      const firstTab = page.getByTestId("tab-oa-mock");
      const secondTab = page.getByTestId("tab-star-stories");
      const lastTab = page.getByTestId("tab-cover-letter");
      await firstTab.focus();
      await page.keyboard.press("ArrowRight");
      await expect(secondTab).toBeFocused();
      await expect(secondTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("End");
      await expect(lastTab).toBeFocused();
      await expect(lastTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(firstTab).toBeFocused();
      await page.keyboard.press("Escape");
    } finally {
      await request.delete(`/api/jobs/${jobId}`);
    }
  });

  test("/tailor: Review details secondary tablist skips disabled Preview tab", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/tailor?tab=3-pane", { waitUntil: "domcontentloaded" });

    const secondaryTablist = '[role="tablist"][aria-label="Review details"]';
    await expect(page.locator(secondaryTablist)).toBeVisible({ timeout: 20_000 });
    await assertTablistSemantics(page, secondaryTablist, "/tailor secondary review details");
    await assertZeroAriaValidAttrValueViolations(page, "/tailor?tab=3-pane");

    const previewTab = page.getByTestId("workspace-secondary-preview-tab");
    const atsTab = page.getByTestId("workspace-secondary-ats-tab");
    const jobTab = page.getByTestId("workspace-secondary-job-tab");

    await atsTab.focus();
    await expect(atsTab).toBeFocused();

    // When Preview is disabled, ArrowRight goes to Job Details, and ArrowRight again wraps to ATS (skipping disabled Preview)
    if (await previewTab.isDisabled()) {
      await page.keyboard.press("ArrowRight");
      await expect(jobTab).toBeFocused();
      await expect(jobTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("ArrowRight");
      await expect(atsTab).toBeFocused();
      await expect(atsTab).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Home");
      await expect(atsTab).toBeFocused();
      await page.keyboard.press("End");
      await expect(jobTab).toBeFocused();
    } else {
      await page.keyboard.press("ArrowRight");
      await expect(jobTab).toBeFocused();
      await page.keyboard.press("Home");
      await expect(previewTab).toBeFocused();
    }
  });
});
