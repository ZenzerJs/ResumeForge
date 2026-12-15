import { describe, it, expect } from "vitest";
import { paperTargets } from "@/lib/editor/paper-targets";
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
