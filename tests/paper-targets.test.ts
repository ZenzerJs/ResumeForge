import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import {
  layoutPaperTargets,
  paperEditControls,
  paperTargets,
  type PaperTargetBand,
} from "@/lib/editor/paper-targets";
import { exampleSource } from "@/lib/editor/examples";
import {
  buildResumeDocument,
  renderResumeDocument,
} from "@/lib/typst/resume-document";

const line = (text: string, top: number, page = 0) => ({
  text,
  top,
  page,
  height: 1.2,
  left: 8,
  width: 25,
});

describe("paper navigation", () => {
  it("keeps wrapped lines, entry order and page offsets", () => {
    const targets = paperTargets(exampleSource("education"), [
      line("Maya Chen", 7),
      line("EDUCATION", 19),
      line("B.S. in Computer Science", 22),
      line("PROJECTS", 35),
      line("Campus Course Planner", 38),
      line("Built a planner", 42),
      line("Neighborhood Tree Map", 52),
      line("More details", 8, 1),
      line("SKILLS", 17, 1),
      line("Languages", 20, 1),
      line("Tools", 24, 1),
    ]);
    expect(targets.map((t) => t.field)).toEqual([
      "fullName",
      "education-0-title",
      "projects-0-title",
      "projects-1-title",
      "projects-1-title",
      "skill-0-category",
      "skill-1-category",
    ]);
    expect(targets[2].top + targets[2].height).toBeGreaterThan(42);
    expect(targets[4].page).toBe(1);
    expect(targets[4].top).toBeLessThan(8);
  });
  it("keeps imported heading and entry controls distinct", () => {
    const source = renderResumeDocument(
      buildResumeDocument("Alex\nAwards\nFellowship", [
        { kind: "name", span: { start: 0, end: 4 } },
        { kind: "section", span: { start: 5, end: 11 } },
        { kind: "entry-title", span: { start: 12, end: 22 } },
      ]),
    );
    const targets = paperTargets(source, [
      line("Alex", 7),
      line("Awards", 12),
      line("Fellowship", 15),
    ]);
    expect(targets.map((t) => t.field)).toEqual([
      "header-0",
      "heading-0",
      "block-0-0",
    ]);
  });
  it("does not invent targets for partial or custom previews", () => {
    expect(
      paperTargets(exampleSource("education"), [line("Maya Chen", 8)]),
    ).toEqual([]);
    expect(paperTargets("= Custom page", [line("Custom page", 8)])).toEqual([]);
  });
});

