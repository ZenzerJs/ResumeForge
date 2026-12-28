// Only errors constructed here may cross the provider boundary. Never trust a
// provider's text, statusText, SDK message, request IDs, headers or stack.
export class PublicProviderError extends Error {}

export function providerFailure(status: number) {
  const detail =
    status === 401 ? ["PROVIDER_KEY_REJECTED", "Unauthorized: the provider rejected the API key."] :
    status === 403 ? ["PROVIDER_FORBIDDEN", "The provider denied access. Check the key's permissions."] :
    status === 429 ? ["PROVIDER_RATE_LIMITED", "The provider is rate-limited or out of quota."] :
    status === 404 ? ["PROVIDER_NOT_FOUND", "The configured model or endpoint was not found."] :
    status >= 500 ? ["PROVIDER_UNAVAILABLE", "The provider is temporarily unavailable. Try again later."] :
    ["PROVIDER_REJECTED_REQUEST", "The provider rejected the request. Check the model and settings."];
  return { code: detail[0], message: `${detail[1]} (HTTP ${status})` };
}

export function publicProviderError(err: unknown): PublicProviderError {
  if (err instanceof PublicProviderError) return err;
  if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
    return new PublicProviderError("The provider request was interrupted or timed out.");
  }
  return new PublicProviderError("The provider request failed. Check the endpoint and try again.");
}

export function discardProviderBody(res: Response): void {
  // Do not buffer/parse untrusted error bodies, even when they claim to be JSON.
  void res.body?.cancel().catch(() => {});
}
