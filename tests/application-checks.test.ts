import { expect, test } from "vitest";
import { applicationIssues } from "@/lib/export/application-checks";

const job = { company: "Example Studio", source: "== Work\n- Built APIs at Other Co", missingProof: [] };

test("RF-17-1 identifies the salutation, signature and unsupported requirement separately", () => {
  expect(applicationIssues({ ...job, letter: "Dear Other Co hiring team,\n\nThanks,\n[Your Name]", missingProof: ["Go"] }))
    .toEqual([
      { field: "letter", line: 1, message: expect.stringContaining("different employer") },
      { field: "letter", line: 4, message: expect.stringContaining("placeholder") },
      { field: "evidence", message: expect.stringContaining("Go") },
    ]);
});

test.each(["Dear Hiring Team,", "Dear Example Studio hiring team,", "Hello Team at Example Studio,", "Dear Ms. Chen,"])(
  "ignores unrelated employer names in work history for %s", greeting => {
    expect(applicationIssues({ ...job, letter: greeting + "\nI worked at Other Co.\nAlex Chen" })).toEqual([]);
  }
);

test("links a resume placeholder to its original source line", () => {
  expect(applicationIssues({ ...job, letter: "", source: "// TODO\n== Work\n- [Insert metric]" }))
    .toEqual([{ field: "resume", line: 3, message: expect.stringContaining("placeholder") }]);
});
