import { JobRequirements } from "@/lib/jd-parser/types";
import { EvidenceItemWithBullets } from "@/lib/matching/matcher";
import { resolveSkillMatch } from "@packages/core/scoring/calculateMatchScore";

export interface CompatibilityResult {
  overallScore: number; // 0 - 100
  requiredScore: number; // 0 - 100
  preferredScore: number; // 0 - 100
  matchedSkills: string[];
  missingSkills: string[];
  matchedPreferred: string[];
  missingPreferred: string[];
  matchedEvidenceCount: number;
  totalRequiredCount: number;
  totalPreferredCount: number;
  compatibilityTier: "HIGH" | "MEDIUM" | "LOW";
}

const COMMON_SYNONYMS: Record<string, string[]> = {
  go: ["golang"],
  golang: ["go"],
  react: ["react.js", "reactjs"],
  "react.js": ["react", "reactjs"],
  postgres: ["postgresql", "psql"],
  postgresql: ["postgres", "psql"],
  node: ["node.js", "nodejs"],
  "node.js": ["node", "nodejs"],
  typescript: ["ts"],
  javascript: ["js"],
  k8s: ["kubernetes"],
  kubernetes: ["k8s"],
  aws: ["amazon web services"],
  gcp: ["google cloud", "google cloud platform"],
  azure: ["microsoft azure"],
  docker: ["containers", "containerization"],
  rest: ["restful", "restful apis", "rest api"],
};

function normalizeSkill(skill: string): string {
  return skill.toLowerCase().trim().replace(/[-_]/g, " ");
}

function skillsMatch(skillA: string, skillB: string): boolean {
  const a = normalizeSkill(skillA);
  const b = normalizeSkill(skillB);

  if (!a || !b) return false;
  if (a === b) return true;

  const emptyEvidenceMap = new Map<string, { evidenceId: string; bulletId?: string; evidenceTitle: string }>();
  const resolved = resolveSkillMatch(b, emptyEvidenceMap, new Set([a]));
  if (resolved.matchType !== "missing") return true;

  const reverseResolved = resolveSkillMatch(a, emptyEvidenceMap, new Set([b]));
  if (reverseResolved.matchType !== "missing") return true;

  const synonyms = Object.hasOwn(COMMON_SYNONYMS, a) ? COMMON_SYNONYMS[a] : [];
  if (synonyms.some((syn) => normalizeSkill(syn) === b)) {
    return true;
  }

  const synonymsB = Object.hasOwn(COMMON_SYNONYMS, b) ? COMMON_SYNONYMS[b] : [];
  if (synonymsB.some((syn) => normalizeSkill(syn) === a)) {
    return true;
  }

  return false;
}

/**
 * Fast deterministic compatibility calculation between candidate skills/evidence and job requirements.
 */
export function calculateJobCompatibility(
  requirements: JobRequirements | null | undefined,
  candidateSkills: string[],
  evidenceItems: EvidenceItemWithBullets[] = []
): CompatibilityResult {
  return createCompatibilityScorer(candidateSkills, evidenceItems)(requirements);
}

