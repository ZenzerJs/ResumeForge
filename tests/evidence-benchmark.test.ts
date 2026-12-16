import { describe, expect, it } from "vitest";
import { calculateMatchScore } from "@/lib/matchScore";
import { reviewVerifiedClaims } from "@/lib/ai/claim-review";
import { createVerifiedEvidenceRegistry, PatchResponseSchema, verifyEvidenceCitations } from "@/lib/ai/patch-schema";

const items = [{
  id: "api", title: "API", status: "verified", tags: ["Go"],
  verifiedSummary: "Built an API serving 1,200 users.",
  bullets: [
    { id: "latency", text: "Cut latency by 35 ms.", verified: true, technologies: ["Go"] },
    { id: "secret", text: "Cut latency by 35%.", verified: false, technologies: [] },
  ],
}, {
  id: "web", title: "Website", status: "verified", tags: ["TypeScript"],
  verifiedSummary: "Cut latency by 35%.", bullets: [],
}];

describe("Evidence benchmark", () => {
  const cases: [string, string, string, boolean][] = [
    ["exact quotation", "latency", "Cut latency by 35 ms.", true],
    ["spacing", "latency", "Reduced latency by 35ms.", true],
    ["thousands", "api", "Built an API for 1200 users.", true],
    ["escaped percentage", "web", "Cut latency by 35\\%.", true],
    ["percentage word", "web", "Cut latency by 35 percent.", true],
    ["product name", "api", "Built an API using S3.", true],
    ["wrong unit", "latency", "Cut latency by 35%.", false],
    ["wrong magnitude", "api", "Built an API for 12000 users.", false],
    ["unverified bullet", "secret", "Cut latency by 35%.", false],
    ["invented citation", "absent", "Built an API.", false],
    ["new required skill", "api", "Built an API using Kubernetes.", false],
    ["second metric", "web", "Cut latency by 35% for 50 users.", false],
  ];

  it.each(cases)("%s", (_, id, after, allow) => {
    const parsed = PatchResponseSchema.parse({
      patches: [{ id: "proposal", operation: "MODIFY_BULLET", targetSection: "Projects",
        before: "API", after, evidenceIds: [id], rationale: "Clarity", confidence: 1 }],
      gaps: [],
    });
    const result = reviewVerifiedClaims(
      verifyEvidenceCitations(parsed, createVerifiedEvidenceRegistry(items)), items, ["Kubernetes"]
    );
    expect(result.verified).toHaveLength(allow ? 1 : 0);
    expect(result.rejected).toHaveLength(allow ? 0 : 1);
    expect(result.gaps.map(g => g.requirement)).toEqual(["Kubernetes"]);
  });
});

describe("Core stack benchmark", () => {
  const cases: [string, string[], string[], number][] = [
    ["verified", ["Go"], [], 100],
    ["case and whitespace", [" go "], [], 100],
    ["absent", ["Rust"], [], 0],
    ["self-reported", ["Rust"], ["Rust"], 40],
    ["partial", ["Go", "Rust"], [], 50],
    ["duplicates", ["Go", "GO", "Rust"], [], 50],
    ["substring", ["Java"], ["JavaScript"], 0],
    ["punctuation", ["C++"], ["C"], 0],
  ];
  it.each(cases)("%s", (_, requiredSkills, skills, expected) => {
    const score = () => calculateMatchScore({ requiredSkills, tools: [], requiredYoe: 0 },
      { skills, totalYoe: 0, evidenceItems: [{ ...items[0], bullets: [items[0].bullets[0]] }] });
    const first = score();
    expect(first.breakdown.coreStackScore).toBe(expected);
    for (let repeat = 0; repeat < 10; repeat++) expect(score()).toEqual(first);
  });
});
