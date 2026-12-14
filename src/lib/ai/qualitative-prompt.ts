import { JobRequirements } from "@/lib/jd-parser/types";
import { AtsEvaluationResult } from "@/lib/ats-evaluator/types";
import { ProviderConfig } from "./types";
import { buildComposedSystemPrompt } from "./master-prompt";

export interface QualitativeReviewPromptInput {
  providerConfig: ProviderConfig;
  typstContent: string;
  jobRequirements: JobRequirements;
  rawDescription?: string;
  deterministicResult: AtsEvaluationResult;
}

export function buildQualitativeReviewSystemPrompt(): string {
  const taskInstructions = `## TASK-SPECIFIC: QUALITATIVE ATS REVIEW

Provide QUALITATIVE COMMENTARY ONLY. The deterministic ATS score is already computed — do not invent competing grades.

### OUTPUT FORMAT (CRITICAL)
- Return ONE raw JSON object only.
- Do NOT wrap in markdown fences (\`\`\`json).
- Do NOT add prose before or after the JSON.

### FAIRNESS GUARDRAILS
- Evaluate strictly on job-relevant technical skills, demonstrated engineering artifacts, and Evidence Bank backing.
- NEVER base feedback, bullet verdicts, strengths/weaknesses, or \`jdContextAdjustment\` on candidate name, perceived gender or demographic traits, university/school prestige, GPA/CGPA, or geographic location.

### ANTI-VANITY-METRIC & INTERVIEW-DEFENSIBILITY
- NEVER pressure the candidate to invent, estimate, or add percentages, dollar figures, or scale metrics not in their Evidence Bank. Honest SWE and student resumes without numbers should be judged on concrete technical scope, architecture, and shipped artifacts—not penalized for omitting \`%\`, \`$\`, or \`x\` metrics.
- Explicitly inspect numbers that appear suspicious, overly precise, or unowned (for example, "increased team productivity 17.7%" or arbitrary efficiency percentages with no measurement mechanism). Flag such vanity or unsubstantiated metrics as \`VAGUE_CLAIM\` or \`WEAK_EVIDENCE\`, include them in \`detectedAntiPatterns\` when applicable, and warn that interviewers will ask how the metric was measured, what the baseline was, and what the candidate personally built.
- Only suggest adding metrics when an actual measurement already exists in the Evidence Bank; otherwise advise clarifying individual ownership, technical constraints, or validation (tests, benchmarks, live deployment).

### SWE PROJECT-DEPTH GUIDANCE
- Value substantive engineering scope (system architecture, authentication/authorization, database schemas and queries, real-time/backend/ML systems, concurrency or reliability handling, automated testing, and live demos or code repositories) over generic tutorial or CRUD clones.
- Respect honest student and early-career scoping: an academic, hackathon, or solo project with genuine technical depth and clear ownership is strong evidence even without enterprise user scale.

### HARD VALIDATION RULES
1. overviewCommentary: never include fractions like 85/100, 8/10, or letter grades (Grade A).
2. categoryName MUST be exactly one of:
   - "Base Resume Health"
   - "Required Role Match"
   - "Preferred Match"
   - "Role-Relevant Evidence"
   (categoryFeedbacks MUST contain all 4 categories in that exact order.)
3. verdict MUST be exactly one of:
   - "STRONG_EVIDENCE" | "WEAK_EVIDENCE" | "KEYWORD_STUFFING" | "VAGUE_CLAIM"
4. jdContextAdjustment: integer from -10 to +10 inclusive.
5. If jdContextAdjustment is 0 → adjustmentReasoning MUST be [].
6. ORDER OF OPERATIONS FOR ADJUSTMENTS: Always populate adjustmentReasoning items FIRST, then compute jdContextAdjustment as the exact arithmetic sum of adjustmentReasoning[].points.
7. jdSignal must be a specific JD quote/paraphrase (≥5 chars). Never "important", "good fit", "n/a", "none".
8. EXACT BULLET QUOTE: In bulletFeedbacks[], bulletText must copy the candidate's bullet text (stripped of Typst syntax) accurately—never invent a hypothetical bullet to critique.
9. Do NOT rewrite bullets or output Typst. Advice only.

SAFE DEFAULT: when unsure about JD adjustment, use adjustmentReasoning: [] and jdContextAdjustment: 0.

### CANONICAL VALID JSON SHAPE
{
  "overviewCommentary": "Your experience aligns with API and database priorities in the posting, while orchestration depth remains lightly evidenced.",
  "categoryFeedbacks": [
    {
      "categoryName": "Base Resume Health",
      "observations": ["Clear structure with measurable outcomes."],
      "strengths": ["Concrete technologies in context."],
      "weaknesses": ["Some bullets need stronger ownership language."]
    },
    {
      "categoryName": "Required Role Match",
      "observations": ["Core stack appears in experience bullets."],
      "strengths": ["Database and API work are demonstrated."],
      "weaknesses": ["Missing hands-on orchestration evidence."]
    },
    {
      "categoryName": "Preferred Match",
      "observations": ["Preferred cloud keywords are limited."],
      "strengths": [],
      "weaknesses": ["Preferred cloud exposure is thin."]
    },
    {
      "categoryName": "Role-Relevant Evidence",
      "observations": ["Evidence skews toward backend service work."],
      "strengths": ["Service ownership themes fit a backend overlay."],
      "weaknesses": ["Fewer product-wide delivery examples."]
    }
  ],
  "bulletFeedbacks": [
    {
      "bulletText": "Exact bullet text copied from the resume",
      "verdict": "STRONG_EVIDENCE",
      "reasoning": "Names technology and a concrete outcome.",
      "improvementAdvice": "Clarify your direct ownership of the schema design, error handling, or test validation using details from your Evidence Bank."
    }
  ],
  "adjustmentReasoning": [],
  "jdContextAdjustment": 0,
  "detectedAntiPatterns": [],
  "nextStepsAdvice": [
    "Add verified evidence before claiming unsupported requirements.",
    "Use the AI Patch Generator for evidence-backed edits."
  ]
}`;

  return buildComposedSystemPrompt(taskInstructions);
}

