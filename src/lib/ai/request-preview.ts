import type { ClientProviderConfig } from "@/lib/byok-vault";
import type { AtsEvaluationResult, CategoryResult } from "@/lib/ats-evaluator/types";
import { redactKeys } from "./redact";

const destinations = {
  openai: ["OpenAI", "https://api.openai.com"],
  anthropic: ["Anthropic", "https://api.anthropic.com"],
  gemini: ["Google Gemini", "https://generativelanguage.googleapis.com"],
  groq: ["Groq", "https://api.groq.com/openai/v1"],
  ollama: ["Ollama", "http://localhost:11434"],
  custom: ["Custom provider", ""],
} as const;

export function usesStandardEndpoint(provider: string, baseUrl?: string) {
  const endpoint = baseUrl?.trim().replace(/\/+$/, "");
  return !endpoint || destinations[provider as keyof typeof destinations]?.[1] === endpoint;
}

// Pin the displayed destination so a server default cannot silently reroute the reviewed data.
export function reviewDestination(config: ClientProviderConfig) {
  const [name, fallback] = destinations[config.provider];
  const url = new URL(config.baseUrl || fallback);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Check the provider address in Settings.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return {
    name, origin: url.origin, local,
    baseUrl: url.href.replace(/\/+$/, ""),
  };
}

export function reviewScores(result: AtsEvaluationResult) {
  const scores = ({ score, maxScore }: CategoryResult) => ({ score, maxScore });
  return {
    overallScore: result.overallScore,
    selectedProfile: result.selectedProfile,
    baseHealth: scores(result.baseHealth),
    requiredMatch: scores(result.requiredMatch),
    preferredMatch: scores(result.preferredMatch),
    roleEvidence: scores(result.roleEvidence),
    skillEvaluations: result.skillEvaluations.map(({ skill, category, status, score, maxScore }) =>
      ({ skill, category, status, score, maxScore })),
    // Required by the existing API but unused in the qualitative prompt.
    gaps: [],
  };
}

export type ReviewInput = { typstSource: string } | {
  typstContent: string;
  jobRequirements: {
    requiredSkills: string[];
    preferredSkills: string[];
    domainTerms: string[];
    roleTitle?: string;
  };
  rawDescription?: string;
  deterministicResult: ReturnType<typeof reviewScores>;
};

export function prepareReview(input: ReviewInput, config: ClientProviderConfig, removeContact: boolean, includePosting: boolean) {
  const fields = JSON.parse(JSON.stringify(input, (key, value) => {
    if (key === "rawDescription" && !includePosting) return undefined;
    if (typeof value !== "string") return value;
    return maskReviewText(value, config, removeContact);
  })) as ReviewInput;
  return fields;
}

export function maskReviewText(value: string, config: { apiKey?: string }, removeContact: boolean) {
  const clean = redactKeys(config.apiKey ? value.replaceAll(config.apiKey, "[REDACTED_KEY]") : value);
  if (!removeContact) return clean;
  return clean
    .replace(/[\w.%+'-]{1,128}\\?@[\w.-]{1,253}\.[a-z]{2,}/gi, "[email removed]")
    .replace(/(?<![\w])(?:\+?\d[\t ().-]*){9,14}\d(?!\w)/g, "[phone removed]");
}
