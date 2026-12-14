import {
  MatchScoreResult,
  SkillEvidenceLink,
} from "@packages/schema/matchScore";

export interface CandidateEvidenceInput {
  skills?: string[];
  totalYoe?: number;
  evidenceItems?: {
    id: string;
    title: string;
    tags?: string[] | string;
    bullets?: {
      id?: string;
      text?: string;
      technologies?: string[] | string;
    }[];
  }[];
}

export interface JobRequirementInput {
  requiredSkills: string[];
  preferredSkills?: string[];
  tools?: string[];
  requiredYoe?: number;
}

/**
 * Known tech & framework alias/implication mapping.
 * E.g. Next.js implies React and JavaScript/TypeScript.
 * PostgreSQL implies SQL and relational database.
 */
export const FRAMEWORK_ALIAS_MAP: Record<string, string[]> = {
  "next.js": ["react", "javascript", "typescript"],
  nextjs: ["react", "javascript", "typescript"],
  react: ["javascript"],
  vue: ["javascript"],
  vuejs: ["javascript"],
  angular: ["typescript", "javascript"],
  fastapi: ["python", "restful apis"],
  django: ["python"],
  flask: ["python"],
  express: ["node.js", "javascript"],
  "express.js": ["node.js", "javascript"],
  nestjs: ["node.js", "typescript"],
  "spring boot": ["java", "spring"],
  spring: ["java"],
  kubernetes: ["docker", "containerization"],
  k8s: ["docker", "containerization", "kubernetes"],
  postgresql: ["sql", "relational database", "postgres"],
  postgres: ["sql", "relational database", "postgresql"],
  mysql: ["sql", "relational database"],
  sqlite: ["sql", "relational database"],
  pytorch: ["python", "machine learning"],
  tensorflow: ["python", "machine learning"],
  vitest: ["jest", "testing", "unit test"],
  playwright: ["cypress", "testing", "e2e"],
};

