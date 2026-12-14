// Provider messages may echo credentials, submitted text or internal instructions.
// Only a numeric HTTP status can cross the error boundary.
export function providerFailure(status?: number) {
  if (!status || !Number.isInteger(status) || status < 300 || status > 599) {
    return {
      success: false,
      error: "AI request failed. Check the provider and API key in Settings, then retry.",
    };
  }

  let guidance = "Check the provider and model in Settings, then retry.";
  if (status === 401 || status === 403) {
    guidance = "Check your API key and model access in Settings.";
  } else if (status === 429) {
    guidance = "Check your provider quota or wait before retrying.";
  } else if (status >= 500 || status === 408) {
    guidance = "The provider may be temporarily unavailable. Try again later.";
  }

  return { success: false, providerStatus: status, error: `AI provider returned status ${status}. ${guidance}` };
}
