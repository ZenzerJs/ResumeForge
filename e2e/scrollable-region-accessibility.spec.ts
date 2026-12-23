import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const AXE_PATH = path.join(process.cwd(), "node_modules/axe-core/axe.min.js");

interface AxeViolation {
  id: string;
  impact: string | null;
  nodes: Array<{ html: string; target: string[] }>;
}

async function assertZeroScrollableRegionViolations(page: Page, contextLabel: string) {
  const hasAxe = await page.evaluate(() => Boolean((window as unknown as { axe?: unknown }).axe));
  if (!hasAxe) {
    await page.addScriptTag({ path: AXE_PATH });
  }
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: { run: (opts: unknown) => Promise<{ violations: AxeViolation[] }> };
    }).axe;
    const result = await axe.run({
      runOnly: { type: "rule", values: ["scrollable-region-focusable"] },
    });
    return result.violations;
  });
  expect(
    violations,
    `Expected zero scrollable-region-focusable violations on ${contextLabel}, got: ${JSON.stringify(violations)}`
  ).toEqual([]);
}

test.describe("ScrollableRegion & base panel accessibility (WCAG 2.2 SC 2.1.1)", () => {
  test("/editor at 1280x800: collapsed AI panel, Typst Source .cm-scroller, and expanded AI panel", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/editor", { waitUntil: "domcontentloaded" });

    // Wait for desktop resizable workspace and editor mode tabs
    await expect(page.getByTestId("editor-mode-visual")).toBeVisible({ timeout: 20_000 });
    const panelAi = page.locator("#panel-ai");
    await expect(panelAi).toBeAttached({ timeout: 20_000 });

    // 1. Default Visual mode with AI sidebar collapsed
    const collapsedState = await panelAi.evaluate((el) => {
      const innerWrapper = el.firstElementChild as HTMLElement | null;
      const portalSlot = innerWrapper?.firstElementChild as HTMLElement | null;
      return {
        innerOverflow: innerWrapper ? getComputedStyle(innerWrapper).overflow : null,
        portalInert: portalSlot ? portalSlot.hasAttribute("inert") : false,
        portalAriaHidden: portalSlot ? portalSlot.getAttribute("aria-hidden") : null,
      };
    });
    expect(collapsedState.innerOverflow).toBe("hidden");
    expect(collapsedState.portalInert).toBe(true);
    expect(collapsedState.portalAriaHidden).toBe("true");

    await assertZeroScrollableRegionViolations(page, "/editor Visual mode (AI collapsed)");

    // Ensure collapsed AI controls cannot be focused
    const focusedInsideAi = await page.evaluate(() => {
      const aiPanel = document.getElementById("panel-ai");
      const candidate = aiPanel?.querySelector<HTMLElement>("button, textarea, input");
      if (!candidate) return false;
      candidate.focus();
      return Boolean(aiPanel?.contains(document.activeElement));
    });
    expect(focusedInsideAi).toBe(false);

    // 2. Typst Source mode: .cm-scroller is keyboard-focusable, labeled, visible focus ring, and scrollable
    await page.getByTestId("editor-mode-code").click();
    const scroller = page.locator(".cm-scroller");
    await expect(scroller).toBeVisible({ timeout: 15_000 });

    await expect(scroller).toHaveAttribute("tabindex", "0");
    await expect(scroller).toHaveAttribute("role", "region");
    await expect(scroller).toHaveAttribute("aria-label", "Typst source code viewport");

    await assertZeroScrollableRegionViolations(page, "/editor Typst Source mode (AI collapsed)");

    // Ensure there is enough content in the editor to overflow vertically
    const needsMoreLines = await scroller.evaluate(
      (el) => el.scrollHeight <= el.clientHeight + 20
    );
    if (needsMoreLines) {
      const cmContent = page.locator(".cm-content");
      await cmContent.click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.insertText("\n".repeat(40) + "// end of long resume");
    }

    // Tab from the toolbar into .cm-scroller
    const reviewMarkerBtn = page.getByTestId("add-review-marker-btn");
    await reviewMarkerBtn.focus();
    let reachedScroller = false;
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const isScrollerFocused = await scroller.evaluate(
        (el) => document.activeElement === el
      );
      if (isScrollerFocused) {
        reachedScroller = true;
        break;
      }
    }
    expect(reachedScroller, "Expected Tab navigation to reach .cm-scroller").toBe(true);

    const scrollerFocusStyle = await scroller.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        outlineOffset: style.outlineOffset,
      };
    });
    expect(scrollerFocusStyle.outlineStyle).not.toBe("none");
    expect(scrollerFocusStyle.outlineWidth).not.toBe("0px");
    expect(scrollerFocusStyle.outlineOffset).toBe("-2px");

    // Keyboard scroll .cm-scroller with PageDown / ArrowDown
    await scroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.keyboard.press("PageDown");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => scroller.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);

    // Move focus into .cm-content via Tab and verify it remains editable
    await page.keyboard.press("Tab");
    const isContentFocused = await page
      .locator(".cm-content")
      .evaluate((el) => document.activeElement === el || el.contains(document.activeElement));
    expect(isContentFocused, "Expected Tab from .cm-scroller to reach .cm-content").toBe(true);

    // 3. Expand AI sidebar, verify zero violations, and confirm state preservation across collapse/expand
    const expandAiBtn = page.getByTestId("expand-ai-sidebar-btn");
    await expect(expandAiBtn).toBeVisible();
    await expandAiBtn.click();

    await expect(page.getByTestId("ai-mode-tabs")).toBeVisible({ timeout: 10_000 });
    await assertZeroScrollableRegionViolations(page, "/editor Typst Source mode (AI expanded)");

    const aiTextarea = panelAi.locator("textarea").first();
    if (await aiTextarea.isVisible()) {
      const draftNote = "Keep leadership metrics concise";
      await aiTextarea.fill(draftNote);

      // Collapse and re-expand AI sidebar
      await page.getByTestId("toggle-ai-sidebar-btn").click();
      await expect
        .poll(async () =>
          panelAi.evaluate((el) => {
            const portalSlot = el.firstElementChild?.firstElementChild as HTMLElement | null;
            return portalSlot?.hasAttribute("inert") ?? false;
          })
        )
        .toBe(true);

      await page.getByTestId("expand-ai-sidebar-btn").click();
      await expect(aiTextarea).toBeVisible({ timeout: 10_000 });
      await expect(aiTextarea).toHaveValue(draftNote);
    }
  });

  test("/practice at 1280x800: keyboard-focusable test output and console stdout regions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/practice?tab=runner", { waitUntil: "domcontentloaded" });

    const codeEditor = page.getByTestId("dsa-code-editor");
    await expect(codeEditor).toBeVisible({ timeout: 20_000 });

    // Produce multi-line stdout so both the test output region and console stdout overflow
    await codeEditor.fill(`function twoSum(nums, target) {
  for (let i = 0; i < 24; i++) {
    console.log("trace line " + i + " target=" + target);
  }
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (seen.has(diff)) return [seen.get(diff), i];
    seen.set(nums[i], i);
  }
  return [];
}`);
    await page.getByTestId("dsa-run-btn").click();

    const stdoutRegion = page.getByTestId("dsa-stdout-output");
    await expect(stdoutRegion).toContainText("trace line 23", { timeout: 15_000 });

    const testOutputRegion = page.getByTestId("dsa-test-output-region");
    await expect(testOutputRegion).toBeVisible();
    await expect(testOutputRegion).toHaveAttribute("role", "region");
    await expect(testOutputRegion).toHaveAttribute("aria-label", "Test case output");
    await expect(testOutputRegion).toHaveAttribute("tabindex", "0");

    await expect(stdoutRegion).toHaveAttribute("role", "region");
    await expect(stdoutRegion).toHaveAttribute("aria-label", "Console output");
    await expect(stdoutRegion).toHaveAttribute("tabindex", "0");

    await assertZeroScrollableRegionViolations(page, "/practice Code Runner with overflowing logs");

    // Tab from the last test case button into Test case output, then Console output
    const testCaseTabs = page.locator('[data-testid^="dsa-test-case-tab-"]');
    const lastTabCount = await testCaseTabs.count();
    await testCaseTabs.nth(lastTabCount - 1).focus();

    await page.keyboard.press("Tab");
    await expect(testOutputRegion).toBeFocused();
    const testOutputOutline = await testOutputRegion.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        outlineOffset: style.outlineOffset,
      };
    });
    expect(testOutputOutline.outlineStyle).not.toBe("none");
    expect(testOutputOutline.outlineWidth).not.toBe("0px");
    expect(testOutputOutline.outlineOffset).toBe("-2px");

    const testOutputCanScroll = await testOutputRegion.evaluate(
      (el) => el.scrollHeight > el.clientHeight
    );
    if (testOutputCanScroll) {
      await testOutputRegion.evaluate((el) => {
        el.scrollTop = 0;
      });
      await page.keyboard.press("PageDown");
      await page.keyboard.press("ArrowDown");
      await expect
        .poll(async () => testOutputRegion.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
    }

    await page.keyboard.press("Tab");
    await expect(stdoutRegion).toBeFocused();
    const stdoutOutline = await stdoutRegion.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        outlineOffset: style.outlineOffset,
      };
    });
    expect(stdoutOutline.outlineStyle).not.toBe("none");
    expect(stdoutOutline.outlineWidth).not.toBe("0px");
    expect(stdoutOutline.outlineOffset).toBe("-2px");

    const stdoutCanScroll = await stdoutRegion.evaluate(
      (el) => el.scrollHeight > el.clientHeight
    );
    expect(stdoutCanScroll, "Expected console stdout box to overflow vertically").toBe(true);

    await stdoutRegion.evaluate((el) => {
      el.scrollTop = 0;
    });
    await page.keyboard.press("PageDown");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => stdoutRegion.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
  });
});
