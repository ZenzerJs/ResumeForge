import { PublicProviderError, publicProviderError, providerFailure, discardProviderBody } from "./ai/provider-error";
import { isCredentialFreeBaseUrl } from "./ai/provider-url";
import { GoogleGenAI } from "@google/genai";
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModel } from "@/lib/ai/model-defaults";
import {
  DEFAULT_MODELS,

  markProviderConnectionStatus,
  resolveClientCallConfig,
  ByokProvider,
} from "./byok-vault";

export interface ByokMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CallByokModelOptions {
  prompt?: string;
  systemPrompt?: string;
  messages?: ByokMessage[];
  provider?: ByokProvider | string;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  json?: boolean;
  onToken?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface CallByokModelResult<T = unknown> {
  text: string;
  data?: T;
  provider: string;
  model: string;
  latencyMs: number;
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function stripCodeFences(text: string): string {
  return text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```\s*$/, "")
    .trim();
}

/**
 * Streams an OpenAI-compatible SSE response and dispatches tokens to onToken.
 */
async function streamOpenAiResponse(
  response: Response,
  onToken?: (chunk: string) => void
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("Response body is not readable");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(":")) continue;
      if (trimmed === "data: [DONE]") continue;

      if (trimmed.startsWith("data: ")) {
        let json;
        try { json = JSON.parse(trimmed.slice(6)); } catch { continue; }
        if (json.error || json.type === "error" || json.type === "response.failed") {
          throw new PublicProviderError("The provider interrupted the response stream.");
        }
        const token = json.choices?.[0]?.delta?.content
          || (json.type === "content_block_delta" ? json.delta?.text : "");
        if (typeof token === "string" && token) {
          fullText += token;
          onToken?.(token);
        }
      }
    }
  }

  return fullText;
}

/**
 * Universal execution helper for BYOK models.
 * Handles Gemini (default gemini-3.8-flash via @google/genai),
 * OpenAI-compatible endpoints (Groq, OpenAI), and local Ollama.
 * Routes through byok-proxy when CORS bypass is required.
 */
export async function callByokModel<T = unknown>(
  options: CallByokModelOptions
): Promise<CallByokModelResult<T>> {
  const startTime = Date.now();

  // 1. Resolve active provider, model, baseUrl, and API key via unified client config
  const resolved = await resolveClientCallConfig(options);
  const { provider, baseUrl: resolvedBaseUrl } = resolved;
  const apiKey = resolved.apiKey || "";
  const model = resolved.model || DEFAULT_MODELS[provider] || DEFAULT_GEMINI_MODEL;
  if (!apiKey && provider !== "ollama" && provider !== "custom") {
    throw new Error(`API key for provider '${provider}' is missing. Please configure it in Settings.`);
  }

  // 2. Normalize messages
  const messages: ByokMessage[] = options.messages ? [...options.messages] : [];
  if (messages.length === 0 && options.prompt) {
    if (options.systemPrompt) {
      messages.push({ role: "system", content: options.systemPrompt });
    }
    messages.push({ role: "user", content: options.prompt });
  }

  let fullText = "";
  const trackConfiguredStatus = isBrowser() && !options.apiKey;

  try {
  if (resolvedBaseUrl && !isCredentialFreeBaseUrl(resolvedBaseUrl)) {
    throw new PublicProviderError("Use an HTTPS base URL (HTTP is allowed on loopback) without credentials, a query or a fragment.");
  }
  // 3. Dispatch to provider handler
  if (provider === "gemini") {
    const geminiModel = normalizeGeminiModel(model);
    const ai = new GoogleGenAI({ apiKey });
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const systemMsg = messages.find((m) => m.role === "system");
    const systemInstruction = options.systemPrompt || systemMsg?.content;

    const config: Record<string, unknown> = {
      temperature: options.temperature ?? 0.3,
    };
    if (systemInstruction) {
      config.systemInstruction = systemInstruction;
    }
    if (options.json) {
      config.responseMimeType = "application/json";
    }

    if (options.onToken) {
      const stream = await ai.models.generateContentStream({
        model: geminiModel,
        contents,
        config,
      });

      for await (const chunk of stream) {
        const token = chunk.text || "";
        if (token) {
          fullText += token;
          options.onToken(token);
        }
      }
    } else {
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents,
        config,
      });
      fullText = response.text || "";
    }
  } else if (provider === "ollama") {
    // Local Ollama running directly on host (http://localhost:11434)
    const base = resolvedBaseUrl || "http://localhost:11434";
    const endpoint = `${base.replace(/\/+$/, "")}/v1/chat/completions`;

    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: options.temperature ?? 0.3,
      stream: Boolean(options.onToken),
    };
    if (options.json) {
      body.response_format = { type: "json_object" };
      body.format = "json";
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    });

    if (!res.ok) {
      discardProviderBody(res);
      throw new PublicProviderError(providerFailure(res.status).message);
    }

    if (options.onToken) {
      fullText = await streamOpenAiResponse(res, options.onToken);
    } else {
      const json = await res.json();
      fullText = json.choices?.[0]?.message?.content || "";
    }
  } else {
    // OpenAI, Groq, Anthropic, or OpenAI-compatible custom endpoints
    let targetUrl: string;
    if (provider === "groq") {
      targetUrl = "https://api.groq.com/openai/v1/chat/completions";
    } else if (provider === "openai") {
      const base = (resolvedBaseUrl || "https://api.openai.com").replace(/\/+$/, "");
      targetUrl = base.endsWith("/v1") ? base + "/chat/completions" : base + "/v1/chat/completions";
    } else if (provider === "anthropic") {
      targetUrl = "https://api.anthropic.com/v1/messages";
    } else {
      targetUrl = `${(resolvedBaseUrl || "http://localhost:8000").replace(/\/+$/, "")}/v1/chat/completions`;
    }

    // Build payload
    let requestBody: Record<string, unknown>;
    if (provider === "anthropic") {
      const systemMsg = messages.find((m) => m.role === "system");
      requestBody = {
        model,
        messages: messages.filter((m) => m.role !== "system"),
        system: options.systemPrompt || systemMsg?.content,
        max_tokens: 4096,
        temperature: options.temperature ?? 0.3,
        stream: Boolean(options.onToken),
      };
    } else {
      requestBody = {
        model,
        messages,
        temperature: options.temperature ?? 0.3,
        stream: Boolean(options.onToken),
      };
      if (options.json) {
        requestBody.response_format = { type: "json_object" };
      }
    }

    // When running in the browser, route through byok-proxy for CORS bypass
    const needsCorsProxy = isBrowser() && (provider === "groq" || provider === "openai" || provider === "anthropic");
    const fetchUrl = needsCorsProxy ? "/api/ai/byok-proxy" : targetUrl;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (needsCorsProxy) {
      headers["x-byok-target-url"] = targetUrl;
      headers["x-byok-auth"] = `Bearer ${apiKey}`;
      headers["x-byok-provider"] = provider;
    } else {
      if (provider === "anthropic") {
        headers["x-api-key"] = apiKey;
        headers["anthropic-version"] = "2023-06-01";
      } else {
        headers["Authorization"] = `Bearer ${apiKey}`;
      }
    }

    const res = await fetch(fetchUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
      signal: options.signal,
      cache: "no-store",
      redirect: "error",
      credentials: needsCorsProxy ? "same-origin" : "omit",
    });

    if (!res.ok) {
      if (needsCorsProxy && res.status === 401) {
        // This same-origin reply is produced by our relay; inspect only its code.
        const json = await res.json().catch(() => null);
        if (json?.error?.code === "AUTH_REQUIRED") {
          throw new PublicProviderError("Sign in to use this provider, or switch to Gemini.");
        }
      } else {
        discardProviderBody(res);
      }
      throw new PublicProviderError(providerFailure(res.status).message);
    }

    if (options.onToken) {
      fullText = await streamOpenAiResponse(res, options.onToken);
    } else {
      const json = await res.json();
      if (provider === "anthropic") {
        fullText = json.content?.[0]?.text || "";
      } else {
        fullText = json.choices?.[0]?.message?.content || "";
      }
    }
  }

  if (trackConfiguredStatus) {
    markProviderConnectionStatus(provider, true);
  }
  } catch (err) {
    if (trackConfiguredStatus && !(err instanceof Error && err.name === "AbortError")) {
      markProviderConnectionStatus(provider, false);
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new DOMException("The provider request was cancelled.", "AbortError");
    }
    // Google SDK errors can contain prompts or arbitrary keys; trust only the
    // numeric HTTP status, never the upstream detail or the exception cause.
    const status = err && typeof err === "object" && "status" in err ? err.status : undefined;
    if (typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599) {
      throw new PublicProviderError(providerFailure(status).message);
    }
    throw publicProviderError(err);
  }

  // 4. Parse structured JSON if requested
  let parsedData: T | undefined = undefined;
  if (options.json) {
    try {
      const cleaned = stripCodeFences(fullText);
      parsedData = JSON.parse(cleaned) as T;
    } catch {
      // Return raw string if JSON parsing fails
    }
  }

  return {
    text: fullText,
    data: parsedData,
    provider,
    model,
    latencyMs: Date.now() - startTime,
  };
}
