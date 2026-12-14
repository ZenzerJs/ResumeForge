import { expect, it, vi } from "vitest";
import { recordTokenUsage, withTokenUsage } from "@/lib/ai/token-usage";
import { completeText as openai } from "@/lib/ai/providers/openai";
import { completeText as anthropic } from "@/lib/ai/providers/anthropic";
import { completeText as gemini } from "@/lib/ai/providers/gemini";
import { safeFetch } from "@/lib/security/safe-fetch";

vi.mock("@/lib/security/safe-fetch", () => ({ safeFetch: vi.fn() }));

it.each([
  ["openai", openai, { usage: { prompt_tokens: 45, completion_tokens: 12 } }],
  ["anthropic", anthropic, { usage: { input_tokens: 45, output_tokens: 12 } }],
  ["gemini", gemini, { usageMetadata: { promptTokenCount: 45, candidatesTokenCount: 12 } }],
] as const)("keeps reported %s usage even if content is missing", async (provider, complete, payload) => {
  vi.mocked(safeFetch).mockResolvedValueOnce(Response.json(payload));
  const post = withTokenUsage(async () => {
    const result = await complete({ provider, apiKey: "synthetic" }, [{ role: "user", content: "test" }], false);
    expect(result.success).toBe(false);
    return Response.json({}, { status: 502 });
  });
  const response = await post();
  expect(response.status).toBe(502);
  expect(response.headers.get("x-rf-input-tokens")).toBe("45");
  expect(response.headers.get("x-rf-output-tokens")).toBe("12");
});

it("adds only counts from the same request and omits malformed or missing counts", async () => {
  const post = withTokenUsage(async (input?: number) => {
    recordTokenUsage(input, -1);
    await Promise.resolve();
    recordTokenUsage(input, "123");
    recordTokenUsage(0.2, Number.MAX_SAFE_INTEGER + 1);
    return Response.json({});
  });
  const responses = await Promise.all([post(8), post(), post(0)]);
  expect(responses.map(r => r.headers.get("x-rf-input-tokens"))).toEqual(["16", null, "0"]);
  for (const response of responses) expect(response.headers.has("x-rf-output-tokens")).toBe(false);
});
