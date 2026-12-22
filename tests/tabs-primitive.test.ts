import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

function extractMatches(html: string, regex: RegExp): string[] {
  return Array.from(html.matchAll(regex), (m) => m[1] ?? "");
}

describe("Shared accessible Tabs primitive", () => {
  it("generates matching id, aria-controls, and aria-labelledby for active and inactive panels", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Tabs,
        { value: "alpha" },
        React.createElement(
          TabsList,
          { "aria-label": "Demo tabs" },
          React.createElement(TabsTrigger, { value: "alpha" }, "Alpha"),
          React.createElement(TabsTrigger, { value: "beta" }, "Beta"),
          React.createElement(TabsTrigger, { value: "gamma", disabled: true }, "Gamma")
        ),
        React.createElement(TabsContent, { value: "alpha" }, React.createElement("p", null, "Alpha body")),
        React.createElement(TabsContent, { value: "beta" }, React.createElement("p", null, "Beta body")),
        React.createElement(TabsContent, { value: "gamma" }, React.createElement("p", null, "Gamma body"))
      )
    );

    const ariaControls = extractMatches(html, /aria-controls="([^"]+)"/g);
    const panelIds = extractMatches(html, /role="tabpanel"[^>]*id="([^"]+)"/g);
    const triggerIds = extractMatches(html, /role="tab"[^>]*id="([^"]+)"/g);
    const labelledBy = extractMatches(html, /role="tabpanel"[^>]*aria-labelledby="([^"]+)"/g);

    expect(ariaControls).toHaveLength(3);
    expect(panelIds).toEqual(ariaControls);
    expect(triggerIds).toHaveLength(3);
    expect(labelledBy).toEqual(triggerIds);

    // Active child mounts; inactive children do not mount, yet inactive tabpanel host nodes stay in DOM with hidden
    expect(html).toContain("Alpha body");
    expect(html).not.toContain("Beta body");
    expect(html).not.toContain("Gamma body");
    expect(html).toContain("data-[state=inactive]:hidden");
    expect(html.match(/role="tabpanel"/g)).toHaveLength(3);
    expect(html.match(/hidden=""/g)).toHaveLength(2);
  });

  it("produces collision-free IDs across multiple Tabs instances", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        "div",
        null,
        React.createElement(
          Tabs,
          { value: "one" },
          React.createElement(TabsList, { "aria-label": "First" }, React.createElement(TabsTrigger, { value: "one" }, "One")),
          React.createElement(TabsContent, { value: "one" }, "First content")
        ),
        React.createElement(
          Tabs,
          { value: "one" },
          React.createElement(TabsList, { "aria-label": "Second" }, React.createElement(TabsTrigger, { value: "one" }, "One")),
          React.createElement(TabsContent, { value: "one" }, "Second content")
        )
      )
    );

    const triggerIds = extractMatches(html, /role="tab"[^>]*id="([^"]+)"/g);
    const panelIds = extractMatches(html, /role="tabpanel"[^>]*id="([^"]+)"/g);
    expect(triggerIds).toHaveLength(2);
    expect(new Set(triggerIds).size).toBe(2);
    expect(panelIds).toHaveLength(2);
    expect(new Set(panelIds).size).toBe(2);
  });

  it("supports forceMount while keeping data-state=inactive and hidden utility class", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Tabs,
        { value: "first" },
        React.createElement(
          TabsList,
          { "aria-label": "Forced" },
          React.createElement(TabsTrigger, { value: "first" }, "First"),
          React.createElement(TabsTrigger, { value: "second" }, "Second")
        ),
        React.createElement(TabsContent, { value: "first" }, "First content"),
        React.createElement(TabsContent, { value: "second", forceMount: true }, "Background content")
      )
    );

    expect(html).toContain("First content");
    expect(html).toContain("Background content");
    expect(html).toContain('data-state="inactive"');
    expect(html).toContain("data-[state=inactive]:hidden");
  });
});
