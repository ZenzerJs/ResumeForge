import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LoadingRegion } from "@/components/design-system/loading-region";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { EditorWorkspaceSkeleton } from "@/components/editor/editor-workspace-skeleton";
import { ProductProofCard } from "@/components/landing/product-proof-card";

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function findRolelessDivsWithAriaLabel(html: string): string[] {
  const divTags = html.match(/<div\b[^>]*>/g) ?? [];
  return divTags.filter(
    (tag) => /\baria-label=/.test(tag) && !/\brole=/.test(tag),
  );
}

describe("LoadingRegion and semantic metric accessibility", () => {
  it("LoadingRegion sets aria-busy without aria-label, announces via role=status, and hides decorative children", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        LoadingRegion,
        { label: "Loading section", "data-testid": "sample-loading" } as React.ComponentProps<typeof LoadingRegion> & { "data-testid": string },
        React.createElement("p", null, "Decorative skeleton text"),
      ),
    );

    expect(findRolelessDivsWithAriaLabel(html)).toEqual([]);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-testid="sample-loading"');
    expect(html).toContain('<span role="status" class="sr-only">Loading section</span>');
    expect(html).toContain('<div aria-hidden="true" class="contents"><p>Decorative skeleton text</p></div>');
  });

  it("PageSkeleton ShellFrame variants use LoadingRegion with one status message and keep data-testid=page-skeleton", () => {
    for (const variant of ["default", "tailor", "library"] as const) {
      const html = renderToStaticMarkup(React.createElement(PageSkeleton, { variant }));

      expect(findRolelessDivsWithAriaLabel(html)).toEqual([]);
      expect(html).toContain('data-testid="page-skeleton"');
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain('<span role="status" class="sr-only">Loading page</span>');
      expect(html.match(/role="status"/g)?.length).toBe(1);
    }
  });

  it("EditorWorkspaceSkeleton announces once when standalone, supports custom label, and omits duplicate live region when announce=false", () => {
    const standaloneHtml = renderToStaticMarkup(
      React.createElement(EditorWorkspaceSkeleton),
    );
    expect(findRolelessDivsWithAriaLabel(standaloneHtml)).toEqual([]);
    expect(standaloneHtml).toContain('data-testid="editor-workspace-skeleton"');
    expect(standaloneHtml).toContain('aria-busy="true"');
    expect(standaloneHtml).toContain(
      '<span role="status" class="sr-only">Loading editor workspace</span>',
    );
    expect(standaloneHtml.match(/role="status"/g)?.length).toBe(1);

    const customLabelHtml = renderToStaticMarkup(
      React.createElement(EditorWorkspaceSkeleton, { label: "Loading resume" }),
    );
    expect(customLabelHtml).toContain(
      '<span role="status" class="sr-only">Loading resume</span>',
    );

    const nestedHtml = renderToStaticMarkup(
      React.createElement(
        LoadingRegion,
        { label: "Loading document" },
        React.createElement(EditorWorkspaceSkeleton, {
          showNav: false,
          announce: false,
        }),
      ),
    );
    expect(findRolelessDivsWithAriaLabel(nestedHtml)).toEqual([]);
    expect(nestedHtml).toContain(
      '<span role="status" class="sr-only">Loading document</span>',
    );
    expect(nestedHtml.match(/role="status"/g)?.length).toBe(1);
    expect(nestedHtml.match(/aria-busy="true"/g)?.length).toBe(1);
  });

  it("EditorWorkspace document loading overlay uses LoadingRegion and passes announce={false} to EditorWorkspaceSkeleton", () => {
    const src = readProjectFile("src/components/editor/editor-workspace.tsx");
    const loadingIdx = src.indexOf('data-testid="editor-loading-state"');
    expect(loadingIdx).toBeGreaterThan(-1);
    const block = src.slice(Math.max(0, loadingIdx - 80), loadingIdx + 350);

    expect(block).toContain("<LoadingRegion");
    expect(block).toContain('label="Loading document"');
    expect(block).toContain("announce={false}");
    expect(block).not.toContain('aria-label="Loading document"');
  });

  it("JobDetailPane required-skill coverage badge exposes role=meter with min, max, now, and aria-label", () => {
    const src = readProjectFile("src/components/tracker/job-detail-pane.tsx");
    const coverageIdx = src.indexOf('data-testid="tracker-required-evidence-coverage"');
    expect(coverageIdx).toBeGreaterThan(-1);
    const block = src.slice(coverageIdx, coverageIdx + 650);

    expect(block).toContain('role="meter"');
    expect(block).toContain("aria-valuemin={0}");
    expect(block).toContain("aria-valuemax={100}");
    expect(block).toContain("aria-valuenow={requiredCoveragePercent}");
    expect(block).toContain("aria-label={`Required-skill coverage:");
  });

  it("ProductProofCard exposes role=meter for ATS score ring and semantic ul/li with sr-only Matched/Gap prefixes", () => {
    const html = renderToStaticMarkup(React.createElement(ProductProofCard));

    expect(findRolelessDivsWithAriaLabel(html)).toEqual([]);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-valuenow="86"');
    expect(html).toContain('aria-label="ATS match score 86"');

    expect(html).toContain('<ul class="flex flex-wrap gap-1.5" aria-label="Matched and gap keywords">');
    expect(html).toContain('<span class="sr-only">Matched: </span><span>Go</span>');
    expect(html).toContain('<span class="sr-only">Gap: </span><span>Terraform</span>');
    expect(html.match(/<li\b/g)?.length).toBe(6);
  });
});
