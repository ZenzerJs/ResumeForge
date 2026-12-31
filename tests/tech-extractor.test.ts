import { describe, it, expect } from "vitest";
import {
  COMMON_TECH_CATALOG,
  extractTechnologies,
  splitSkillList,
} from "@/lib/evidence/tech-extractor";

/**
 * Reference implementation matching the original per-catalog-entry regex behavior
 * to verify 100% semantic parity (matching, case sensitivity, boundaries, ordering, dedup).
 */
function referenceExtractTechnologies(text: string, additionalSkills: string[] = []): string[] {
  const found = new Set<string>();

  for (const tech of COMMON_TECH_CATALOG) {
    let regex: RegExp;
    if (tech === "C++") {
      regex = /(?:^|[^\w])C\+\+(?=[^\w]|$)/i;
    } else if (tech === "C#") {
      regex = /(?:^|[^\w])C#(?=[^\w]|$)/i;
    } else if (tech === "Go") {
      regex = /\bGo\b/;
    } else if (tech === "Next.js") {
      regex = /\bNext(?:\.js)?\b/i;
    } else if (tech === "Node.js") {
      regex = /\bNode(?:\.js)?\b/i;
    } else if (tech === "Vue" || tech === "Vue.js") {
      regex = /\bVue(?:\.js)?\b/i;
    } else if (tech === "PostgreSQL" || tech === "Postgres") {
      regex = /\bPostgres(?:QL)?\b/i;
    } else if (tech === "Tailwind CSS" || tech === "Tailwind") {
      regex = /\bTailwind(?:\s*CSS)?\b/i;
    } else if (tech === "GitHub Actions") {
      regex = /\bGitHub\s+Actions\b/i;
    } else if (tech === "CI/CD") {
      regex = /\bCI\/CD\b/i;
    } else {
      const escaped = tech.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      regex = new RegExp(`\\b${escaped}\\b`, "i");
    }

    if (regex.test(text)) {
      found.add(tech);
    }
  }

  for (const skillLine of additionalSkills) {
    const colonIdx = skillLine.indexOf(":");
    const content = colonIdx > 0 && colonIdx < 35 ? skillLine.slice(colonIdx + 1) : skillLine;
    const tokens = splitSkillList(content);
    for (const token of tokens) {
      if (token.length > 1 && token.length < 45 && !/\s{3,}/.test(token)) {
        found.add(token);
      }
    }
  }

  return Array.from(found);
}

describe("extractTechnologies precompiled matcher parity", () => {
  it("matches every catalog entry individually with exact parity", () => {
    for (const tech of COMMON_TECH_CATALOG) {
      expect(extractTechnologies(tech)).toEqual(referenceExtractTechnologies(tech));
      expect(extractTechnologies(`Built with ${tech} in production.`)).toEqual(
        referenceExtractTechnologies(`Built with ${tech} in production.`)
      );
    }
  });

  it("preserves case sensitivity for Go while remaining case-insensitive for other techs", () => {
    expect(extractTechnologies("We go fast and GO far")).toEqual([]);
    expect(extractTechnologies("Built microservices in Go and golang")).toEqual(["Golang", "Go"]);
    expect(extractTechnologies("go to Go services")).toEqual(["Go"]);
    expect(extractTechnologies("typescript, react, postgresql, docker")).toEqual([
      "TypeScript",
      "React",
      "PostgreSQL",
      "Postgres",
      "Docker",
    ]);
  });

  it("preserves exact symbol and word boundaries for C++, C#, ASP.NET, CI/CD, and Node.js", () => {
    const edgeCases = [
      "C++",
      "C#",
      "c++ and c#",
      "C/C++",
      "C++/C#",
      "C#/C++",
      "(C++), [C#]",
      "C++17 and C#10",
      "AC++ and _C#",
      "ASP.NET Core",
      "asp.net",
      "ASPxNET and ASP.NETCore",
      ".NET",
      "CI/CD pipelines and ci/cd automation",
      "Node.js and Node runtime and Node.js20",
      "Next.js and Next and Next.js14",
      "Vue.js and Vue",
      "Postgres and PostgreSQL",
      "Tailwind",
      "TailwindCSS",
      "Tailwind CSS",
      "Tailwind   CSS",
      "Tailwind\nCSS",
      "Ruby on Rails",
      "ruby ON rails",
      "Ruby",
      "GitHub Actions",
      "GitHub   Actions",
      "GitHub\nActions",
      "Spring Boot",
      "Spring  Boot",
    ];

    for (const sample of edgeCases) {
      expect(extractTechnologies(sample), `Mismatch on input: ${JSON.stringify(sample)}`).toEqual(
        referenceExtractTechnologies(sample)
      );
    }
  });

  it("preserves exact COMMON_TECH_CATALOG output ordering regardless of text appearance order", () => {
    const reverseOrderText =
      "RAG, LLM, Docker, Redis, Ruby on Rails, Node.js, React, C#, C++, Go, Python, TypeScript";
    expect(extractTechnologies(reverseOrderText)).toEqual(
      referenceExtractTechnologies(reverseOrderText)
    );
    expect(extractTechnologies(reverseOrderText)).toEqual([
      "TypeScript",
      "Python",
      "Go",
      "C++",
      "C#",
      "Ruby",
      "React",
      "Node.js",
      "Ruby on Rails",
      "Redis",
      "Docker",
      "LLM",
      "RAG",
    ]);
  });

  it("deduplicates across repeated mentions in text and additionalSkills while preserving order", () => {
    const text = "React, react, REACT, Node.js, Node, C++, C++, PostgreSQL, Postgres";
    const additionalSkills = [
      "Languages: TypeScript, C++, .NET, Go",
      "Frameworks: React, Node.js, ASP.NET, Tailwind CSS",
    ];
    expect(extractTechnologies(text, additionalSkills)).toEqual(
      referenceExtractTechnologies(text, additionalSkills)
    );
  });

  it("maintains stateless behavior across repeated calls including empty and no-match inputs", () => {
    expect(extractTechnologies("")).toEqual([]);
    expect(extractTechnologies("General leadership and communication skills")).toEqual([]);
    expect(extractTechnologies("Built with Rust and Docker")).toEqual(["Rust", "Docker"]);
    expect(extractTechnologies("Built with Rust and Docker")).toEqual(["Rust", "Docker"]);
    expect(extractTechnologies("")).toEqual([]);
  });
});
