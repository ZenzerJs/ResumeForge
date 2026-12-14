import { expect, test } from "vitest";
import { contactDifference, correctDraftEmail } from "@/lib/facts/contact-consistency";
import { applicationIssues } from "@/lib/export/application-checks";
import { buildResumeDocument, parseManagedResume, renderResumeDocument } from "@/lib/typst/resume-document";

const master = "= Alex\nmaster\\@example.com\n== Work\n- Built APIs";
const draft = '= Alex\n#link("mailto:draft@example.com")[draft\\@example.com]\n== Work\n- Contact draft\\@example.com';

test("RF-23-3 changes a draft contact and mailto together without rewriting history or body text", () => {
  const previous = Object.freeze({ master, submitted: draft });
  const next = correctDraftEmail(previous.master, previous.submitted);
  expect(next).toBe('= Alex\n#link("mailto:master@example.com")[master\\@example.com]\n== Work\n- Contact draft\\@example.com');
  expect(contactDifference(master, next!)).toBeNull();
  expect(previous).toEqual({ master, submitted: draft });
});

test("ambiguous and unsupported sources cannot supply corrections", () => {
  expect(correctDraftEmail("first@example.org second@example.org", draft)).toBeNull();
  expect(correctDraftEmail("// master@example.com\n== Work\n- other@example.com", draft)).toBeNull();
  expect(correctDraftEmail(master, draft.replace("mailto:draft", "mailto:other"))).toBeNull();
  expect(correctDraftEmail(master, "// ResumeForge layout v2\n" + draft)).toBeNull();
  expect(contactDifference(master, "MASTER@example.com")).toBeNull();
});

test("managed contact edits regenerate canonical metadata and keep layout and other blocks", () => {
  const source = "Alex\nold@example.org\nWork\nBuilt APIs";
  const doc = buildResumeDocument(source, [
    { kind: "name", span: { start: 0, end: 4 } },
    { kind: "contact", span: { start: 5, end: 20 } },
    { kind: "section", span: { start: 21, end: 25 } },
    { kind: "bullet", span: { start: 26, end: source.length } },
  ]);
  const next = correctDraftEmail(master, renderResumeDocument(doc, "compact"));
  const parsed = parseManagedResume(next!);
  expect(parsed?.profile).toBe("compact");
  expect(parsed?.document.source).toBe(source.replace("old@example.org", "master@example.com"));
  expect(doc.source).toBe(source);
});

test("flags a different letter signature and ignores names in running text", () => {
  const issues = applicationIssues({ source: master, company: "Acme", missingProof: [],
    letter: "Contact jobs@acme.example for details.\nAlex\nold@example.org" });
  expect(issues).toEqual([{ field: "letter", line: 3, message: expect.stringContaining("résumé line 2") }]);
});
