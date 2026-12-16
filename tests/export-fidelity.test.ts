import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { legacyFormToResumeDocument, parseTypstToStructuredModel, serializeStructuredModelToTypst } from "@/lib/editor/mode-utils";
import { generateAtsDocx } from "@/lib/export/docx";
import { exportJsonResume } from "@/lib/export/json-resume";
import { prepareResumeForDisplay } from "@/lib/typst/resume-emphasis";
import { renderResumeDocument } from "@/lib/typst/resume-document";

const starter = readFileSync("public/templates/starter-resume.typ", "utf8");
const model = parseTypstToStructuredModel(starter);
model.phone = "GROK TEST 919";
model.summary = "Systems developer";
model.experience[0].bullets = ["Built *Next.js* for *1,000+* users.", "A* search and 2 * 3 * 4"];
const draft = serializeStructuredModelToTypst(model);

describe("current draft exports", () => {
  it.each([starter, draft])("keeps template code out of Word %#", async source => {
    const zip = await JSZip.loadAsync(await generateAtsDocx(source));
    const xml = await zip.file("word/document.xml")!.async("string");
    for (const text of ["Alex Morgan", "TechCorp Systems", "Software Engineer Intern", "alex.morgan@example.com", "TypeScript", "Berkeley", "ResumeForge"]) {
      expect(xml).toContain(text);
    }
    if (source === draft) expect(xml).toContain("A* search and 2 * 3 * 4");
    expect(xml).not.toMatch(/Candidate Resume|#sym|#section|#entry|#let|#link/i);
  });

  it("exports the open draft without requiring saved master facts", () => {
    const json = exportJsonResume(draft);
    expect(json.basics).toMatchObject({ name: "Alex Morgan", email: "alex.morgan@example.com", phone: model.phone, summary: model.summary });
    expect(json.work[0]).toMatchObject({ name: "TechCorp Systems", position: "Software Engineer Intern", startDate: "2024-06" });
    expect(json.work[0].highlights[0]).toBe("Built Next.js for 1,000+ users.");
    expect(json.education[0].institution).toContain("Berkeley");
    expect(json.projects[0].name).toContain("ResumeForge");
    expect(json.skills[0].keywords).toContain("TypeScript");
  });

  it("ignores stale managed metadata after source edits", () => {
    const managed = renderResumeDocument(legacyFormToResumeDocument(model));
    expect(exportJsonResume(managed).work[0].name).toBe("TechCorp Systems");
    const edited = exportJsonResume(managed.replace("TechCorp Systems", "Edited Employer"));
    expect(JSON.stringify(edited)).toContain("Edited Employer");
    expect(JSON.stringify(edited)).not.toContain("TechCorp Systems");
  });

  it("cleans paired markers for compilation without rewriting arbitrary Typst or literal stars", () => {
    const rendered = prepareResumeForDisplay(draft);
    expect(rendered).toContain("Built Next.js for 1,000\\+ users.");
    expect(rendered).toContain("A\\* search and 2 \\* 3 \\* 4");
    expect(prepareResumeForDisplay("- \\*literal\\*")).toBe("- \\*literal\\*");
  });

  it.each(["GROK TEST 919", "+1 (555) 234-5678 ext. 21", "919", ""])("preserves edits to phone %s", phone => {
    for (const header of [{location: model.location, email: model.email}, {location: "", email: ""}]) {
      const source = serializeStructuredModelToTypst({ ...model, ...header, phone });
      expect(parseTypstToStructuredModel(source)).toMatchObject({ ...header, phone });
    }
  });
});
