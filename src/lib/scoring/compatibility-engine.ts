import { JobRequirements } from "@/lib/jd-parser/types";
import { EvidenceItemWithBullets } from "@/lib/matching/matcher";
import { FRAMEWORK_ALIAS_MAP } from "@packages/core/scoring/calculateMatchScore";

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

export interface PreparedCandidateCompatibilityIndex {
  expandedSkills: Set<string>;
  evidenceBySkill: Map<string, Set<number>>;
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

/**
 * Symmetric transitive equivalence map combining FRAMEWORK_ALIAS_MAP and COMMON_SYNONYMS.
 * Built once at module load so skill matching is an O(1) Set/Map lookup with zero per-call allocations.
 */
const SKILL_EQUIVALENTS: Map<string, Set<string>> = (() => {
  const adjacency = new Map<string, Set<string>>();
  const link = (rawA: string, rawB: string) => {
    const a = normalizeSkill(rawA);
    const b = normalizeSkill(rawB);
    if (!a || !b || a === b) return;
    let setA = adjacency.get(a);
    if (!setA) {
      setA = new Set<string>();
      adjacency.set(a, setA);
    }
    setA.add(b);
    let setB = adjacency.get(b);
    if (!setB) {
      setB = new Set<string>();
      adjacency.set(b, setB);
    }
    setB.add(a);
  };

  for (const [key, impliedList] of Object.entries(FRAMEWORK_ALIAS_MAP)) {
    for (const implied of impliedList) {
      link(key, implied);
    }
  }
  for (const [key, synList] of Object.entries(COMMON_SYNONYMS)) {
    for (const syn of synList) {
      link(key, syn);
    }
  }

  // Compute transitive closure via BFS per connected component
  const closure = new Map<string, Set<string>>();
  const visited = new Set<string>();
  for (const start of adjacency.keys()) {
    if (visited.has(start)) continue;
    const component: string[] = [];
    const queue: string[] = [start];
    visited.add(start);
    while (queue.length > 0) {
      const node = queue.shift()!;
      component.push(node);
      const neighbors = adjacency.get(node);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    for (const member of component) {
      const others = new Set<string>();
      for (const peer of component) {
        if (peer !== member) others.add(peer);
      }
      closure.set(member, others);
    }
  }
  return closure;
})();

function addSkillWithEquivalents(target: Set<string>, rawSkill: string): void {
  const norm = normalizeSkill(rawSkill);
  if (!norm) return;
  target.add(norm);
  const equivalents = SKILL_EQUIVALENTS.get(norm);
  if (equivalents) {
    for (const eq of equivalents) {
      target.add(eq);
    }
  }
}

function indexEvidenceSkill(
  evidenceBySkill: Map<string, Set<number>>,
  rawSkill: string,
  evidenceIndex: number
): void {
  const norm = normalizeSkill(rawSkill);
  if (!norm) return;
  let set = evidenceBySkill.get(norm);
  if (!set) {
    set = new Set<number>();
    evidenceBySkill.set(norm, set);
  }
  set.add(evidenceIndex);

  const equivalents = SKILL_EQUIVALENTS.get(norm);
  if (equivalents) {
    for (const eq of equivalents) {
      let eqSet = evidenceBySkill.get(eq);
      if (!eqSet) {
        eqSet = new Set<number>();
        evidenceBySkill.set(eq, eqSet);
      }
      eqSet.add(evidenceIndex);
    }
  }
}

/**
 * Pre-expands candidate skills and evidence items with aliases/synonyms once per request,
 * allowing batch scoring across hundreds of jobs in O(R + P) per job.
 */
export function prepareCandidateCompatibilityIndex(
  candidateSkills: string[],
  evidenceItems: EvidenceItemWithBullets[] = []
): PreparedCandidateCompatibilityIndex {
  const expandedSkills = new Set<string>();
  const evidenceBySkill = new Map<string, Set<number>>();

  for (const s of candidateSkills) {
    if (s) addSkillWithEquivalents(expandedSkills, s);
  }

  let activeIdx = 0;
  for (const item of evidenceItems) {
    if (item.status === "archived") continue;
    const idx = activeIdx++;
    if (item.tags) {
      for (const tag of item.tags) {
        if (tag) {
          addSkillWithEquivalents(expandedSkills, tag);
          indexEvidenceSkill(evidenceBySkill, tag, idx);
        }
      }
    }
    if (item.bullets) {
      for (const bullet of item.bullets) {
        if (bullet.technologies) {
          for (const tech of bullet.technologies) {
            if (tech) {
              addSkillWithEquivalents(expandedSkills, tech);
              indexEvidenceSkill(evidenceBySkill, tech, idx);
            }
          }
        }
      }
    }
  }

  return { expandedSkills, evidenceBySkill };
}

/**
 * Fast deterministic compatibility calculation between candidate skills/evidence and job requirements.
 */
export function calculateJobCompatibility(
  requirements: JobRequirements | null | undefined,
  candidateSkills: string[],
  evidenceItems: EvidenceItemWithBullets[] = [],
  preparedIndex?: PreparedCandidateCompatibilityIndex
): CompatibilityResult {
  const reqSkills = requirements?.requiredSkills || [];
  const prefSkills = requirements?.preferredSkills || [];

  const { expandedSkills, evidenceBySkill } =
    preparedIndex ?? prepareCandidateCompatibilityIndex(candidateSkills, evidenceItems);

  // Evaluate required skills
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  const matchedEvidenceIndices = new Set<number>();

  for (const req of reqSkills) {
    const norm = normalizeSkill(req);
    if (norm && expandedSkills.has(norm)) {
      matchedSkills.push(req);
      const indices = evidenceBySkill.get(norm);
      if (indices) {
        for (const idx of indices) matchedEvidenceIndices.add(idx);
      }
    } else {
      missingSkills.push(req);
    }
  }

  // Evaluate preferred skills
  const matchedPreferred: string[] = [];
  const missingPreferred: string[] = [];

  for (const pref of prefSkills) {
    const norm = normalizeSkill(pref);
    if (norm && expandedSkills.has(norm)) {
      matchedPreferred.push(pref);
      const indices = evidenceBySkill.get(norm);
      if (indices) {
        for (const idx of indices) matchedEvidenceIndices.add(idx);
      }
    } else {
      missingPreferred.push(pref);
    }
  }

  // Calculate scores
  const requiredScore =
    reqSkills.length > 0 ? Math.round((matchedSkills.length / reqSkills.length) * 100) : 80;

  const preferredScore =
    prefSkills.length > 0 ? Math.round((matchedPreferred.length / prefSkills.length) * 100) : 70;

  const matchedEvidenceCount = matchedEvidenceIndices.size;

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
    matchedEvidenceCount,
    totalRequiredCount: reqSkills.length,
    totalPreferredCount: prefSkills.length,
    compatibilityTier,
  };
}
