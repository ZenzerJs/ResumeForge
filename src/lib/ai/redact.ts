/**
 * API Key Redaction Utility
 *
 * Scrubs any sensitive API key patterns from error messages, stack traces, and console logs.
 * Supports OpenAI, Anthropic, Gemini, Bearer tokens, and common API key pattern formats.
 */

// Common API key patterns
export const SECRET_PATTERNS = [
  /sk-proj-[A-Za-z0-9_-]+/g,
  /sk-ant-[A-Za-z0-9_-]+/g,
  /sk-[A-Za-z0-9_-]{20,}/g,
  /AIzaSy[A-Za-z0-9_-]{33}/g,
  /AQ\.[A-Za-z0-9_.-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  /key=[A-Za-z0-9_-]{20,}/gi,
  /app_key=[A-Za-z0-9_%-]+/gi,
  /app_id=[A-Za-z0-9_%-]+/gi,
  /gsk_[A-Za-z0-9_-]{20,}/g,
];

export const API_KEY_PATTERNS = SECRET_PATTERNS;

/**
 * Redacts any key-shaped string from a given input string.
 */
export function redactKeys(text: string, credentials: readonly (string | undefined)[] = []): string {
  if (!text || typeof text !== "string") {
    return text;
  }

  let sanitized = text;
  for (const credential of credentials) {
    if (credential) sanitized = sanitized.split(credential).join("[REDACTED_KEY]");
  }
  // Some SDKs put a serialized header dictionary inside Error.message.
  sanitized = sanitized.replace(
    /("(?:authorization|proxy-authorization|x-goog-api-key|x-api-key|api[_-]?key|x-byok-auth|cookie|set-cookie)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
    '$1"[REDACTED_KEY]"'
  );
  sanitized = sanitized.replace(
    /((?:x-api-key|x-goog-api-key|x-byok-auth|api[_-]?key|authorization)\s*[:=]\s*)(?:Bearer\s+)?[^\r\n,;]+/gi,
    (_match, prefix: string) => prefix + (/Bearer\s/i.test(_match) ? "Bearer " : "") + "[REDACTED_KEY]"
  );

  for (const pattern of API_KEY_PATTERNS) {
    sanitized = sanitized.replace(pattern, (match) => {
      if (match.toLowerCase().startsWith("bearer ")) {
        return "Bearer [REDACTED_KEY]";
      }
      if (match.toLowerCase().startsWith("key=")) {
        return "key=[REDACTED_KEY]";
      }
      if (match.toLowerCase().startsWith("app_key=")) {
        return "app_key=[REDACTED_KEY]";
      }
      if (match.toLowerCase().startsWith("app_id=")) {
        return "app_id=[REDACTED_KEY]";
      }
      return "[REDACTED_KEY]";
    });
  }

  return sanitized;
}

/**
 * Converts an arbitrary error object into a safely sanitized error message string,
 * ensuring no API keys or tokens are leaked in exception output.
 */
export function sanitizeError(error: unknown, credentials: readonly (string | undefined)[] = []): string {
  if (!error) {
    return "An unknown error occurred.";
  }

  let message = "";
  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "string") {
    message = error;
  } else {
    try {
      message = JSON.stringify(error, (name, value) =>
        /^(?:authorization|proxy-authorization|x-goog-api-key|x-api-key|api[_-]?key|x-byok-auth|cookie|set-cookie)$/i.test(name)
          ? "[REDACTED_KEY]" : value);
    } catch {
      message = String(error);
    }
  }

  return redactKeys(message, credentials);
}

export const redactError = sanitizeError;
