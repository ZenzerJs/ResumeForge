import { describe, expect, it } from "vitest";
import { estimateUsd, formatUsd, getRate } from "@/lib/ai/pricing";

describe("AI text pricing", () => {
  it.each([
    ["gemini", "gemini-2.5-flash-lite", 0.10, 0.40],
    ["openai", "gpt-4.1", 2, 8],
    ["openai", "gpt-4.1-mini", 0.40, 1.60],
    ["anthropic", "claude-sonnet-4-20250514", 3, 15],
    ["groq", "openai/gpt-oss-120b", 0.33, 0.71],
  ] as const)("prices %s %s per million tokens", (provider, model, input, output) => {
    expect(getRate(provider, model)).toEqual({
      input, output, checked: "2026-12-13", url: expect.stringMatching(/^https:\/\//),
    });
    expect(estimateUsd(provider, model, 1_000_000, 0)).toBe(input);
    expect(estimateUsd(provider, model, 0, 1_000_000)).toBe(output);
  });

  it("keeps full precision until display", () => {
    expect(estimateUsd("openai", "gpt-4.1", 10, 2)).toBe(0.000036);
    expect(formatUsd(0.000036)).toBe("<$0.0001");
    expect(formatUsd(0.12345)).toBe("$0.1235");
    expect(formatUsd(0)).toBe("$0.00");
  });

  it.each([
    ["custom", "gpt-4.1"],
    ["gemini", "gemini-2.5-flash"],
    ["ollama", "llama3"],
    ["openai", "gpt-4.1-unknown"],
    ["groq", "llama-3.3-70b-versatile"],
  ])("leaves %s %s unpriced", (provider, model) => {
    expect(getRate(provider, model)).toBeNull();
    expect(estimateUsd(provider, model, 0, 0)).toBeNull();
    expect(formatUsd(null)).toBe("Unknown");
  });

  it("rejects invalid token counts", () => {
    expect(estimateUsd("openai", "gpt-4.1", -1, 0)).toBeNull();
    expect(estimateUsd("openai", "gpt-4.1", 1, NaN)).toBeNull();
  });
});
