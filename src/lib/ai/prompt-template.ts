import {
  EvidenceItemForPrompt,
  GenerateAlternatePatchInput,
  GeneratePatchesInput,
  TailorFeedbackContext,
} from "./types";
import { buildComposedSystemPrompt } from "./master-prompt";
import {
  buildWritingPreferencesInstruction,
  formatWritingPreferencesSummary,
  parseWritingPreferences,
  writingPreferencesVersion,
  type WritingPreferences,
} from "./writing-preferences";

function formatFeedback(feedback: TailorFeedbackContext) {
  return `- Overview Commentary: ${feedback.overviewCommentary}` +
    (feedback.nextStepsAdvice?.length ? `\n- Recommended Actions: ${feedback.nextStepsAdvice.join("; ")}` : "");
}

/**
 * Builds the system prompt for structured patch generation.
 *
 * Enforces: zero-hallucination, mandatory evidence citations, explicit gap reporting,
 * Typst-clean output, and the PatchProposal JSON schema contract from docs/ai-guardrails.md.
 */
export function buildPatchSystemPrompt(
  tailorFeedback?: TailorFeedbackContext,
  writingPreferences?: WritingPreferences
): string {
  let taskInstructions = `## TASK-SPECIFIC: STRUCTURED RESUME PATCH GENERATION

Your task is to analyze a master resume (in Typst markup format) against a job description's extracted requirements, and propose specific, evidence-backed edits to tailor the resume for the target role.`;

  if (tailorFeedback) {
    taskInstructions += `\n\n## CARRIED TAILOR REVIEW FEEDBACK CONTEXT

The user has explicitly carried over qualitative review feedback from Tailor to guide this tailoring session:
${formatFeedback(tailorFeedback)}

You MUST address the specific points raised in this qualitative feedback while generating patches, while strictly adhering to all master prompt guardrails.`;
  }

  taskInstructions += `\n\n## PATCH & GAP SPECIFIC CONSTRAINTS

1. **ONE-PAGE CONSTRAINT**: The resume must remain within a single page. Do not add content that would cause overflow.
2. **TYPST COMPATIBILITY**: The \`before\` and \`after\` fields must contain valid Typst markup that compiles without errors.
3. **EXACT SUBSTRING MATCH (\`before\`)**: The \`before\` field MUST be a character-for-character verbatim substring copied directly from the Master Resume Typst source (including exact \`*bold*\` markers, punctuation, and escaping). If \`before\` does not match exactly, the patch will fail to apply.
4. **CHARACTER BUDGET (1-PAGE PROTECTION)**: For \`MODIFY_BULLET\` and \`TWEAK_SUMMARY\`, the character length of \`after\` MUST NOT exceed the character length of \`before\` by more than +15% (and ideally stay within ±10 chars) so line wraps do not push the resume onto a second page.
5. **TYPST SYNTAX IN \`after\`**: Preserve Typst inline emphasis (\`*bold*\`, \`_italic_\`) and escape special characters (\`\\@\`, \`\\$\`, \`\\#\`). Never output Markdown \`**bold**\` (double asterisks) inside Typst fields.
6. **NO DUPLICATE KEYWORDS**: Before proposing an \`ADD_SKILL\` patch, verify the skill (or its direct alias, e.g., \`Postgres\` vs \`PostgreSQL\`) is not already present in the Master Resume Skills section.
7. **PRIORITIZE SUBSTANTIVE ACCOMPLISHMENT IMPROVEMENTS**: When verified Evidence Bank items or bullets exist for the role's requirements, prioritize substantive \`MODIFY_BULLET\` (or \`TWEAK_SUMMARY\`) patches that strengthen Experience or Project bullets with concrete, role-relevant metrics, outcomes, and technologies from cited Evidence Bank bullets. Do NOT return only a single skills-line reorder (\`REORDER_BULLETS\` or \`ADD_SKILL\`) when verified Evidence Bank bullets can substantively improve resume impact. Every added or refined claim MUST strictly cite its verified Evidence Bank item/bullet IDs in \`evidenceIds\`.

## OUTPUT FORMAT — STRICT JSON SCHEMA

You MUST return a single valid JSON object matching this exact schema:

\`\`\`json
{
  "patches": [
    {
      "id": "patch-<unique-short-id>",
      "operation": "MODIFY_BULLET" | "ADD_SKILL" | "REORDER_BULLETS" | "TWEAK_SUMMARY",
      "targetSection": "<section name, e.g. Experience, Skills, Summary>",
      "targetId": "<optional: bullet or item ID being modified>",
      "before": "<exact current text from the resume>",
      "after": "<proposed replacement text>",
      "evidenceIds": ["<evidence-item-id-1>", "<bullet-id-1>"],
      "rationale": "<brief explanation of why this change improves job match>",
      "confidence": 0.0 to 1.0
    }
  ],
  "gaps": [
    {
      "requirement": "<the job requirement that cannot be met>",
      "severity": "CRITICAL" | "MODERATE" | "MINOR",
      "recommendation": "<honest advice, e.g. highlight transferable skills>"
    }
  ]
}
\`\`\`

Return ONLY the JSON object. No markdown fences, no prose, no explanations outside the JSON.`;

  if (writingPreferences) {
    taskInstructions += `\n\n${buildWritingPreferencesInstruction(parseWritingPreferences(writingPreferences))}`;
  }

  return buildComposedSystemPrompt(taskInstructions);
}

