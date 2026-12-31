import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { cleanTypstToText, exportResumeSections } from "@/lib/export/resume-text";
import { generateAtsDocx } from "@/lib/export/docx";
import { exportJsonResume } from "@/lib/export/json-resume";
import { generateApplicationPackageZip } from "@/lib/export/zip";
import {
  buildResumeDocument,
  parseManagedResume,
  renderResumeDocument,
} from "@/lib/typst/resume-document";

const OLD_URL = "https://old.example.test/portfolio";
const NEW_URL = "https://new.example.test/portfolio";
const KEEP_URL = "https://docs.example.test";
const LINK_TOKEN = `#link("${OLD_URL}")[Portfolio]`;

function managedSource() {
  const rows = [
    ["name", "Alex Example"],
    ["contact", "alex@example.test"],
    ["section", "Projects"],
    ["entry-title", "Project Atlas | Portfolio | Docs"],
    ["bullet", "- Built a documentation tool"],
    ["section", "Skills"],
    ["skill", "Languages: TypeScript"],
  ] as const;
  const source = rows.map(row => row[1]).join("\n");
  let offset = 0;
  const assignments = rows.map(([kind, text]) => {
    const start = offset;
    offset += text.length + 1;
    return { kind, span: { start, end: start + text.length } };
  });
  const links = [
    { label: "Portfolio", url: OLD_URL },
    { label: "Docs", url: KEEP_URL },
  ].map(link => {
    const start = source.indexOf(link.label);
    return { ...link, span: { start, end: start + link.label.length } };
  });
  return renderResumeDocument(buildResumeDocument(source, assignments), "balanced", links);
}

async function docxXml(bytes: Uint8Array) {
  const file = (await JSZip.loadAsync(bytes)).file("word/document.xml");
  expect(file).not.toBeNull();
  return file!.async("string");
}

describe("layout-v2 export after direct link edits", () => {
  it("preserves visible links and formatting in canonical and unrelated-edited source", () => {
    const base = managedSource();
    expect(parseManagedResume(base)).not.toBeNull();
    const edited = base.replace("documentation tool", "documentation workspace");
    expect(parseManagedResume(edited)).toBeNull();
    for (const src of [base, edited]) {
      const text = cleanTypstToText(src);
      const sections = exportResumeSections(src);
      expect(text).toContain(OLD_URL);
      expect(text).toContain(KEEP_URL);
      expect(sections.candidateName).toBe("Alex Example");
      expect(sections.contactLine).toContain("alex@example.test");
      expect(text).toContain("Languages: TypeScript");
    }
  });

  it.each(["replace", "remove"] as const)(
    "does not resurrect a stale annotation in TXT, DOCX or package exports after %s",
    async (operation) => {
      const base = managedSource();
      expect(base).toContain(LINK_TOKEN);
      expect(parseManagedResume(base)).not.toBeNull();
      expect(base).not.toContain("@layout-v2-link-placement-required");
      const edited = base.replace(
        LINK_TOKEN,
        operation === "replace" ? `#link("${NEW_URL}")[Portfolio]` : "Portfolio",
      );
      expect(parseManagedResume(edited)).toBeNull();
      // Simulate a direct Typst edit: the old annotation comment is unchanged.
      const linkComment = base.match(/^\/\/ @resume-links-v2 .*$/m)?.[0];
      expect(linkComment).toBeDefined();
      expect(edited).toContain(linkComment!);

      const text = cleanTypstToText(edited);
      const sections = JSON.stringify(exportResumeSections(edited));
      const json = JSON.stringify(exportJsonResume(edited));
      const word = await docxXml(await generateAtsDocx(edited));
      const zip = await JSZip.loadAsync(await generateApplicationPackageZip({
        typstSource: edited,
        // Only the shared text export boundary is tested; no real Typst compilation.
        compiledPdf: new TextEncoder().encode("%PDF-1.4\nsynthetic test artifact"),
        layoutMeasurement: { source: edited, pages: 1 },
        allowUnfrozenMasterSelfExport: true,
      }));
      const zipText = await zip.file("resume.txt")!.async("string");
      const zipWord = await docxXml(await zip.file("resume.docx")!.async("uint8array"));

      for (const output of [text, sections, json, word, zipText, zipWord]) {
        expect(output).not.toContain(OLD_URL);
        expect(output).toContain(KEEP_URL);
        expect(output).toContain("Alex Example");
        expect(output).toContain("TypeScript");
        if (operation === "replace") expect(output).toContain(NEW_URL);
        else expect(output).toContain("Portfolio");
      }
      // ZIP Typst source remains the original edited source, including its comments.
      expect(await zip.file("resume.typ")!.async("string")).toBe(edited);
    },
  );
});