function normalizeSkill(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * Extracts all verified skills with their evidence provenance from the candidate Evidence Bank.
 */
function extractEvidenceBankSkills(candidate: CandidateEvidenceInput): Map<
  string,
  { evidenceId: string; bulletId?: string; evidenceTitle: string }
> {
  const verifiedMap = new Map<
    string,
    { evidenceId: string; bulletId?: string; evidenceTitle: string }
  >();

  if (!candidate.evidenceItems) return verifiedMap;

  for (const item of candidate.evidenceItems) {
    // Parse tags
    let tags: string[] = [];
    if (Array.isArray(item.tags)) {
      tags = item.tags;
    } else if (typeof item.tags === "string") {
      try {
        tags = JSON.parse(item.tags);
      } catch {
        tags = item.tags.split(",").map((t) => t.trim());
      }
    }

    for (const tag of tags) {
      if (tag) {
        verifiedMap.set(normalizeSkill(tag), {
          evidenceId: item.id,
          evidenceTitle: item.title,
        });
      }
    }

    // Parse bullet technologies
    if (item.bullets) {
      for (const b of item.bullets) {
        let techs: string[] = [];
        if (Array.isArray(b.technologies)) {
          techs = b.technologies;
        } else if (typeof b.technologies === "string") {
          try {
            techs = JSON.parse(b.technologies);
          } catch {
            techs = b.technologies.split(",").map((t) => t.trim());
          }
        }

        for (const tech of techs) {
          if (tech) {
            verifiedMap.set(normalizeSkill(tech), {
              evidenceId: item.id,
              bulletId: b.id,
              evidenceTitle: item.title,
            });
          }
        }
      }
    }
  }

  return verifiedMap;
}

/**
 * Checks whether a candidate possesses a given target skill, either directly,
 * via framework alias implication, or as an unverified candidate claim.
 */
export function resolveSkillMatch(
  targetSkill: string,
  verifiedEvidenceMap: Map<string, { evidenceId: string; bulletId?: string; evidenceTitle: string }>,
  candidateRawSkills: Set<string>
): SkillEvidenceLink {
  const normTarget = normalizeSkill(targetSkill);

  // 1. Exact match in verified Evidence Bank
  if (verifiedEvidenceMap.has(normTarget)) {
    const record = verifiedEvidenceMap.get(normTarget)!;
    return {
      skill: targetSkill,
      matchType: "exact",
      matchedEvidenceId: record.evidenceId,
      matchedBulletId: record.bulletId,
      evidenceTitle: record.evidenceTitle,
      verified: true,
      notes: `Verified in Evidence Bank (${record.evidenceTitle})`,
    };
  }

  // 2. Transitive alias match in verified Evidence Bank (e.g. candidate has Next.js which implies React)
  for (const [candidateSkill, record] of verifiedEvidenceMap.entries()) {
    const implied = FRAMEWORK_ALIAS_MAP[candidateSkill];
    if (implied && implied.includes(normTarget)) {
      return {
        skill: targetSkill,
        matchType: "alias",
        matchedEvidenceId: record.evidenceId,
        matchedBulletId: record.bulletId,
        aliasChain: [candidateSkill, targetSkill],
        evidenceTitle: record.evidenceTitle,
        verified: true,
        notes: `Inferred via ${candidateSkill} in Evidence Bank (${record.evidenceTitle})`,
      };
    }
  }

  // 3. Listed in raw skills but lacks Evidence Bank citation (ungrounded claim - penalized)
  if (candidateRawSkills.has(normTarget)) {
    return {
      skill: targetSkill,
      matchType: "exact",
      verified: false,
      notes: "Listed in resume skills but not backed by Evidence Bank project",
    };
  }

  // 4. Also check alias in raw skills
  for (const rawSkill of candidateRawSkills) {
    const implied = FRAMEWORK_ALIAS_MAP[rawSkill];
    if (implied && implied.includes(normTarget)) {
      return {
        skill: targetSkill,
        matchType: "alias",
        aliasChain: [rawSkill, targetSkill],
        verified: false,
        notes: `Inferred via ${rawSkill} but unbacked by Evidence Bank citation`,
      };
    }
  }

  // 5. Missing requirement
  return {
    skill: targetSkill,
    matchType: "missing",
    verified: false,
    notes: "Missing from both Evidence Bank and resume skills",
  };
}

type VerifiedEvidenceRecord = {
  evidenceId: string;
  bulletId?: string;
  evidenceTitle: string;
};

function resolveSkillMatchIndexed(
  targetSkill: string,
  verifiedEvidenceMap: Map<string, VerifiedEvidenceRecord>,
  verifiedAliasMap: Map<string, { candidateSkill: string; record: VerifiedEvidenceRecord }>,
  candidateRawSkills: Set<string>,
  rawAliasMap: Map<string, string>
): SkillEvidenceLink {
  const normTarget = normalizeSkill(targetSkill);

  // 1. Exact match in verified Evidence Bank
  const exactRecord = verifiedEvidenceMap.get(normTarget);
  if (exactRecord) {
    return {
      skill: targetSkill,
      matchType: "exact",
      matchedEvidenceId: exactRecord.evidenceId,
      matchedBulletId: exactRecord.bulletId,
      evidenceTitle: exactRecord.evidenceTitle,
      verified: true,
      notes: `Verified in Evidence Bank (${exactRecord.evidenceTitle})`,
    };
  }

  // 2. Transitive alias match in verified Evidence Bank (O(1) pre-expanded lookup)
  const verifiedAlias = verifiedAliasMap.get(normTarget);
  if (verifiedAlias) {
    return {
      skill: targetSkill,
      matchType: "alias",
      matchedEvidenceId: verifiedAlias.record.evidenceId,
      matchedBulletId: verifiedAlias.record.bulletId,
      aliasChain: [verifiedAlias.candidateSkill, targetSkill],
      evidenceTitle: verifiedAlias.record.evidenceTitle,
      verified: true,
      notes: `Inferred via ${verifiedAlias.candidateSkill} in Evidence Bank (${verifiedAlias.record.evidenceTitle})`,
    };
  }

  // 3. Listed in raw skills but lacks Evidence Bank citation (ungrounded claim - penalized)
  if (candidateRawSkills.has(normTarget)) {
    return {
      skill: targetSkill,
      matchType: "exact",
      verified: false,
      notes: "Listed in resume skills but not backed by Evidence Bank project",
    };
  }

  // 4. Alias in raw skills (O(1) pre-expanded lookup)
  const rawAliasSource = rawAliasMap.get(normTarget);
  if (rawAliasSource) {
    return {
      skill: targetSkill,
      matchType: "alias",
      aliasChain: [rawAliasSource, targetSkill],
      verified: false,
      notes: `Inferred via ${rawAliasSource} but unbacked by Evidence Bank citation`,
    };
  }

  // 5. Missing requirement
  return {
    skill: targetSkill,
    matchType: "missing",
    verified: false,
    notes: "Missing from both Evidence Bank and resume skills",
  };
}

interface PreparedCandidateIndex {
  verifiedMap: Map<string, VerifiedEvidenceRecord>;
  verifiedAliasMap: Map<string, { candidateSkill: string; record: VerifiedEvidenceRecord }>;
  rawSkillsSet: Set<string>;
  rawAliasMap: Map<string, string>;
  totalYoe: number;
}

function prepareCandidateIndex(candidate: CandidateEvidenceInput): PreparedCandidateIndex {
  const verifiedMap = extractEvidenceBankSkills(candidate);
  const rawSkillsSet = new Set<string>();
  const skills = candidate.skills;
  if (skills) {
    for (let i = 0; i < skills.length; i++) {
      rawSkillsSet.add(normalizeSkill(skills[i]!));
    }
  }

  const verifiedAliasMap = new Map<
    string,
    { candidateSkill: string; record: VerifiedEvidenceRecord }
  >();
  for (const [candidateSkill, record] of verifiedMap.entries()) {
    const implied = FRAMEWORK_ALIAS_MAP[candidateSkill];
    if (!implied) continue;
    for (let i = 0; i < implied.length; i++) {
      const target = implied[i]!;
      if (!verifiedAliasMap.has(target)) {
        verifiedAliasMap.set(target, { candidateSkill, record });
      }
    }
  }

  const rawAliasMap = new Map<string, string>();
  for (const rawSkill of rawSkillsSet) {
    const implied = FRAMEWORK_ALIAS_MAP[rawSkill];
    if (!implied) continue;
    for (let i = 0; i < implied.length; i++) {
      const target = implied[i]!;
      if (!rawAliasMap.has(target)) {
        rawAliasMap.set(target, rawSkill);
      }
    }
  }

  return {
    verifiedMap,
    verifiedAliasMap,
    rawSkillsSet,
    rawAliasMap,
    totalYoe: candidate.totalYoe ?? 0,
  };
}

function scoreWithPreparedCandidate(
  job: JobRequirementInput,
  index: PreparedCandidateIndex
): MatchScoreResult {
  const { verifiedMap, verifiedAliasMap, rawSkillsSet, rawAliasMap, totalYoe: candYoe } = index;

  const explanationDerivation: string[] = [];
  const matchedSkills: SkillEvidenceLink[] = [];
  const matchedSkillKeys = new Set<string>();
  const missingRequiredSkills: string[] = [];
  const ungroundedSkillNames: string[] = [];

  // ----------------------------------------------------
  // 1. Core Stack Score (50% Weight)
  // ----------------------------------------------------
  const rawRequiredList = job.requiredSkills || [];
  const seenRelevant = new Set<string>();
  let requiredCount = 0;
  let earnedCore = 0;
  let verifiedRelevantCount = 0;

  for (let i = 0; i < rawRequiredList.length; i++) {
    const r = rawRequiredList[i]!;
    const trimmed = r.trim();
    const norm = trimmed.toLowerCase();
    if (!norm || seenRelevant.has(norm)) continue;
    seenRelevant.add(norm);
    requiredCount++;

    const match = resolveSkillMatchIndexed(
      trimmed,
      verifiedMap,
      verifiedAliasMap,
      rawSkillsSet,
      rawAliasMap
    );
    matchedSkills.push(match);
    matchedSkillKeys.add(norm);

    if (match.verified) {
      verifiedRelevantCount++;
      earnedCore += match.matchType === "exact" ? 1.0 : 0.85;
    } else if (match.matchType !== "missing") {
      earnedCore += 0.40;
      ungroundedSkillNames.push(match.skill);
    } else {
      missingRequiredSkills.push(trimmed);
    }
  }

  const coreStackPoints =
    requiredCount === 0 ? 100 : Math.round((earnedCore / requiredCount) * 100);

  // ----------------------------------------------------
  // 2. Seniority Score (20% Weight)
  // ----------------------------------------------------
  const reqYoe = job.requiredYoe ?? 0;
  let seniorityScore = 100;

  if (reqYoe > 0) {
    if (candYoe >= reqYoe) {
      seniorityScore = 100;
    } else {
      seniorityScore = Math.min(100, Math.max(0, Math.round((candYoe / reqYoe) * 100)));
    }
  }

  // ----------------------------------------------------
  // 3. Tools Score (15% Weight) — fused with Evidence Coverage
  // ----------------------------------------------------
  const seenTools = new Set<string>();
  let toolCount = 0;
  let earnedTools = 0;

  const processToolSource = (src?: string[]) => {
    if (!src) return;
    for (let i = 0; i < src.length; i++) {
      const t = src[i]!;
      const trimmed = t.trim();
      const norm = trimmed.toLowerCase();
      if (!norm || seenTools.has(norm)) continue;
      seenTools.add(norm);
      toolCount++;

      const match = resolveSkillMatchIndexed(
        trimmed,
        verifiedMap,
        verifiedAliasMap,
        rawSkillsSet,
        rawAliasMap
      );
      if (!matchedSkillKeys.has(norm)) {
        matchedSkillKeys.add(norm);
        matchedSkills.push(match);
        if (!match.verified && match.matchType !== "missing") {
          ungroundedSkillNames.push(match.skill);
        }
      }
      if (!seenRelevant.has(norm)) {
        seenRelevant.add(norm);
        if (match.verified) verifiedRelevantCount++;
      }

      if (match.matchType === "exact" && match.verified) {
        earnedTools += 1.0;
      } else if (match.matchType === "alias" && match.verified) {
        earnedTools += 0.85;
      } else if (match.matchType !== "missing" && !match.verified) {
        earnedTools += 0.50;
      }
    }
  };

  processToolSource(job.tools);
  processToolSource(job.preferredSkills);

  const toolsScore =
    toolCount > 0 ? Math.round((earnedTools / toolCount) * 100) : 100;

  // ----------------------------------------------------
  // 4. Evidence Coverage Score (15% Weight)
  // ----------------------------------------------------
  const totalRelevantCount = seenRelevant.size;
  const evidenceCoverageScore =
    totalRelevantCount > 0
      ? Math.round((verifiedRelevantCount / totalRelevantCount) * 100)
      : 100;

  // ----------------------------------------------------
  // 5. Composite Score Calculation
  // Formula: Composite = 0.50(CoreStack) + 0.20(Seniority) + 0.15(Tools) + 0.15(EvidenceCoverage)
  // ----------------------------------------------------
  const compositeScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        0.50 * coreStackPoints +
          0.20 * seniorityScore +
          0.15 * toolsScore +
          0.15 * evidenceCoverageScore
      )
    )
  );

  // ----------------------------------------------------
  // Explanation Derivation Generation
  // ----------------------------------------------------
  const coreContribution = (0.50 * coreStackPoints).toFixed(1);
  const seniorityContribution = (0.20 * seniorityScore).toFixed(1);
  const toolsContribution = (0.15 * toolsScore).toFixed(1);
  const coverageContribution = (0.15 * evidenceCoverageScore).toFixed(1);

  explanationDerivation.push(
    `+${coreContribution} pts (Core Stack: 50% weight) — ${coreStackPoints}/100 based on ${requiredCount} required skills`
  );

  if (reqYoe > 0) {
    if (candYoe >= reqYoe) {
      explanationDerivation.push(
        `+${seniorityContribution} pts (Seniority: 20% weight) — Candidate ${candYoe} YOE meets ${reqYoe} YOE required`
      );
    } else {
      const yoeDelta = reqYoe - candYoe;
      explanationDerivation.push(
        `+${seniorityContribution} pts (Seniority: 20% weight) — Candidate ${candYoe} YOE vs ${reqYoe} YOE required (-${yoeDelta} YOE gap)`
      );
    }
  } else {
    explanationDerivation.push(
      `+${seniorityContribution} pts (Seniority: 20% weight) — No minimum YOE specified`
    );
  }

  if (toolCount > 0) {
    explanationDerivation.push(
      `+${toolsContribution} pts (Tools & Preferred: 15% weight) — ${toolsScore}/100 across ${toolCount} tools`
    );
  } else {
    explanationDerivation.push(
      `+${toolsContribution} pts (Tools: 15% weight) — Standard tooling baseline`
    );
  }

  explanationDerivation.push(
    `+${coverageContribution} pts (Evidence Coverage: 15% weight) — ${evidenceCoverageScore}% backed by verified Evidence Bank projects`
  );

  if (missingRequiredSkills.length > 0) {
    explanationDerivation.push(
      `Deductions applied: Missing core requirements: ${missingRequiredSkills.join(", ")}`
    );
  }

  if (ungroundedSkillNames.length > 0) {
    explanationDerivation.push(
      `Penalty applied: ${ungroundedSkillNames.length} unverified skills lack Evidence Bank ID citations: ${ungroundedSkillNames.join(", ")}`
    );
  }

  explanationDerivation.push(
    `Formula: 0.50(${coreStackPoints}) + 0.20(${seniorityScore}) + 0.15(${toolsScore}) + 0.15(${evidenceCoverageScore}) = ${compositeScore}%`
  );

  return {
    compositeScore,
    breakdown: {
      coreStackScore: coreStackPoints,
      seniorityScore,
      toolsScore,
      evidenceCoverageScore,
    },
    matchedSkills,
    missingRequiredSkills,
    explanationDerivation,
  };
}

/**
 * Reusable evaluator that precomputes candidate Evidence Bank & alias indices once
 * for batch scoring across many jobs.
 */
export function createMatchScoreEvaluator(candidate: CandidateEvidenceInput) {
  const index = prepareCandidateIndex(candidate);
  return (job: JobRequirementInput): MatchScoreResult =>
    scoreWithPreparedCandidate(job, index);
}

/**
 * Deterministically calculates a 100-point explainable match score
 * strictly using the mathematical formula:
 * Composite = 0.50(CoreStack) + 0.20(Seniority) + 0.15(Tools) + 0.15(EvidenceCoverage)
 */
export function calculateMatchScore(
  job: JobRequirementInput,
  candidate: CandidateEvidenceInput
): MatchScoreResult {
  return scoreWithPreparedCandidate(job, prepareCandidateIndex(candidate));
}
