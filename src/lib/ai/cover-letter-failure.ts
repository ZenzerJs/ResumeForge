const messages = {
  configuration: "Check your provider, API key and model access in Settings.",
  rate_limit: "The provider rate limit was reached. Check your quota or wait before trying again.",
  connectivity: "The provider connection failed or timed out. Check your connection.",
  validation: "The cover letter request or response had an invalid format.",
  citations: "The generated letter did not cite valid verified evidence.",
  evidence: "Add verified evidence before generating a cover letter.",
  service: "Cover letter generation is unavailable. Try again later.",
};

export type CoverLetterFailureKind = keyof typeof messages;

export function isCoverLetterFailureKind(value: unknown): value is CoverLetterFailureKind {
  return typeof value === "string" && Object.hasOwn(messages, value);
}

export function coverLetterFailure(failureKind: CoverLetterFailureKind, providerStatus?: number) {
  return {
    success: false as const,
    failureKind,
    error: messages[failureKind],
    ...(providerStatus && Number.isInteger(providerStatus) && providerStatus >= 300 && providerStatus <= 599
      ? { providerStatus } : {}),
  };
}

// Rebuild the response at the HTTP boundary. Never forward provider text.
export function letterGatewayError(result: {
  failureKind?: CoverLetterFailureKind;
  providerStatus?: number;
}) {
  const { providerStatus } = result;
  const kind = providerStatus === 429 ? "rate_limit"
    : providerStatus === 408 || providerStatus === 504 ? "connectivity"
    : providerStatus && [400, 401, 403, 404].includes(providerStatus) ? "configuration"
    : result.failureKind ?? "service";
  return {
    body: coverLetterFailure(kind, providerStatus),
    status: kind === "rate_limit" ? 429 : kind === "validation" ? 422 : 502,
  };
}
