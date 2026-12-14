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
  /** Optional 32-bit SWAR bitmask fast path when active evidence count <= 31 */
  maskBySkill?: Map<string, number>;
  rawMaskCache?: Map<string, number>;
}

function popcount32(x: number): number {
  let v = x - ((x >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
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
 * Symmetric 1-hop equivalence map combining FRAMEWORK_ALIAS_MAP and COMMON_SYNONYMS.
 * Preserves the exact original `skillsMatch` semantics (1-hop framework alias or synonym in
 * either direction without transitive bridging such as React -> JavaScript -> Angular).
 */
const SKILL_EQUIVALENTS: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  const link = (rawA: string, rawB: string) => {
    const a = normalizeSkill(rawA);
    const b = normalizeSkill(rawB);
    if (!a || !b || a === b) return;
    let setA = map.get(a);
    if (!setA) {
      setA = new Set<string>();
      map.set(a, setA);
    }
    setA.add(b);
    let setB = map.get(b);
    if (!setB) {
      setB = new Set<string>();
      map.set(b, setB);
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
  return map;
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

  let maskBySkill: Map<string, number> | undefined;
  let rawMaskCache: Map<string, number> | undefined;
  if (activeIdx <= 31) {
    const KNOWN_BIT = 0x80000000;
    maskBySkill = new Map<string, number>();
    rawMaskCache = new Map<string, number>();
    for (const skill of expandedSkills) {
      let mask = KNOWN_BIT;
      const evSet = evidenceBySkill.get(skill);
      if (evSet) {
        for (const idx of evSet) {
          mask |= 1 << idx;
        }
      }
      maskBySkill.set(skill, mask);
    }
  }

  return { expandedSkills, evidenceBySkill, maskBySkill, rawMaskCache };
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

  const index =
    preparedIndex ?? prepareCandidateCompatibilityIndex(candidateSkills, evidenceItems);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  const matchedPreferred: string[] = [];
  const missingPreferred: string[] = [];
  let matchedEvidenceCount = 0;

  if (index.maskBySkill && index.rawMaskCache) {
    const { maskBySkill, rawMaskCache } = index;
    const EVIDENCE_MASK = 0x7fffffff;
    const hasAny = maskBySkill.size > 0;
    let matchedEvidenceMask = 0;

    const lookupMask = (skill: string): number => {
      if (!hasAny) return 0;
      const cached = rawMaskCache.get(skill);
      if (cached !== undefined) return cached;
      const norm = normalizeSkill(skill);
      const mask = norm ? (maskBySkill.get(norm) ?? 0) : 0;
      rawMaskCache.set(skill, mask);
      return mask;
    };

    for (let i = 0; i < reqSkills.length; i++) {
      const req = reqSkills[i]!;
      const mask = lookupMask(req);
      if (mask !== 0) {
        matchedSkills.push(req);
        matchedEvidenceMask |= mask & EVIDENCE_MASK;
      } else {
        missingSkills.push(req);
      }
    }

    for (let i = 0; i < prefSkills.length; i++) {
      const pref = prefSkills[i]!;
      const mask = lookupMask(pref);
      if (mask !== 0) {
        matchedPreferred.push(pref);
        matchedEvidenceMask |= mask & EVIDENCE_MASK;
      } else {
        missingPreferred.push(pref);
      }
    }

    matchedEvidenceCount = matchedEvidenceMask === 0 ? 0 : popcount32(matchedEvidenceMask);
  } else {
    const { expandedSkills, evidenceBySkill } = index;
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

    matchedEvidenceCount = matchedEvidenceIndices.size;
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
    matchedEvidenceCount,
    totalRequiredCount: reqSkills.length,
    totalPreferredCount: prefSkills.length,
    compatibilityTier,
  };
}
