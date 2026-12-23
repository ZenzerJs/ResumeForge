import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { ScrollableRegion } from "@/components/ui/scrollable-region";
import { ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";

describe("ScrollableRegion primitive", () => {
  it("renders a focusable div region with aria-label and focus-visible styling by default", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ScrollableRegion,
        { "aria-label": "Test case output", className: "p-3" },
        "Output content"
      )
    );

    expect(html).toContain("<div");
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Test case output"');
    expect(html).toContain("overflow-y-auto");
    expect(html).toContain("focus-visible:outline-ring");
    expect(html).toContain("Output content");
  });

  it("supports polymorphic pre rendering and aria-labelledby", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ScrollableRegion,
        {
          as: "pre",
          "aria-labelledby": "console-heading",
          "data-testid": "dsa-stdout-output",
        },
        "line 1\nline 2"
      )
    );

    expect(html).toContain("<pre");
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-labelledby="console-heading"');
    expect(html).toContain('data-testid="dsa-stdout-output"');
    expect(html).toContain("line 1\nline 2");
  });
});

describe("ResizablePanel collapsed adapter", () => {
  it("overrides inline overflow to hidden when collapsed is true", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ResizablePanelGroup,
        { orientation: "horizontal" },
        React.createElement(
          ResizablePanel,
          { id: "panel-main", defaultSize: "80%" },
          "Main"
        ),
        React.createElement(
          ResizablePanel,
          {
            id: "panel-ai",
            defaultSize: "20%",
            collapsible: true,
            collapsed: true,
            style: { overflow: "auto", opacity: 0.9 },
          },
          "AI"
        )
      )
    );

    expect(html).toContain('id="panel-ai"');
    expect(html).toContain("overflow:hidden");
    expect(html).toContain("opacity:0.9");
  });
});
