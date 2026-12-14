import { describe, expect, it } from "vitest";
import { createJob, getJobById, updateJob } from "@/lib/db/jobs";
import { applyRequirementCorrections, parseJobDescription } from "@/lib/jd-parser/parser";

const j2 = "You must submit a portfolio and build interactive prototypes. Figma is a plus. No coding experience required.";

it("RF-11-1 preserves J2 phrases and excludes coding", () => {
  const result = parseJobDescription(j2);
  expect(result.requiredSkills).toEqual(["Portfolio", "Prototyping"]);
  expect(result.preferredSkills).toEqual(["Figma"]);
  expect(result.terms?.map(t => [t.term, t.classification])).toEqual([
    ["Portfolio", "required"], ["Prototyping", "required"], ["Figma", "preferred"], ["Coding", "excluded"],
  ]);
  for (const t of result.terms ?? []) {
    expect(t.source).toBe("posting");
    expect(j2.slice(t.start, t.end)).toBe(t.phrase);
  }
});

it("RF-11-2 keeps boundaries and original offsets across posting formats", () => {
  for (const input of [
    "Required: Google Cloud, PostgreSQL. Preferred: Docker.",
    "<h3>Required</h3><ul><li>Google Cloud</li><li>PostgreSQL</li></ul><p>Preferred: Docker</p>",
    "Required:\n• Google Cloud\n• PostgreSQL\nPreferred:\n• Docker",
  ]) {
    const result = parseJobDescription(input);
    expect(result.requiredSkills).toEqual(["PostgreSQL"]);
    expect(result.preferredSkills).toEqual(["Docker"]);
    for (const t of result.terms ?? []) expect(input.slice(t.start, t.end)).toBe(t.phrase);
  }
  expect(parseJobDescription("Required: SQL and Go").requiredSkills).toEqual(["SQL", "Go"]);
});

// Development cases include deliberate near misses. Keep evaluation examples separate.
// Count exact canonical skill + classification pairs, including spurious matches.
const development: Record<string, [string, string[]][]> = {
  design: [
    ["Required: wireframing and usability testing.", ["required/Wireframing", "required/Usability Testing"]],
    ["Sketch preferred. No Figma required.", ["preferred/Sketch", "excluded/Figma"]],
    ["Our portfolio of clients spans Europe.", []],
  ],
  product: [
    ["Must have product discovery and roadmap planning.", ["required/Product Discovery", "required/Roadmap Planning"]],
    ["A/B testing is a plus.", ["preferred/A/B Testing"]],
    ["Work with a team of product managers.", []],
  ],
  data: [
    ["SQL required. Tableau preferred.", ["required/SQL", "preferred/Tableau"]],
    ["Power BI is optional. Python is not required.", ["preferred/Power BI", "excluded/Python"]],
    ["Clean and document datasets.", []],
  ],
  operations: [
    ["Required: inventory management and procurement.", ["required/Inventory Management", "required/Procurement"]],
    ["Excel preferred. No Salesforce experience required.", ["preferred/Excel", "excluded/Salesforce"]],
    ["Help colleagues excel in their roles.", []],
  ],
  engineering: [
    ["Required: Golang and PostgreSQL.", ["required/Go", "required/PostgreSQL"]],
    ["Nice to have: C++ and C#.", ["preferred/C++", "preferred/C#"]],
    ["Help us go to market with Google partners.", []],
  ],
};

// Frozen after parser implementation. No examples shared with development.
const heldOut: typeof development = {
  design: [
    ["You must conduct UX research and present wireframes.", ["required/User Research", "required/Wireframing"]],
    ["Design systems are an asset. We use Figma.", ["preferred/Design Systems", "inferred/Figma"]],
    ["Work alongside our design team.", []],
  ],
  product: [
    ["Stakeholder management is mandatory.", ["required/Stakeholder Management"]],
    ["Bonus: product analytics and split testing.", ["preferred/Product Analytics", "preferred/A/B Testing"]],
    ["Coordinate feature launches.", []],
  ],
  data: [
    ["Minimum qualifications: data visualisation and Pandas.", ["required/Data Visualization", "required/Pandas"]],
    ["Experience in PowerBI is preferred. No SQL required.", ["preferred/Power BI", "excluded/SQL"]],
    ["Share findings with the business.", []],
  ],
  operations: [
    ["Requirements: inventory control and scheduling.", ["required/Inventory Management", "required/Scheduling"]],
    ["Nice to have: process improvement and Microsoft Excel.", ["preferred/Process Improvement", "preferred/Excel"]],
    ["Support the warehouse team.", []],
  ],
  engineering: [
    ["You must know K8s and Node.js.", ["required/Kubernetes", "required/Node.js"]],
    ["Rust is optional. Java is not mandatory.", ["preferred/Rust", "excluded/Java"]],
    ["A partner of Google and Microsoft.", []],
  ],
};

describe("RF-11 development cases", () => {
  for (const [family, rows] of Object.entries(development)) {
    it(family, () => {
      for (const [text, labels] of rows) {
        const found = (parseJobDescription(text).terms ?? []).map(t => t.classification + "/" + t.term);
        expect(found).toEqual(labels);
      }
    });
  }
});

describe("RF-11-3 held-out precision and recall", () => {
  for (const [family, rows] of Object.entries(heldOut)) {
    it(family, () => {
      let hits = 0;
      const extra: string[] = [];
      const missed: string[] = [];
      for (const [text, labels] of rows) {
        const found = (parseJobDescription(text).terms ?? []).map(t => t.classification + "/" + t.term);
        hits += found.filter(term => labels.includes(term)).length;
        extra.push(...found.filter(term => !labels.includes(term)));
        missed.push(...labels.filter(term => !found.includes(term)));
      }
      console.info(family, { hits, extra, missed, precision: hits / (hits + extra.length), recall: hits / (hits + missed.length) });
      expect({ extra, missed }).toEqual({ extra: [], missed: [] });
    });
  }
});

it("RF-11-3 reopens account corrections after the posting changes without carrying stale offsets", async () => {
  const userId = "synthetic-designer";
  const original = await createJob({ userId, rawDescription: j2 });
  const overrides = [
    { term: "Figma", classification: "required", source: "manual" },
    { term: "Portfolio", classification: "excluded", source: "manual" },
    { term: "Motion studies", classification: "preferred", source: "manual" },
  ] as const;
  const corrected = applyRequirementCorrections(original.extractedRequirements, [...overrides]);
  await updateJob(original.id, { extractedRequirements: corrected }, userId);
  const saved = await getJobById(original.id, userId);
  const revised = "Required: wireframing. " + j2;
  const rescanned = applyRequirementCorrections(parseJobDescription(revised), saved!.extractedRequirements.terms!);
  await updateJob(original.id, { rawDescription: revised, extractedRequirements: rescanned }, userId);
  const reopened = await getJobById(original.id, userId);
  const result = reopened!.extractedRequirements;
  expect(result.requiredSkills).toEqual(["Wireframing", "Prototyping", "Figma"]);
  expect(result.preferredSkills).toEqual(["Motion studies"]);
  expect(result.terms).toContainEqual(expect.objectContaining({
    term: "Figma", source: "manual", classification: "required", start: revised.indexOf("Figma"),
  }));
  expect(result.terms).toContainEqual(expect.objectContaining({ term: "Portfolio", classification: "excluded" }));
  expect(result.terms).toContainEqual({ term: "Motion studies", source: "manual", classification: "preferred" });
  expect(await getJobById(original.id, "another-user")).toBeNull();
});
