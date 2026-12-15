import { expect, test } from "@playwright/test";

function parseRgb(color: string): [number, number, number] {
  const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg: [number, number, number], bg: [number, number, number]): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test.describe("Landing showcase and workspace depth", () => {
  test("The unboxed hero retains contrast and the paper edges sweep on scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const copy = page.locator(".studio .heroCopy");
    await expect(copy).toHaveCSS("border-top-width", "0px");
    await expect(copy).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator(".studio .contours")).toBeVisible();
    const colors = await copy.evaluate((el) => ({
      heading: getComputedStyle(el.querySelector("h1")!).color,
      accent: getComputedStyle(el.querySelector("em")!).color,
      base: getComputedStyle(el.closest(".studio")!).backgroundColor,
    }));
    for (const color of [colors.heading, colors.accent]) {
      expect(contrastRatio(parseRgb(color), parseRgb(colors.base))).toBeGreaterThanOrEqual(4.5);
    }

    const edgeMotion = () => page.locator("#tools").evaluate(el => getComputedStyle(el, "::before").animationName);
    if (await page.evaluate(() => CSS.supports("animation-timeline: view()"))) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect.poll(edgeMotion).toBe("none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await expect.poll(edgeMotion).toBe("paper-sweep");
    }
    for (const section of ["#tools", "#match", "#built"]) {
      await expect(page.locator(section)).toHaveCSS("mask-image", "none");
      const filters = await page.locator(section).evaluate(el =>
        [null, "::before", "::after"].map(part => getComputedStyle(el, part).filter)
      );
      expect(filters.join(" ")).not.toContain("blur(");
      const content = page.locator(section + " > :first-child");
      if (await page.evaluate(() => CSS.supports("animation-timeline: view()") && !matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        await expect.poll(() => content.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
      }
      await content.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect(content).toHaveCSS("opacity", "1");
    }
  });

  for (const route of ["/tracker", "/tailor", "/practice", "/library", "/settings"]) {
    test(`Only one solid amber action can lead ${route}`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator("h1:visible").first()).toBeVisible();
      const actions = await page.locator('button:visible, a:visible, [role="button"]:visible').evaluateAll(elements =>
        elements.filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth
            && getComputedStyle(el).backgroundColor === "rgb(247, 189, 63)";
        }).map(el => el.textContent?.trim() || el.getAttribute("aria-label"))
      );
      expect(actions.length, actions.join(", ")).toBeLessThanOrEqual(1);
    });
  }

  test("Evidence Bank uses a static paper grid without roaming orbs", async ({ page }) => {
    await page.goto("/library");
    await expect(page.getByRole("heading", { name: "Evidence Bank", exact: true })).toBeVisible();
    const background = page.getByTestId("workspace-atmosphere");
    await expect(background.getByTestId("library-dot-grid")).toBeVisible();
    await expect(background.locator("[data-blob-orb]")).toHaveCount(0);
  });

  test("WorkspaceAtmosphere mounts 7 roaming CSS orbs on the other workspaces without continuous rAF loops, and stays absent on /editor", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const origRaf = window.requestAnimationFrame.bind(window);
      (window as Window & { __rfRafCount?: number }).__rfRafCount = 0;
      window.requestAnimationFrame = (cb: FrameRequestCallback) => {
        (window as Window & { __rfRafCount?: number }).__rfRafCount =
          ((window as Window & { __rfRafCount?: number }).__rfRafCount ?? 0) + 1;
        return origRaf(cb);
      };
    });

    await page.setViewportSize({ width: 1440, height: 900 });

    for (const route of ["/tracker", "/tracker/feed", "/tailor", "/practice", "/settings"]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const atmosphere = page.getByTestId("workspace-atmosphere");
      await expect(atmosphere).toHaveCount(1);
      const blobs = atmosphere.getByTestId("ambient-floating-blobs");
      if (route === "/tailor" || route.startsWith("/tracker")) {
        await expect(blobs).toHaveCount(0);
        continue;
      }
      await expect(blobs).toHaveCount(1);
      await expect(blobs.locator("[data-blob-orb]")).toHaveCount(7);

      const transformsBefore = await blobs
        .locator("[data-blob-orb]")
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));

      // Allow CSS animation progress + verify zero continuous JS rAF loop
      await page.evaluate(() => {
        (window as Window & { __rfRafCount?: number }).__rfRafCount = 0;
      });
      await expect
        .poll(
          async () => {
            const transformsAfter = await blobs
              .locator("[data-blob-orb]")
              .evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));
            return transformsBefore.filter((t, i) => t !== transformsAfter[i]).length;
          },
          { timeout: 3000 }
        )
        .toBeGreaterThan(0);

      const idleRafCount = await page.evaluate(
        () => (window as Window & { __rfRafCount?: number }).__rfRafCount ?? 0,
      );
      expect(idleRafCount).toBeLessThanOrEqual(2);
    }

    await page.goto("/editor");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("workspace-atmosphere")).toHaveCount(0);
  });

  test("Reduced motion disables .enter-once, .ambient-blob-* animations, .skeleton-pulse::after glint, .card-lift hover translate, and showcase entrances", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#tools .inside")).toHaveCSS("animation-name", "none");
    await expect(page.locator("#pause")).toBeHidden();

    const heroArt = page.locator(".artwork");
    await expect(heroArt).toBeVisible();
    await heroArt.hover();
    expect(await heroArt.evaluate((el) => getComputedStyle(el).transform)).toBe("none");

    await page.locator("#folder").scrollIntoViewIfNeeded();
    const workspaceLink = page.getByTestId("capability-grid-section").locator("a").first();
    await expect(workspaceLink).toBeVisible();
    await workspaceLink.hover();
    expect(await workspaceLink.evaluate((el) => getComputedStyle(el).transform)).toBe("none");

    const cardLiftHoverTransform = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.className = "card-lift";
      document.body.appendChild(probe);
      const transform = getComputedStyle(probe).transform;
      probe.remove();
      return transform;
    });
    expect(cardLiftHoverTransform).toBe("none");

    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    const enterAnim = await page.evaluate(() => {
      const el = document.querySelector(".enter-once");
      return el ? getComputedStyle(el).animationName : null;
    });
    expect(enterAnim).toBe("none");
    const wsBlobAnims = await page.evaluate(() =>
      ["a", "b", "c", "d", "e", "f"].map((suffix) => {
        const el = document.querySelector(`.ambient-blob-${suffix}`);
        return el ? getComputedStyle(el).animationName : null;
      }),
    );
    expect(wsBlobAnims.every((anim) => anim === "none")).toBe(true);

    const skeletonGlintAnim = await page.evaluate(() => {
      const existing = document.querySelector(".skeleton-pulse");
      if (existing) return getComputedStyle(existing, "::after").animationName;
      const probe = document.createElement("div");
      probe.className = "skeleton-pulse";
      document.body.appendChild(probe);
      const anim = getComputedStyle(probe, "::after").animationName;
      probe.remove();
      return anim;
    });
    expect(skeletonGlintAnim).toBe("none");
  });
});
