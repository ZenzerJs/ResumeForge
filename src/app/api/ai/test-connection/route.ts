import { NextResponse } from "next/server";
import { ProviderConfigSchema } from "@/lib/ai/types";
import { testProviderConnection } from "@/lib/ai/gateway";
import { redactKeys } from "@/lib/ai/redact";
import { readLimitedBytes, BodyLimitError } from "@/lib/ai/relay-body";
import { getRequestUserId, guestSaveResponse } from "@/lib/security/auth-request";
import { isDemoMode } from "@/lib/demo-mode";
import { originAllowed } from "@/lib/security/session";

const CLOUD_BYOK_PROVIDERS = new Set(["gemini", "openai", "anthropic", "groq"]);

async function testConnection(request: Request) {
  const demoMode = isDemoMode();
  const hasOrigin = Boolean(request.headers.get("origin") || request.headers.get("referer"));
  let isGuestRequest = false;

  if (demoMode) {
    if (!hasOrigin || !originAllowed(request)) {
      return NextResponse.json(
        { success: false, provider: "unknown", error: "Invalid request origin", message: "Invalid request origin" },
        { status: 403 }
      );
    }
    const userId = await getRequestUserId(request);
    isGuestRequest = !userId;
  } else {
    const userId = await getRequestUserId(request);
    if (!userId) {
      if (!hasOrigin) {
        return guestSaveResponse();
      }
      if (!originAllowed(request)) {
        return NextResponse.json(
          { success: false, provider: "unknown", error: "Invalid request origin", message: "Invalid request origin" },
          { status: 403 }
        );
      }
      isGuestRequest = true;
    }
  }

  try {
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder().decode(await readLimitedBytes(request.body, 16 * 1024, 10_000)));
    } catch (err) {
      if (err instanceof BodyLimitError) {
        return NextResponse.json({ success: false, provider: "unknown", message: "Provider configuration is too large." }, { status: 413 });
      }
      return NextResponse.json(
        { success: false, provider: "unknown", error: "Invalid JSON payload", message: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    if (isGuestRequest && body && typeof body === "object" && "baseUrl" in body && typeof body.baseUrl === "string" && body.baseUrl.trim()) {
      return NextResponse.json(
        { success: false, provider: "unknown", message: "Sign in to use a custom endpoint base URL." },
        { status: 403 }
      );
    }
    const parseResult = ProviderConfigSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          provider: "unknown",
          message: "Invalid provider configuration. Check the provider, endpoint and model.",
        },
        { status: 400 }
      );
    }

    let configToTest = parseResult.data;
    if (isGuestRequest) {
      if (!CLOUD_BYOK_PROVIDERS.has(configToTest.provider)) {
        return NextResponse.json(
          {
            success: false,
            provider: configToTest.provider,
            message: "Sign in to test local or custom AI endpoints.",
          },
          { status: 401 }
        );
      }
      const explicitApiKey = configToTest.apiKey?.trim();
      if (!explicitApiKey) {
        return NextResponse.json(
          {
            success: false,
            provider: configToTest.provider,
            message: "API key is required to test a connection before signing in.",
          },
          { status: 400 }
        );
      }
      configToTest = {
        provider: configToTest.provider,
        apiKey: explicitApiKey,
        model: configToTest.model,
      };
    }

    const result = await testProviderConnection(configToTest);

    // Explicit security guarantee: return only sanitized non-sensitive fields
    return NextResponse.json({
      success: result.success,
      provider: result.provider,
      message: redactKeys(result.message, [configToTest.apiKey]),
      modelCount: result.modelCount,
      availableModels: result.availableModels?.filter(id => redactKeys(id, [configToTest.apiKey]) === id),
      latencyMs: result.latencyMs,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        provider: "unknown",
        message: "The connection test could not be completed.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const response = await testConnection(request);
  response.headers.set("cache-control", "no-store");
  return response;
}
