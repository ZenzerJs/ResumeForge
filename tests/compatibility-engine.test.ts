import { describe, it, expect } from "vitest";
import { calculateJobCompatibility, createCompatibilityScorer, discoverFit, meetsFitThreshold } from "@/lib/scoring/compatibility-engine";
import { JobRequirements } from "@/lib/jd-parser/types";
import { EvidenceItemWithBullets } from "@/lib/matching/matcher";

describe("WS3.1 — Fast In-Memory Compatibility Engine", () => {
  it("scores a 100-posting feed identically to independent single-job calls", () => {
    const skills = [
      "TypeScript", "Python", "Rust", "Go", "Postgres", "Kubernetes", "Docker", "Redis", "Azure", "HTML",
      "CSS", "C++", "Git", "React", "Jest", "Linux", "Bash", "Java", "SQL", "Node",
    ];
    const evidence: EvidenceItemWithBullets[] = skills.map((tag, index) => ({
      id: String(index), type: "work", title: tag, verifiedSummary: "", status: "verified", tags: [tag], bullets: [],
    }));
    const postings = Array.from({ length: 100 }, (_, index) => ({
      requiredSkills: ["Rust", "Go", "PostgreSQL", "K8s", "GraphQL", "Terraform", "AWS", skills[index % skills.length]],
      preferredSkills: ["CI/CD", "GCP"],
      domainTerms: [],
    }));
    const independent = postings.map((job) => calculateJobCompatibility(job, skills, evidence));
    const batch = postings.map(createCompatibilityScorer(skills, evidence));
    expect(batch).toEqual(independent);
    expect(batch.reduce((sum, item) => sum + item.matchedEvidenceCount, 0)).toBe(670);
  });

  it("calculates high compatibility when candidate evidence matches required skills and synonyms", () => {
    const requirements: JobRequirements = {
      requiredSkills: ["TypeScript", "Golang", "Kubernetes", "PostgreSQL"],
      preferredSkills: ["GraphQL", "AWS"],
      domainTerms: ["Fintech", "Microservices"],
    };

    const candidateSkills = ["TypeScript", "Go", "React"];
    const evidenceItems: EvidenceItemWithBullets[] = [
      {
        id: "ev-1",
        type: "work",
        title: "Senior Backend Engineer",
        verifiedSummary: "Built distributed services using k8s and Postgres",
        tags: ["k8s", "Postgres", "Backend"],
        status: "verified",
        bullets: [
          {
            id: "b-1",
            text: "Scaled microservices running on k8s cluster",
            technologies: ["k8s", "Go"],
            roleAffinity: ["Backend"],
            verified: true,
          },
        ],
      },
    ];

    const result = calculateJobCompatibility(requirements, candidateSkills, evidenceItems);

    // TypeScript (direct), Golang (synonym Go), Kubernetes (synonym k8s), PostgreSQL (synonym Postgres)
    expect(result.matchedSkills).toContain("TypeScript");
    expect(result.matchedSkills).toContain("Golang");
    expect(result.matchedSkills).toContain("Kubernetes");
    expect(result.matchedSkills).toContain("PostgreSQL");
    expect(result.missingSkills.length).toBe(0);

    expect(result.requiredScore).toBe(100);
    expect(result.overallScore).toBeGreaterThanOrEqual(75);
    expect(result.compatibilityTier).toBe("HIGH");
    expect(result.matchedEvidenceCount).toBe(1);
  });

  it("shares matches within a viewer and counts each supporting evidence item once per posting", () => {
    const score = createCompatibilityScorer(["Rust"], [
      { id: "a", type: "work", title: "A", verifiedSummary: "", status: "verified", tags: ["Go", "Docker"], bullets: [] },
      { id: "b", type: "work", title: "B", verifiedSummary: "", status: "verified", tags: ["Go"], bullets: [] },
    ]);
    const requirements = { requiredSkills: ["Golang", "Rust"], preferredSkills: ["Docker"], domainTerms: [] };
    expect(score(requirements)).toMatchObject({ overallScore: 100, matchedEvidenceCount: 2 });
    expect(score({ ...requirements, requiredSkills: ["Rust"] })).toMatchObject({ matchedEvidenceCount: 1 });
    expect(createCompatibilityScorer([])(requirements)).toMatchObject({ overallScore: 0, matchedEvidenceCount: 0 });
  });

  it("calculates partial and low compatibility correctly", () => {
    const requirements: JobRequirements = {
      requiredSkills: ["Rust", "C++", "CUDA", "Embedded Systems"],
      preferredSkills: ["Linux Kernel"],
      domainTerms: ["Robotics"],
    };

    const candidateSkills = ["JavaScript", "HTML", "CSS"];
    const evidenceItems: EvidenceItemWithBullets[] = [];

    const result = calculateJobCompatibility(requirements, candidateSkills, evidenceItems);

    expect(result.matchedSkills.length).toBe(0);
    expect(result.missingSkills.length).toBe(4);
    expect(result.requiredScore).toBe(0);
    expect(result.overallScore).toBeLessThan(40);
    expect(result.compatibilityTier).toBe("LOW");
  });

  it("handles empty or null requirements gracefully with fallback defaults", () => {
    const result = calculateJobCompatibility(null, ["React", "TypeScript"]);

    expect(result.overallScore).toBe(75);
    expect(result.compatibilityTier).toBe("MEDIUM");
    expect(result.matchedSkills.length).toBe(0);
  });
});

