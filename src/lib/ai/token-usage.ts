import { AsyncLocalStorage } from "node:async_hooks";

type Usage = { input?: number; output?: number };
const usage = new AsyncLocalStorage<Usage>();

function tokenCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Only numeric counts enter the request context, including on failed output validation.
export function recordTokenUsage(input: unknown, output: unknown) {
  const totals = usage.getStore();
  if (!totals) return;
  if (tokenCount(input)) totals.input = (totals.input ?? 0) + input;
  if (tokenCount(output)) totals.output = (totals.output ?? 0) + output;
}

export function withTokenUsage<Args extends unknown[], Result extends Response>(
  handler: (...args: Args) => Promise<Result>,
) {
  return async (...args: Args): Promise<Result> => {
    const totals: Usage = {};
    const response = await usage.run(totals, handler, ...args);
    if (tokenCount(totals.input)) response.headers.set("x-rf-input-tokens", String(totals.input));
    if (tokenCount(totals.output)) response.headers.set("x-rf-output-tokens", String(totals.output));
    return response;
  };
}
