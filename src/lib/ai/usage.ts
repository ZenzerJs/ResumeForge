import { z } from "zod";
import { usageStorageKey } from "@/lib/workspace-storage";
import { DEFAULT_MODELS } from "@/lib/byok-vault";
import { getRate } from "./pricing";
import { usesStandardEndpoint } from "./request-preview";

type Config = { provider: string; model?: string; baseUrl?: string } | null | undefined;
const count = z.number().int().nonnegative().safe();
const threshold = count.positive().nullable();
const ledger = z.object({
  month: z.string(), requests: count, warning: threshold, limit: threshold, generation: count,
  rows: z.array(z.object({
    date: z.string(), provider: z.string(), model: z.string(),
    requests: count, measured: count, input: count, output: count,
  })),
});
export type Usage = z.infer<typeof ledger>;
export class UsageLimitError extends Error {}

function notice(message: string) {
  window.dispatchEvent(new CustomEvent("rf-usage-notice", { detail: message }));
}

export function readUsage(now = new Date()): Usage {
  const key = usageStorageKey();
  if (!key) throw new UsageLimitError("Workspace unavailable.");
  const raw = window.localStorage.getItem(key);
  const previous = raw === null ? null : ledger.parse(JSON.parse(raw));
  const month = now.toISOString().slice(0, 7);
  if (previous?.month === month) return previous;
  return { month, requests: 0, warning: previous?.warning ?? null, limit: previous?.limit ?? null,
    generation: 0, rows: [] };
}

// Serialize only the read/modify/write. Never hold the lock across a network request.
async function change<T>(update: (data: Usage, date: string) => T) {
  const key = usageStorageKey();
  try {
    if (!key || !navigator.locks) throw new Error();
    return await navigator.locks.request(key, () => {
      if (key !== usageStorageKey()) throw new Error();
      const now = new Date();
      const data = readUsage(now);
      const result = update(data, now.toISOString().slice(0, 10));
      window.localStorage.setItem(key, JSON.stringify(ledger.parse(data)));
      window.dispatchEvent(new Event("rf-usage-change"));
      return result;
    });
  } catch (error) {
    if (error instanceof UsageLimitError || (error instanceof Error && error.name === "AbortError")) throw error;
    throw new UsageLimitError("Couldn’t verify your browser’s AI limit. Use manual editing or the no-key match score.");
  }
}

export function setBudget(warning: number | null, limit: number | null) {
  return change(data => {
    data.warning = threshold.parse(warning);
    data.limit = threshold.parse(limit);
  });
}

export function clearUsageHistory() {
  return change(data => {
    data.rows = [];
    data.generation++;
  });
}

function tokens(headers: Headers, name: string) {
  const value = headers.get(name);
  return value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

export async function withUsage<T>(config: Config, send: () => Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!config || typeof window === "undefined") return send();
  const key = usageStorageKey();
  // Never persist free-form endpoints, model names, credentials or request payloads.
  const provider = ["openai", "gemini", "groq", "anthropic", "ollama"].includes(config.provider)
    ? config.provider : "custom";
  const name = config.model?.trim() ?? "";
  const known = name === DEFAULT_MODELS[provider] || getRate(provider, name);
  const model = known && usesStandardEndpoint(provider, config.baseUrl) ? name : "Other";
  const slot = await change((data, date) => {
    signal?.throwIfAborted();
    if (data.limit !== null && data.requests >= data.limit) {
      throw new UsageLimitError("Monthly AI request limit reached. Use manual editing or the no-key match score.");
    }
    data.requests++;
    return { month: data.month, date, generation: data.generation, warn: data.warning === data.requests };
  }).catch(error => {
    if (error instanceof UsageLimitError) notice(error.message);
    throw error;
  });
  if (slot.warn) notice("You’ve reached your monthly AI request warning.");
  let response: T | undefined;
  let dispatched = false;
  try {
    signal?.throwIfAborted();
    if (key !== usageStorageKey()) throw new UsageLimitError("Workspace changed. Please reload.");
    dispatched = true;
    response = await send();
    return response;
  } finally {
    // Even rejected fetches can have reached a billable provider. Only release
    // a known duplicate or a cancellation before dispatch.
    const headers = response instanceof Response ? response.headers : null;
    const release = !dispatched || headers?.get("x-rf-coalesced") === "1";
    if (key && key === usageStorageKey()) {
      await change(data => {
        if (data.month !== slot.month) return;
        if (release) {
          data.requests = Math.max(0, data.requests - 1);
          return;
        }
        if (data.generation !== slot.generation) return;
        let row = data.rows.find(r => r.date === slot.date && r.provider === provider && r.model === model);
        if (!row) {
          row = { date: slot.date, provider, model, requests: 0, measured: 0, input: 0, output: 0 };
          data.rows.unshift(row);
        }
        row.requests++;
        const input = headers && tokens(headers, "x-rf-input-tokens");
        const output = headers && tokens(headers, "x-rf-output-tokens");
        if (input !== null && output !== null) {
          row.measured++;
          row.input += input;
          row.output += output;
        }
      }).catch(() => notice("Request reserved. Usage details couldn’t be saved."));
    }
  }
}

export function fetchWithUsage(config: Config, url: string, init: RequestInit) {
  return withUsage(config, () => fetch(url, init), init.signal);
}
