import type { InterviewQuestion } from "../schema/interviewPrep";
import {
  COMPANY_LOGOS,
  NEETCODE_150_INDEX,
  OA_PROBLEMS_INDEX,
  SYSTEM_DESIGN_INDEX,
  type InterviewQuestionSummary,
} from "./questionIndex";
import { QUESTION_RUBRICS } from "./questionRubrics";

function hydrateQuestion(summary: InterviewQuestionSummary): InterviewQuestion {
  const rubric = QUESTION_RUBRICS[summary.id];
  return {
    ...summary,
    rubricGuide: rubric?.rubricGuide ?? "",
    ...(rubric?.constraints !== undefined ? { constraints: rubric.constraints } : {}),
    ...(rubric?.spaceComplexity !== undefined ? { spaceComplexity: rubric.spaceComplexity } : {}),
    ...(rubric?.starRubric !== undefined ? { starRubric: rubric.starRubric } : {}),
  };
}

export const NEETCODE_150: InterviewQuestion[] = NEETCODE_150_INDEX.map(hydrateQuestion);

export const SYSTEM_DESIGN_QUESTIONS: InterviewQuestion[] =
  SYSTEM_DESIGN_INDEX.map(hydrateQuestion);

export const OA_PROBLEMS: InterviewQuestion[] = OA_PROBLEMS_INDEX.map(hydrateQuestion);

export const ALL_QUESTIONS: InterviewQuestion[] = [
  ...NEETCODE_150,
  ...SYSTEM_DESIGN_QUESTIONS,
  ...OA_PROBLEMS,
];

export { COMPANY_LOGOS };