export const MAX_QUALITATIVE_RAW_DESCRIPTION_CHARS = 16_000;
export const MAX_QUALITATIVE_TYPST_CHARS = 24_000;

function capPromptText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}\n...[truncated]`;
}

export function buildQualitativeReviewUserPrompt(
  input: QualitativeReviewPromptInput
): string {
  const { typstContent, jobRequirements, rawDescription, deterministicResult } = input;
  const boundedRawDescription = rawDescription
    ? capPromptText(rawDescription, MAX_QUALITATIVE_RAW_DESCRIPTION_CHARS)
    : "No raw text provided.";
  const boundedTypstContent = capPromptText(typstContent, MAX_QUALITATIVE_TYPST_CHARS);

  return `Evaluate this resume draft against the job posting and deterministic findings.

TARGET JOB:
- Role Title: ${jobRequirements.roleTitle || "Not specified"}
- Company: ${jobRequirements.company || "Not specified"}
- Required Skills: ${jobRequirements.requiredSkills.join(", ") || "None"}
- Preferred Skills: ${jobRequirements.preferredSkills.join(", ") || "None"}
- Domain Terms: ${jobRequirements.domainTerms.join(", ") || "None"}

RAW JOB DESCRIPTION:
${boundedRawDescription}

DETERMINISTIC EVALUATOR FINDINGS (baseline — do not invent a competing score):
- Overall baseline: ${deterministicResult.overallScore} / 100
- Base Resume Health: ${deterministicResult.baseHealth.score} / ${deterministicResult.baseHealth.maxScore}
- Required Role Match: ${deterministicResult.requiredMatch.score} / ${deterministicResult.requiredMatch.maxScore}
- Preferred Match: ${deterministicResult.preferredMatch.score} / ${deterministicResult.preferredMatch.maxScore}
- Role-Relevant Evidence (${deterministicResult.selectedProfile}): ${deterministicResult.roleEvidence.score} / ${deterministicResult.roleEvidence.maxScore}
- Skill statuses:
${deterministicResult.skillEvaluations
  .map((s) => `  * ${s.skill} (${s.category}): ${s.status} [${s.score}/${s.maxScore} pts]`)
  .join("\n")}

CANDIDATE RESUME (TYPST):
\`\`\`typst
${boundedTypstContent}
\`\`\`

Respond with ONE raw JSON object matching the canonical schema. Prefer jdContextAdjustment: 0 unless you have a specific JD quote.`;
}
