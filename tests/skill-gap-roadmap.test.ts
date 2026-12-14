import { describe, expect, it } from "vitest";
import {
  buildSkillGapRoadmap,
  normalizeSkillLabel,
  type SkillGapJobInput,
} from "@/lib/jobs/skill-gap-roadmap";

const NOW = new Date("2026-12-13T12:00:00.000Z");

function fixtureJob(index: number, docker: "required" | "preferred" | "none"): SkillGapJobInput {
  const id = `J${index}`;
  const day = String(index).padStart(2, "0");
  return {
    id,
    company: `Company ${index}`,
    roleTitle: index % 2 === 0 ? "Backend Engineer" : "Platform Engineer",
    applyUrl: `https://boards.greenhouse.io/example/jobs/${100 + index}`,
    postedDate: `2026-12-${day}T00:00:00.000Z`,
    createdAt: `2026-12-${day}T00:00:00.000Z`,
    extractedRequirements: {
      requiredSkills: docker === "required" ? [index % 2 === 0 ? "docker" : "Docker", "TypeScript"] : ["TypeScript"],
      preferredSkills: docker === "preferred" ? ["Docker"] : [],
    },
  };
}

function rf37Fixtures(): SkillGapJobInput[] {
  const jobs: SkillGapJobInput[] = [];
  for (let index = 1; index <= 7; index += 1) jobs.push(fixtureJob(index, "required"));
  for (let index = 8; index <= 9; index += 1) jobs.push(fixtureJob(index, "preferred"));
  jobs.push(fixtureJob(10, "none"));
  jobs.push({
    ...fixtureJob(1, "required"),
    id: "J1-duplicate",
    applyUrl: "https://boards.greenhouse.io/example/jobs/101?utm_source=linkedin&gh_src=copy",
  });
  jobs.push({
    id: "J0",
    company: "Valid but Unparsed Co",
    roleTitle: "Backend Engineer",
    applyUrl: "https://boards.greenhouse.io/example/jobs/100",
    postedDate: "2026-12-11T00:00:00.000Z",
    createdAt: "2026-12-11T00:00:00.000Z",
    extractedRequirements: {
      requiredSkills: [],
      preferredSkills: [],
    },
  });
  return jobs;
}

describe("RF-37 · Skill gap roadmap", () => {
  it("RF-37-1 · counts Docker across ten distinct eligible postings, folds duplicate requisitions, and exposes J0 exclusion", () => {
    const roadmap = buildSkillGapRoadmap(rf37Fixtures(), [], { now: NOW });

    expect(roadmap.denominator).toBe(10);
    expect(roadmap.duplicateCount).toBe(1);
    expect(roadmap.excludedCount).toBe(1);
    expect(roadmap.exclusions).toEqual([
      expect.objectContaining({
        jobId: "J0",
        reason: "no_extractable_skills",
        detail: "No extractable required or preferred skills",
      }),
    ]);
    expect(roadmap.dateRange).toEqual({
      earliest: "2026-12-01T00:00:00.000Z",
      latest: "2026-12-10T00:00:00.000Z",
    });

    const docker = roadmap.skills.find((row) => row.skill === "Docker");
    expect(docker).toBeDefined();
    expect(docker?.required.numerator).toBe(7);
    expect(docker?.required.denominator).toBe(10);
    expect(docker?.preferred.numerator).toBe(2);
    expect(docker?.preferred.denominator).toBe(10);
    expect(docker?.required.contributingJobs).toHaveLength(7);
    expect(docker?.preferred.contributingJobs).toHaveLength(2);
    expect(new Set(docker?.required.contributingJobs.map((job) => job.id)).size).toBe(7);
    expect(docker?.required.contributingJobs.some((job) => job.id === "J1-duplicate")).toBe(false);
    expect(docker?.required.contributingJobs.every((job) => job.id !== "J0")).toBe(true);
    expect(docker?.coverage.state).toBe("learning-need");
    expect(docker?.coverage.label).toBe("Learning need");
  });

  it("RF-37-2 · keeps a planned Docker project open and flips coverage only after verified qualifying evidence exists", () => {
    const plannedEvidence = [
      {
        id: "evidence-docker-plan",
        type: "project",
        title: "[PLANNED] Docker capstone",
        verifiedSummary: "Plan to containerize a service.",
        tags: ["Docker"],
        status: "draft",
        bullets: [
          {
            id: "planned-bullet",
            text: "[PLANNED] Containerize the service with Docker.",
            technologies: ["Docker"],
            verified: false,
          },
        ],
      },
    ];

    const beforeVerification = buildSkillGapRoadmap(rf37Fixtures(), plannedEvidence, { now: NOW });
    const plannedDocker = beforeVerification.skills.find((row) => row.skill === "Docker");
    expect(plannedDocker?.coverage).toEqual({
      state: "planned-unverified",
      label: "Planned — unverified",
      unverifiedEvidence: {
        id: "evidence-docker-plan",
        title: "[PLANNED] Docker capstone",
      },
    });

    const verifiedEvidence = [
      {
        ...plannedEvidence[0],
        title: "Docker capstone",
        status: "verified",
        bullets: [
          {
            ...plannedEvidence[0].bullets[0],
            text: "Containerized the service with Docker.",
            verified: true,
          },
        ],
      },
    ];
    const afterVerification = buildSkillGapRoadmap(rf37Fixtures(), verifiedEvidence, { now: NOW });
    const coveredDocker = afterVerification.skills.find((row) => row.skill === "Docker");
    expect(coveredDocker?.coverage).toEqual({
      state: "covered",
      label: "Covered",
      verifiedEvidence: {
        id: "evidence-docker-plan",
        title: "Docker capstone",
      },
    });
  });

  it("normalizes dictionary aliases and applies role family plus posting time filters", () => {
    expect(normalizeSkillLabel("k8s")).toBe("Kubernetes");
    expect(normalizeSkillLabel("react.js")).toBe("React");

    const roadmap = buildSkillGapRoadmap(
      [
        {
          id: "backend-recent",
          company: "Northwind",
          roleTitle: "Backend Engineer",
          postedDate: "2026-12-10T00:00:00.000Z",
          createdAt: "2026-12-10T00:00:00.000Z",
          extractedRequirements: { requiredSkills: ["k8s"], preferredSkills: [] },
        },
        {
          id: "backend-old",
          company: "Northwind",
          roleTitle: "Backend Engineer",
          postedDate: "2026-08-01T00:00:00.000Z",
          createdAt: "2026-08-01T00:00:00.000Z",
          extractedRequirements: { requiredSkills: ["Kubernetes"], preferredSkills: [] },
        },
        {
          id: "frontend-recent",
          company: "Northwind",
          roleTitle: "Frontend Engineer",
          postedDate: "2026-12-10T00:00:00.000Z",
          createdAt: "2026-12-10T00:00:00.000Z",
          extractedRequirements: { requiredSkills: ["react.js"], preferredSkills: [] },
        },
      ],
      [],
      { now: NOW, roleFamily: "backend", timeWindow: "30d" }
    );

    expect(roadmap.denominator).toBe(1);
    expect(roadmap.eligibleJobs.map((job) => job.id)).toEqual(["backend-recent"]);
    expect(roadmap.skills.map((row) => row.skill)).toEqual(["Kubernetes"]);
  });
});