/** Reuse skill matches across postings for one viewer, never across requests. */
export function createCompatibilityScorer(
  candidateSkills: string[],
  evidenceItems: EvidenceItemWithBullets[] = []
) {
  const activeEvidence = evidenceItems.filter((e) => e.status !== "archived");

  const evidenceBySkill = new Map<string, Set<number>>();
  function addSkill(skill: string, itemIndex?: number) {
    if (!skill?.trim()) return;
    const key = normalizeSkill(skill);
    const items = evidenceBySkill.get(key) ?? new Set<number>();
    if (itemIndex !== undefined) items.add(itemIndex);
    evidenceBySkill.set(key, items);
  }
  for (const skill of candidateSkills) addSkill(skill);
  activeEvidence.forEach((item, index) => {
    for (const tag of item.tags || []) addSkill(tag, index);
    for (const bullet of item.bullets || []) {
      for (const tech of bullet.technologies || []) addSkill(tech, index);
    }
  });

  // A skill can be known without a supporting evidence item. Cache misses too.
  const matches = new Map<string, Set<number> | null>();
  function supportFor(skill: string) {
    if (!evidenceBySkill.size) return null;
    const key = normalizeSkill(skill);
    if (matches.has(key)) return matches.get(key);
    let support: Set<number> | null = null;
    for (const [candidate, items] of evidenceBySkill) {
      if (!skillsMatch(candidate, key)) continue;
      support ??= new Set<number>();
      for (const index of items) support.add(index);
    }
    matches.set(key, support);
    return support;
  }

  return (requirements: JobRequirements | null | undefined): CompatibilityResult => {
    const reqSkills = requirements?.requiredSkills || [];
    const prefSkills = requirements?.preferredSkills || [];
    const matchedEvidence = new Set<number>();
    function matchesSkill(skill: string) {
      const support = supportFor(skill);
      if (!support) return false;
      for (const index of support) matchedEvidence.add(index);
      return true;
    }

    // Evaluate required skills
    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];

    for (const req of reqSkills) {
      const isMatched = matchesSkill(req);
      if (isMatched) {
        matchedSkills.push(req);
      } else {
        missingSkills.push(req);
      }
    }

    // Evaluate preferred skills
    const matchedPreferred: string[] = [];
    const missingPreferred: string[] = [];

    for (const pref of prefSkills) {
      const isMatched = matchesSkill(pref);
      if (isMatched) {
        matchedPreferred.push(pref);
      } else {
        missingPreferred.push(pref);
      }
    }

    // Calculate scores
    const requiredScore =
      reqSkills.length > 0 ? Math.round((matchedSkills.length / reqSkills.length) * 100) : 80;

    const preferredScore =
      prefSkills.length > 0 ? Math.round((matchedPreferred.length / prefSkills.length) * 100) : 70;

    // Weight required skills 80%, preferred 20%
    let overallScore = 0;
    if (reqSkills.length > 0 && prefSkills.length > 0) {
      overallScore = Math.round(requiredScore * 0.8 + preferredScore * 0.2);
      if (requiredScore === 100 && overallScore < 80) {
        overallScore = 80;
      }
    } else if (reqSkills.length > 0) {
      overallScore = requiredScore;
    } else if (prefSkills.length > 0) {
      overallScore = preferredScore;
    } else {
      overallScore = 75;
    }

    const compatibilityTier =
      overallScore >= 80 ? "HIGH" : overallScore >= 60 ? "MEDIUM" : "LOW";

    return {
      overallScore,
      requiredScore,
      preferredScore,
      matchedSkills,
      missingSkills,
      matchedPreferred,
      missingPreferred,
      matchedEvidenceCount: matchedEvidence.size,
      totalRequiredCount: reqSkills.length,
      totalPreferredCount: prefSkills.length,
      compatibilityTier,
    };
  };
}

export type FitStatus = "pending" | "parse-failed" | "missing-requirements" | "missing-evidence" | "scored";
export type DiscoverCompatibility = Omit<CompatibilityResult, "requiredScore" | "preferredScore"> & {
  requiredScore: number | null;
  preferredScore: number | null;
};

// Keep legacy arithmetic local to the engine. Only real components reach Discover.
export function discoverFit(
  requirements: JobRequirements | null,
  hasEvidence: boolean,
  score: ReturnType<typeof createCompatibilityScorer>,
  parseFailed = false,
): { fitStatus: FitStatus; compatibility?: DiscoverCompatibility } {
  if (parseFailed) return { fitStatus: "parse-failed" };
  if (!requirements) return { fitStatus: "pending" };
  if (!requirements.requiredSkills.length && !requirements.preferredSkills.length) {
    return { fitStatus: "missing-requirements" };
  }
  if (!hasEvidence) return { fitStatus: "missing-evidence" };
  const result = score(requirements);
  return {
    fitStatus: "scored",
    compatibility: {
      ...result,
      requiredScore: result.totalRequiredCount ? result.requiredScore : null,
      preferredScore: result.totalPreferredCount ? result.preferredScore : null,
    },
  };
}

// Eligibility precedes arithmetic, even if a caller has cached numeric defaults.
export function meetsFitThreshold(
  status: FitStatus,
  minimum: number,
  skillFit?: number,
  blended?: number,
): boolean {
  if (!(minimum > 0)) return true;
  return status === "scored" && ((skillFit ?? -1) >= minimum || (blended ?? -1) >= minimum);
}