// Mask before clipping so credentials or contact details crossing a limit stay hidden.
export function selectPatchData(input: GeneratePatchesInput, mask = (text: string) => text) {
  const { masterTypst, jobRequirements, evidenceItems, tailorFeedback } = input;
  const writingPreferences = input.writingPreferences
    ? parseWritingPreferences(input.writingPreferences)
    : undefined;
  const evidence = mask(evidenceItems
    .slice(0, 40)
    .map((item) => formatEvidenceItem(item))
    .join("\n\n")).slice(0, 24_000);
  const requirements = mask(`**Role**: ${jobRequirements.roleTitle || "Not specified"}
**Company**: ${jobRequirements.company || "Not specified"}

**Required Skills**: ${jobRequirements.requiredSkills.join(", ") || "None specified"}
**Preferred Skills**: ${jobRequirements.preferredSkills.join(", ") || "None specified"}
**Domain Concepts**: ${jobRequirements.domainTerms.join(", ") || "None specified"}`);
  return {
    providerConfig: input.providerConfig,
    masterTypst: mask(masterTypst).slice(0, 24_000),
    evidence,
    requirements,
    tailorFeedback: tailorFeedback && {
      overviewCommentary: mask(tailorFeedback.overviewCommentary),
      nextStepsAdvice: tailorFeedback.nextStepsAdvice?.map(mask),
    },
    ...(writingPreferences
      ? {
          writingPreferences,
          writingPreferencesVersion: writingPreferencesVersion(writingPreferences),
        }
      : {}),
  };
}

export type SelectedPatchData = ReturnType<typeof selectPatchData>;

export function patchReviewSections(data: SelectedPatchData) {
  return [
    { title: "Master resume (Typst)", value: data.masterTypst },
    { title: "Job requirements", value: data.requirements },
    { title: "Verified evidence", value: data.evidence },
    ...(data.tailorFeedback ? [{ title: "Tailor feedback", value: formatFeedback(data.tailorFeedback) }] : []),
    ...(data.writingPreferences
      ? [{ title: "Writing preferences", value: formatWritingPreferencesSummary(data.writingPreferences) }]
      : []),
  ];
}

export function buildPatchUserPrompt(input: GeneratePatchesInput | SelectedPatchData): string {
  const { masterTypst, requirements, evidence, tailorFeedback } =
    "evidenceItems" in input ? selectPatchData(input) : input;

  const feedbackSection = tailorFeedback
    ? `\n\n## CARRIED TAILOR REVIEW FEEDBACK CONTEXT\n**Overview Commentary**: ${tailorFeedback.overviewCommentary}`
    : "";

  return `## MASTER RESUME (Typst Source)

\`\`\`typst
${masterTypst}
\`\`\`

## TARGET JOB REQUIREMENTS

${requirements}${feedbackSection}

## EVIDENCE BANK (Your ONLY source of truth — do NOT use information outside this bank)

${evidence || "No evidence items available."}

## INSTRUCTIONS

1. Compare the master resume against the job requirements and the Evidence Bank.
2. When verified Evidence Bank items and bullets exist, prioritize substantive accomplishment bullet improvements (\`MODIFY_BULLET\` — surfacing grounded metrics, outcomes, and role-relevant technologies from cited Evidence Bank bullets) and \`TWEAK_SUMMARY\` / \`ADD_SKILL\` edits where appropriate, rather than returning only a single skills-line reorder.
3. For each requirement that CAN be better addressed using verified evidence from the bank, propose a specific patch citing the exact item and bullet IDs in \`evidenceIds\`.
4. For each requirement that CANNOT be addressed by any verified evidence in the bank, add a gap entry.
5. Return the JSON response matching the schema specified in your system instructions.`;
}

