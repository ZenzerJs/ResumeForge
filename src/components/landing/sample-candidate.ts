import type { CandidateEvidenceInput } from "@/lib/matchScore";
export const SAMPLE_CANDIDATE: CandidateEvidenceInput = {
  skills: [
    "Go",
    "Python",
    "TypeScript",
    "React",
    "Next.js",
    "Docker",
    "PostgreSQL",
    "Kubernetes",
    "RESTful APIs",
    "Tailwind CSS",
  ],
  totalYoe: 1,
  evidenceItems: [
    {
      id: "evid-01",
      title: "Backend Engineering Intern — CloudScale Labs",
      tags: ["Go", "Python", "Docker", "PostgreSQL"],
      bullets: [
        {
          id: "b-1",
          text: "Built Go RESTful APIs with PostgreSQL persistence and integration tests for internal job scheduling.",
          technologies: ["Go", "PostgreSQL", "RESTful APIs"],
        },
        {
          id: "b-2",
          text: "Containerized local development and CI worker services using Docker and Kubernetes manifests.",
          technologies: ["Docker", "Kubernetes", "Python"],
        },
      ],
    },
    {
      id: "evid-02",
      title: "Campus Course Planner (Capstone Project)",
      tags: ["React", "TypeScript", "Next.js", "Tailwind CSS"],
      bullets: [
        {
          id: "b-3",
          text: "Built accessible Next.js and TypeScript schedule-builder views styled with Tailwind CSS.",
          technologies: ["React", "Next.js", "TypeScript", "Tailwind CSS"],
        },
      ],
    },
  ],
};