describe("accessible paper target layout", () => {
  const fitPageHeight = (461 * 11) / 8.5;
  const actualPageHeight = (816 * 11) / 8.5;

  const band = (
    section: string,
    field: string,
    label: string,
    top: number,
    height: number,
    page = 0,
  ): PaperTargetBand => ({
    section,
    field,
    label,
    page,
    top,
    bottom: top + height,
    height,
  });

  // 2.48% of 596.59px Fit page height ≈ 14.8px; of 1056px Actual page height ≈ 26.2px
  const stackedSkills: PaperTargetBand[] = [
    band("projects", "projects-1-title", "Projects · Tree Map", 60, 18),
    band("skills", "skill-0-category", "Skills · Languages", 78, 2.48),
    band("skills", "skill-1-category", "Skills · Frameworks", 80.48, 2.48),
    band("skills", "skill-2-category", "Skills · Tools", 82.96, 2.48),
  ];

  it("coalesces stacked 14.8px skill rows into non-overlapping >=24px targets at Fit width (461px)", () => {
    const laidOut = layoutPaperTargets(stackedSkills, fitPageHeight);
    const skillTargets = laidOut.filter((t) => t.section === "skills");

    expect(skillTargets.length).toBeLessThan(3);
    expect(skillTargets[0].field).toBe("skill-0-category");
    expect(skillTargets[0].label).toBe("Skills");

    for (let i = 0; i < laidOut.length; i++) {
      const renderedHeightPx = (laidOut[i].height / 100) * fitPageHeight;
      expect(renderedHeightPx).toBeGreaterThanOrEqual(24 - 0.01);
      expect(laidOut[i].top).toBeGreaterThanOrEqual(0);
      expect(laidOut[i].top + laidOut[i].height).toBeLessThanOrEqual(100);
      if (i > 0 && laidOut[i].page === laidOut[i - 1].page) {
        expect(laidOut[i].top).toBeGreaterThanOrEqual(
          laidOut[i - 1].top + laidOut[i - 1].height - 1e-6,
        );
      }
    }
  });

  it("keeps stacked skill rows separate at Actual width (816px)", () => {
    const laidOut = layoutPaperTargets(stackedSkills, actualPageHeight);
    const skillTargets = laidOut.filter((t) => t.section === "skills");

    expect(skillTargets.map((t) => t.field)).toEqual([
      "skill-0-category",
      "skill-1-category",
      "skill-2-category",
    ]);
    expect(skillTargets.map((t) => t.label)).toEqual([
      "Skills · Languages",
      "Skills · Frameworks",
      "Skills · Tools",
    ]);
    for (const t of skillTargets) {
      expect((t.height / 100) * actualPageHeight).toBeGreaterThanOrEqual(24);
    }
  });

  it("expands isolated short targets into free space without crossing neighbors or page bounds", () => {
    const targets: PaperTargetBand[] = [
      band("contact", "fullName", "Personal details", 0.5, 2.0),
      band("summary", "summary", "Summary", 20, 2.0),
      band("skills", "skill-0-category", "Skills · Tools", 98, 2.0),
    ];
    const laidOut = layoutPaperTargets(targets, fitPageHeight);

    expect(laidOut).toHaveLength(3);
    for (const t of laidOut) {
      expect((t.height / 100) * fitPageHeight).toBeGreaterThanOrEqual(
        24 - 0.01,
      );
      expect(t.top).toBeGreaterThanOrEqual(0);
      expect(t.top + t.height).toBeLessThanOrEqual(100);
    }
  });

  it("keeps all dense cross-section actions without overlapping the paper", () => {
    const targets = [
      band("summary", "summary", "Summary", 0, 2.5),
      band("skills", "skill-0-category", "Skills", 2.5, 2.5),
      band("experience", "experience-0-title", "Experience", 5, 2.5),
      band("education", "education-0-degree", "Education", 7.5, 2.5),
    ];
    const fit = paperEditControls(targets, fitPageHeight);
    expect(fit.overlays).toEqual([]);
    expect(fit.fallback).toEqual(targets);
    const actual = paperEditControls(targets, actualPageHeight);
    expect(actual.fallback).toEqual([]);
    expect(actual.overlays.map((target) => target.field)).toEqual(targets.map((target) => target.field));
  });

  it("falls back safely when pageHeightPx is 0 before ResizeObserver runs", () => {
    const laidOut = layoutPaperTargets(stackedSkills, 0);
    for (const t of laidOut) {
      expect((t.height / 100) * fitPageHeight).toBeGreaterThanOrEqual(
        24 - 0.01,
      );
    }
  });
});

describe(".paperEdit target size and focus ring CSS", () => {
  const css = readFileSync(
    resolve(process.cwd(), "src/components/editor/studio.module.css"),
    "utf8",
  );

  it("enforces min-height: 24px on .paperEdit", () => {
    const baseBlock = css.match(/\.paperEdit\s*\{([^}]*)\}/);
    expect(baseBlock).not.toBeNull();
    expect(baseBlock![1]).toMatch(/min-height:\s*24px/);
  });

  it("renders a 2px solid high-contrast focus-visible outline without outline: none", () => {
    const focusBlock = css.match(/\.paperEdit:focus-visible\s*\{([^}]*)\}/);
    expect(focusBlock).not.toBeNull();
    expect(focusBlock![1]).toMatch(/outline:\s*2px\s+solid\s+#883e1c/i);
    expect(focusBlock![1]).toMatch(/outline-offset:\s*-2px/);
    expect(focusBlock![1]).toMatch(/z-index:\s*3/);
    expect(focusBlock![1]).not.toMatch(/outline:\s*none/i);
  });
});