describe("Discover fit eligibility", () => {
  const empty = { requiredSkills: [], preferredSkills: [], domainTerms: [] };
  const backend = { ...empty, requiredSkills: ["Python", "PostgreSQL"], preferredSkills: ["Docker"] };
  const score = createCompatibilityScorer(["Python"]);

  it("RF-01-1 hides personal fit without evidence or extracted requirements", () => {
    expect(discoverFit(empty, false, score)).toEqual({ fitStatus: "missing-requirements" });
    expect(discoverFit(backend, false, score)).toEqual({ fitStatus: "missing-evidence" });
    expect(discoverFit(null, true, score)).toEqual({ fitStatus: "pending" });
    expect(discoverFit(empty, true, score, true)).toEqual({ fitStatus: "parse-failed" });
    expect(discoverFit(backend, true, score).compatibility).toMatchObject({
      matchedSkills: ["Python"], missingSkills: ["PostgreSQL"], missingPreferred: ["Docker"],
    });
  });

  it.each([
    [70, 69, true], [69, 70, true], [70, 70, true], [69, 69, false], [100, 100, true],
  ] as const)("RF-01-2 gates the score pair %i, %i by eligibility", (fit, blended, included) => {
    expect(meetsFitThreshold("scored", 70, fit, blended)).toBe(included);
    for (const reason of ["pending", "parse-failed", "missing-requirements", "missing-evidence"] as const) {
      expect(meetsFitThreshold(reason, 70, fit, blended)).toBe(false);
      expect(meetsFitThreshold(reason, 0, fit, blended)).toBe(true);
    }
  });

  it("RF-01-4 reports only available components and preserves zero", () => {
    expect(discoverFit({ ...empty, requiredSkills: backend.requiredSkills }, true, score).compatibility)
      .toMatchObject({ overallScore: 50, requiredScore: 50, preferredScore: null });
    expect(discoverFit({ ...empty, preferredSkills: backend.requiredSkills }, true, score).compatibility)
      .toMatchObject({ overallScore: 50, requiredScore: null, preferredScore: 50 });
    expect(discoverFit({ ...empty, requiredSkills: ["Docker"] }, true, score).compatibility)
      .toMatchObject({ overallScore: 0, requiredScore: 0, preferredScore: null });
    expect(discoverFit(empty, true, score)).toEqual({ fitStatus: "missing-requirements" });
  });
});
