import { expect, it } from "vitest";
import { matchEvidenceToRequirements, matchSkillToken } from "@/lib/matching/matcher";

it.each([
  ["Machine Learning Engineer", ["Learning Engineer", "Machine Learning", "Learning", "Rust"]],
  ["Alpha Beta Gamma Delta", ["Gamma Delta", "Beta Gamma", "Alpha Beta", "unrelated"]],
  ["Using C++\t.NET Core components", [".NET Core", "C++ .NET", "C++", "Python"]],
  ["Data\tScience Workflow", ["Data  Science", "Science Workflow", "SQL", "unrelated"]],
  ["Données\u00a0temps réel", ["temps réel", "réel", "Données temps", "Python"]],
])("finds overlapping requirement phrases in %s", (text, requiredSkills) => {
  const expected = requiredSkills.filter(label => matchSkillToken(text, label));
  const [result] = matchEvidenceToRequirements([{
    id: "item", title: text, status: "verified", type: "project", verifiedSummary: "", tags: [],
    bullets: [{ id: "b", text, technologies: [], roleAffinity: [], verified: true }],
  }], { requiredSkills, preferredSkills: [], domainTerms: [] });
  expect(result.matchedRequirements).toEqual(expected);
  expect(result.matchedBullets[0].matchedRequirements).toEqual(expected);
});
