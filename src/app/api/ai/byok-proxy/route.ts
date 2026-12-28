import { requireUserId } from "@/lib/security/auth-request";
import { safeFetch, UnsafeUrlError } from "@/lib/security/safe-fetch";
import { originAllowed } from "@/lib/security/session";
import { isDemoMode } from "@/lib/demo-mode";
import { clientKey, rateLimit } from "@/lib/security/rate-limit";
import { discardProviderBody, providerFailure } from "@/lib/ai/provider-error";
import { BodyLimitError, BodyTimeoutError, boundedStream, publicEventStream, readLimitedBytes } from "@/lib/ai/relay-body";

const PROVIDERS = new Map([
  ["https://api.openai.com", { id: "openai", paths: ["/v1/chat/completions", "/v1/models", "/v1/responses"] }],
  ["https://api.anthropic.com", { id: "anthropic", paths: ["/v1/messages", "/v1/models"] }],
  ["https://api.groq.com", { id: "groq", paths: ["/openai/v1/chat/completions", "/openai/v1/models"] }],
]);
const MAX_REQUEST = 256 * 1024;
const MAX_RESPONSE = 8 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const RESPONSE_HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
function failure(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: RESPONSE_HEADERS });
}

// Only forward to exact official destinations. In particular, no target in
// the request query string (which access logs may record) and no redirects.
export async function POST(req: Request): Promise<Response> {
  try {
    if (!req.headers.get("origin") || !originAllowed(req)) {
      return failure(403, "FORBIDDEN_ORIGIN", "Same-origin Origin header is required.");
    }
    if (!isDemoMode() && (await requireUserId(req)) instanceof Response) {
      return failure(401, "AUTH_REQUIRED", "Sign in to use this provider, or switch to Gemini.");
    }
    if (isDemoMode() && !rateLimit(clientKey(req, "demo-byok"), 8, 60_000)) {
      return failure(429, "RATE_LIMITED", "Too many BYOK requests");
    }
    const raw = req.headers.get("x-byok-target-url") || req.headers.get("x-target-url");
    if (!raw || new URL(req.url).search) {
      return failure(400, "INVALID_TARGET", "Supply the target URL in the request header only.");
    }
    let url: URL;
    try { url = new URL(raw); } catch { return failure(400, "INVALID_TARGET", "Invalid target URL."); }
    const provider = PROVIDERS.get(url.origin);
    const claimed = req.headers.get("x-byok-provider");
    if (!provider || url.username || url.password || raw.includes("?") || raw.includes("#") || (claimed !== null && claimed !== provider.id)) {
      return failure(403, "TARGET_NOT_ALLOWED", "The target is not an allowed provider origin.");
    }
    if (!provider.paths.includes(url.pathname)) return failure(403, "PATH_NOT_ALLOWED", "Provider path is not allowed.");

    const tooLarge = () => failure(413, "PAYLOAD_TOO_LARGE", "Request body exceeds maximum size limit.");
    if (Number(req.headers.get("content-length")) > MAX_REQUEST) return tooLarge();
    let body: ArrayBuffer;
    try { body = await readLimitedBytes(req.body, MAX_REQUEST, TIMEOUT_MS); }
    catch (e) {
      if (e instanceof BodyLimitError) return tooLarge();
      if (e instanceof BodyTimeoutError) return failure(408, "REQUEST_TIMEOUT", "Request body timed out.");
      return failure(400, "INVALID_BODY", "Request body could not be read.");
    }
    const headers = new Headers({ "content-type": "application/json" });
    // Do not fall back to an ambient application Authorization header.
    const auth = req.headers.get("x-byok-auth");
    if (provider.id === "anthropic") {
      const key = (req.headers.get("x-api-key") || auth || "").replace(/^Bearer\s+/i, "").trim();
      if (key) headers.set("x-api-key", key);
      headers.set("anthropic-version", "2023-06-01");
    } else if (auth) {
      headers.set("authorization", auth);
    }

    const res = await safeFetch(url.toString(), { method: "POST", headers, body, signal: req.signal, cache: "no-store" }, {
      allowLocalhost: false, allowedHosts: [url.hostname], timeoutMs: TIMEOUT_MS, followRedirects: false,
    });
    if (!res.ok) {
      discardProviderBody(res);
      if (res.status < 400) return failure(502, "UPSTREAM_REDIRECT", "Upstream redirects are not allowed.");
      const { code, message } = providerFailure(res.status);
      return failure(res.status, code, message);
    }
    const stream = res.body;
    if (!stream) return new Response(null, { status: res.status, headers: RESPONSE_HEADERS });
    if (Number(res.headers.get("content-length")) > MAX_RESPONSE) {
      discardProviderBody(res);
      return failure(502, "UPSTREAM_RESPONSE_TOO_LARGE", "Provider response exceeds the size limit.");
    }
    if (res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "text/event-stream") {
      return new Response(publicEventStream(boundedStream(stream, MAX_RESPONSE, 120_000)), {
        status: res.status, headers: { ...RESPONSE_HEADERS, "content-type": "text/event-stream" },
      });
    }
    const data = JSON.parse(new TextDecoder().decode(await readLimitedBytes(stream, MAX_RESPONSE, TIMEOUT_MS)));
    if (data?.error || data?.type === "error" || data?.status === "failed") return failure(502, "PROVIDER_RESPONSE_ERROR", "The provider reported an error.");
    return Response.json(data, { status: res.status, headers: RESPONSE_HEADERS });
  } catch (err) {
    if (err instanceof UnsafeUrlError) return failure(403, "SSRF_BLOCKED", "Provider destination is not allowed.");
    if (err instanceof BodyLimitError) return failure(502, "UPSTREAM_RESPONSE_TOO_LARGE", "Provider response exceeds the size limit.");
    if (err instanceof BodyTimeoutError || (err instanceof Error && ["AbortError", "TimeoutError"].includes(err.name))) {
      return failure(504, "UPSTREAM_TIMEOUT", "Upstream provider timed out.");
    }
    return failure(502, "PROXY_ERROR", "Provider response could not be completed.");
  }
}