function formatEvidenceItem(item: EvidenceItemForPrompt): string {
  const bullets = item.bullets
    .map(
      (b) =>
        `  - [Bullet ID: ${b.id}] ${b.text} (Technologies: ${b.technologies.join(", ") || "none"}, Verified: ${b.verified})`
    )
    .join("\n");

  return `### Evidence Item [ID: ${item.id}]
- Type: ${item.type}
- Title: ${item.title}
- Organization: ${item.organization || "N/A"}
- Dates: ${item.dates || "N/A"}
- Status: ${item.status}
- Summary: ${item.verifiedSummary}
- Tags: ${item.tags.join(", ") || "none"}
- Bullets:
${bullets || "  (no bullets)"}`;
}

export function buildAlternatePatchSystemPrompt(writingPreferences?: WritingPreferences): string {
  let taskInstructions = `## TASK-SPECIFIC: SINGLE-BULLET ALTERNATE REWRITE

Your task is to propose ONE meaningfully different alternative rewrite for a single selected resume bullet or summary, strictly grounded in the Evidence Bank.

## CONSTRAINTS
1. **EXACT BEFORE MATCH**: Copy \`before\` verbatim without altering a single character.
2. **DISTINCT PHRASING OR EMPHASIS**: Propose an \`after\` that differs meaningfully from the current suggestion (for example, highlighting a different verified skill, tighter framing, or an alternate verified outcome from the Evidence Bank) while staying within the 1-page character budget (+15% max).
3. **TYPST SYNTAX**: Preserve valid Typst emphasis (\`*bold*\`, \`_italic_\`) and escape special characters.
4. **STRICT CITATIONS**: Cite only valid verified \`evidenceIds\` from the Evidence Bank.

## OUTPUT FORMAT — STRICT JSON SCHEMA
Return ONE JSON object matching this exact schema:
\`\`\`json
{
  "patch": {
    "id": "alt-<short-id>",
    "operation": "MODIFY_BULLET" | "TWEAK_SUMMARY",
    "targetSection": "<same targetSection>",
    "targetId": "<optional targetId>",
    "before": "<exact verbatim before text>",
    "after": "<meaningfully different proposed replacement>",
    "evidenceIds": ["<evidence-item-or-bullet-id>"],
    "rationale": "<why this alternate phrasing emphasizes a useful angle>",
    "confidence": 0.0 to 1.0
  }
}
\`\`\`

Return ONLY the JSON object. No markdown fences or prose.`;

  if (writingPreferences) {
    taskInstructions += `\n\n${buildWritingPreferencesInstruction(parseWritingPreferences(writingPreferences))}`;
  }

  return buildComposedSystemPrompt(taskInstructions);
}

export function buildAlternatePatchUserPrompt(input: GenerateAlternatePatchInput): string {
  const { jobRequirements, evidenceItems, sourcePatch } = input;
  const evidence = evidenceItems
    .slice(0, 40)
    .map((item) => formatEvidenceItem(item))
    .join("\n\n")
    .slice(0, 24_000);

  return `## TARGET JOB REQUIREMENTS
- Role: ${jobRequirements.roleTitle || "Not specified"}
- Company: ${jobRequirements.company || "Not specified"}
- Required Skills: ${jobRequirements.requiredSkills.join(", ") || "None specified"}
- Preferred Skills: ${jobRequirements.preferredSkills.join(", ") || "None specified"}
- Domain Concepts: ${jobRequirements.domainTerms.join(", ") || "None specified"}

## SELECTED BULLET TO REWRITE (Propose ONE alternate version)
- Operation: ${sourcePatch.operation}
- Section: ${sourcePatch.targetSection}
- Original (\`before\` — MUST stay verbatim):
${sourcePatch.before}

- Existing Suggestion (\`after\` — propose a different angle/wording):
${sourcePatch.after}

- Existing Cited IDs: ${sourcePatch.evidenceIds.join(", ") || "none"}

## EVIDENCE BANK (Your ONLY source of truth)
${evidence || "No evidence items available."}

Return ONE valid JSON object with a \`patch\` field proposing an alternate rewrite for ONLY this bullet.`;
}
