type Rate = Readonly<{
  input: number;
  output: number;
  checked: string;
  url: string;
}>;

// Standard text rates in USD per million tokens, excluding cache and batch discounts.
const checked = "2026-12-13";
const rates: ReadonlyArray<readonly [string, string, Rate]> = [
  ["gemini", "gemini-2.5-flash-lite", {
    input: 0.10, output: 0.40, checked,
    url: "https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite",
  }],
  ["openai", "gpt-4.1", {
    input: 2, output: 8, checked,
    url: "https://developers.openai.com/api/docs/models/gpt-4.1",
  }],
  ["openai", "gpt-4.1-mini", {
    input: 0.40, output: 1.60, checked,
    url: "https://developers.openai.com/api/docs/models/gpt-4.1-mini",
  }],
  ["anthropic", "claude-sonnet-4-20250514", {
    input: 3, output: 15, checked,
    url: "https://platform.claude.com/docs/en/about-claude/pricing",
  }],
  ["groq", "openai/gpt-oss-120b", {
    input: 0.33, output: 0.71, checked,
    url: "https://console.groq.com/docs/model/openai/gpt-oss-120b",
  }],
];

export function getRate(provider: string, model: string): Rate | null {
  return rates.find(([p, m]) => p === provider && m === model)?.[2] ?? null;
}

export function estimateUsd(
  provider: string,
  model: string,
  input: number,
  output: number,
): number | null {
  const rate = getRate(provider, model);
  if (!rate || !Number.isSafeInteger(input) || !Number.isSafeInteger(output) || input < 0 || output < 0) {
    return null;
  }
  return (input * rate.input + output * rate.output) / 1_000_000;
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});

export function formatUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return "Unknown";
  if (value > 0 && value < 0.0001) return "<$0.0001";
  return usd.format(value);
}
