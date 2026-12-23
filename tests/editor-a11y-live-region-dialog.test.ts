import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { EditorStatusBanner } from "@/components/editor/editor-status-banner";

const repoRoot = path.resolve(import.meta.dirname, "..");

describe("EditorStatusBanner accessibility semantics (WCAG 2.2 SC 4.1.3)", () => {
  const Banner = EditorStatusBanner as React.ComponentType<
    Omit<React.ComponentProps<typeof EditorStatusBanner>, "children">
  >;

  it("renders error variant with role=alert, aria-live=assertive, and aria-atomic=true (ARIA19)", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Banner,
        {
          variant: "error",
          "data-testid": "editor-error-state",
          icon: React.createElement("svg", { "data-icon": "alert" }),
          action: React.createElement("button", { type: "button" }, "Dismiss Error"),
        },
        "Failed to load document"
      )
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('aria-atomic="true"');
    expect(html).toContain('data-testid="editor-error-state"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("Failed to load document");
    expect(html).toContain("Dismiss Error");
  });

  it.each(["info", "warning", "success"] as const)(
    "renders %s variant with role=status, aria-live=polite, and aria-atomic=true (ARIA22)",
    (variant) => {
      const html = renderToStaticMarkup(
        React.createElement(
          Banner,
          {
            variant,
            "data-testid": `banner-${variant}`,
            icon: React.createElement("svg", { "data-icon": variant }),
          },
          `Status message for ${variant}`
        )
      );

      expect(html).toContain('role="status"');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain('aria-atomic="true"');
      expect(html).toContain(`data-testid="banner-${variant}"`);
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(`Status message for ${variant}`);
    }
  );
});

describe("EditorWorkspace persistent live regions and banner migration", () => {
  const workspaceSrc = fs.readFileSync(
    path.join(repoRoot, "src", "components", "editor", "editor-workspace.tsx"),
    "utf8"
  );

  it("mounts persistent assertive and polite live-region containers unconditionally", () => {
    expect(workspaceSrc).toContain('data-testid="editor-live-region-assertive"');
    expect(workspaceSrc).toContain('aria-live="assertive"');
    expect(workspaceSrc).toContain('data-testid="editor-live-region-polite"');
    expect(workspaceSrc).toContain('aria-live="polite"');
  });

  it("routes all six editor notifications through EditorStatusBanner with preserved test IDs", () => {
    const expectedBanners = [
      { testId: "editor-error-state", variant: "error" },
      { testId: "pdf-conversion-fallback-banner", variant: "warning" },
      { testId: "pdf-conversion-ai-banner", variant: "success" },
      { testId: "undo-overwrite-banner", variant: "warning" },
      { testId: "undo-success-banner", variant: "success" },
      { testId: "evidence-extract-toast", variant: "info" },
    ];

    for (const { testId, variant } of expectedBanners) {
      const pattern = new RegExp(
        `<EditorStatusBanner[\\s\\S]{0,240}?variant="${variant}"[\\s\\S]{0,240}?data-testid="${testId}"`
      );
      expect(workspaceSrc).toMatch(pattern);
    }
  });
});

describe("PreviewPanel Radix Dialog full-screen modal semantics (WCAG 2.2 SC 2.4.3 & 4.1.2)", () => {
  const previewSrc = fs.readFileSync(
    path.join(repoRoot, "src", "components", "editor", "preview-panel.tsx"),
    "utf8"
  );

  it("uses shared Radix Dialog primitives with visually hidden DialogTitle and hideCloseButton", () => {
    expect(previewSrc).toContain('from "@/components/ui/dialog"');
    expect(previewSrc).toContain("<Dialog open={focused} onOpenChange={handleFocusedChange}>");
    expect(previewSrc).toContain("hideCloseButton");
    expect(previewSrc).toContain('aria-modal="true"');
    expect(previewSrc).toContain('<DialogTitle className="sr-only">Full-screen resume preview</DialogTitle>');
  });

  it("removes the manual window Escape keydown listener", () => {
    expect(previewSrc).not.toContain('window.addEventListener("keydown", exit)');
    expect(previewSrc).not.toContain('event.key === "Escape"');
  });

  it("rebinds ResizeObserver and IntersectionObserver when focused toggles", () => {
    expect(previewSrc).toContain("[svg, sanitizedSvg, measurement, showGrade, v2, focused]");
    expect(previewSrc).toContain("[v2, measurement, source, focused]");
    expect(previewSrc).toContain("[measureToolbarFit, focused]");
  });
});
