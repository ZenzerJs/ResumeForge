import { DEMO_EVIDENCE, DEMO_RESUME_SOURCE } from "@/lib/demo-samples";
import { extractResumeFacts } from "@/lib/facts/extract";
import { assertCanExport } from "@/lib/guardrail/policy";
import { describe, it, expect } from "vitest";
import { exampleSource } from "@/lib/editor/examples";
import { layouts, readSettings } from "@/lib/editor/resume-design";
import {
  parseTypstToStructuredModel as parse,
  serializeStructuredModelToTypst as render,
  isResumeSourceSafeForForm,
  legacyFormToResumeDocument,
  createBlankResumeTypst,
} from "@/lib/editor/mode-utils";
import {
  parseManagedResume,
  renderResumeDocument,
} from "@/lib/typst/resume-document";

describe("adaptive resume design", () => {
  it("exports the professional demo against its own frozen evidence", () => {
    const facts = extractResumeFacts(DEMO_RESUME_SOURCE, DEMO_EVIDENCE);
    expect(DEMO_RESUME_SOURCE).toBe(exampleSource("experience"));
    expect(assertCanExport(DEMO_RESUME_SOURCE, facts).status).toBe("clean");
  });

  it.each(["experience", "education", "skills"] as const)(
    "preserves the %s example across style and order changes",
    (key) => {
      const original = exampleSource(key);
      expect(isResumeSourceSafeForForm(original)).toBe(true);
      const model = parse(original);
      expect(render(model)).toBe(original);
      for (const order of Object.values(layouts)) {
        const changed = render({ ...model, order: [...order] });
        const restored = parse(changed);
        expect(restored.order).toEqual(order);
        expect(render({ ...restored, order: model.order })).toBe(original);
      }
      const doc = legacyFormToResumeDocument(model);
      const managed = renderResumeDocument(doc);
      expect(parseManagedResume(managed)?.document).toEqual(doc);
    },
  );

  it("omits empty rows, headings and bullets from paper", () => {
    const model = parse(createBlankResumeTypst());
    model.projects.push({
      id: "empty",
      title: "",
      role: "",
      location: "",
      date: "",
      bullets: ["  "],
    });
    expect(render(model)).not.toContain("#section(");
    model.projects[0].title = "Campus app";
    const printed = render(model);
    expect(printed).toContain('#section("Projects")');
    expect(printed).not.toContain('#section("Experience")');
    expect(printed).not.toMatch(/^ +- /m);
    expect(render(parse(printed))).toBe(printed);
  });

  it("rejects duplicate sections and unknown design tokens", () => {
    const source = exampleSource("education");
    expect(
      readSettings(source.replace('"skills"', '"education"')),
    ).toBeUndefined();
    expect(
      readSettings(source.replace('"Slate"', '"unexpected"')),
    ).toBeUndefined();
  });
});
