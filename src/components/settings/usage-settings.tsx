import { useEffect, useState } from "react";
import { clearUsageHistory, readUsage, setBudget, type Usage } from "@/lib/ai/usage";
import { estimateUsd, formatUsd, getRate } from "@/lib/ai/pricing";
import { usesStandardEndpoint } from "@/lib/ai/request-preview";

export function UsageSettings({ provider, model, baseUrl }: { provider: string; model: string; baseUrl: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [message, setMessage] = useState("");
  const rate = usesStandardEndpoint(provider, baseUrl) ? getRate(provider, model) : null;

  useEffect(() => {
    function refresh() {
      try {
        setUsage(readUsage());
      } catch {
        setUsage(null);
        setMessage("Usage unavailable. Check browser storage and reload.");
      }
    }
    refresh();
    window.addEventListener("rf-usage-change", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener("rf-usage-change", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, []);

  return (
    <section id="ai-usage" className="scroll-mt-24 space-y-4 border-t border-hairline pt-6 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">AI usage</h2>
        {usage && <strong className="tabular-nums">{usage.requests}{usage.limit ? " / " + usage.limit : ""} requests · {usage.month} UTC</strong>}
      </div>
      <p className="text-muted-foreground">
        Counts AI requests from this workspace in this browser. Each send reserves a slot, including timeouts and retries.
        Resets on the first of each month at 00:00 UTC. Connection tests, server-only calls and use elsewhere on the same key are excluded.
      </p>
      <div className="border-l-2 border-primary pl-3">
        <p className="font-medium break-words">Estimated rate · {model}</p>
        {rate ? (
          <p className="text-text-secondary">
            ${rate.input} input · ${rate.output} output per million tokens (USD) ·{" "}
            <a className="underline" href={rate.url} target="_blank" rel="noreferrer">Provider rates checked {rate.checked}</a>
          </p>
        ) : <p>Unknown</p>}
      </div>
      {usage && <>
        <form key={String(usage.warning) + "/" + usage.limit} className="flex flex-wrap items-end gap-3" onSubmit={async event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const warning = Number(fields.get("warning")) || null;
          const limit = Number(fields.get("limit")) || null;
          if (warning && limit && warning > limit) {
            setMessage("Set the warning at or below the monthly limit.");
            return;
          }
          try {
            await setBudget(warning, limit);
            setMessage("Limits saved in this browser.");
          } catch {
            setMessage("Couldn’t save limits. Check browser storage and try again.");
          }
        }}>
          {(["warning", "limit"] as const).map(field => (
            <label key={field} className="min-w-32 flex-1 font-medium">
              {field === "warning" ? "Warn after" : "Monthly limit"}
              <input id={"usage-" + field} type="number" min="1" max="999999" step="1" name={field} placeholder="Off"
                defaultValue={usage[field] ?? ""}
                className="mt-1 block w-full rounded-md border border-control bg-inset px-3 py-2 text-foreground" />
            </label>
          ))}
          <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground">Save limits</button>
        </form>
        <p className="text-xs text-muted-foreground">Leave a field blank to switch it off. Estimates use standard text rates. Your provider may apply discounts or additional charges.</p>
        {usage.rows.length > 0 && <>
          <ul className="divide-y divide-hairline">
            {usage.rows.map(row => {
              const rateUsed = getRate(row.provider, row.model);
              const cost = row.requests === row.measured ? estimateUsd(row.provider, row.model, row.input, row.output) : null;
              return (
                <li key={[row.date, row.provider, row.model].join("/")} className="py-3">
                  <div className="flex flex-wrap justify-between gap-2 font-medium">
                    <span>{row.provider} · {row.model}</span>
                    <span>Estimated cost {formatUsd(cost)}</span>
                  </div>
                  <p className="text-xs text-text-secondary">
                    {row.date} UTC · {row.requests} request{row.requests === 1 ? "" : "s"} ·{" "}
                    {row.measured ? row.input + " input / " + row.output + " output tokens reported for " + row.measured + " of " + row.requests : "Tokens unknown"}
                    {rateUsed && <> · <a className="underline" href={rateUsed.url} target="_blank" rel="noreferrer">Rates checked {rateUsed.checked}</a></>}
                  </p>
                </li>
              );
            })}
          </ul>
          <button type="button" className="py-2 underline" onClick={async () => {
            if (!window.confirm("Clear local usage details? Your monthly count stays. This won’t cancel provider charges.")) return;
            try {
              await clearUsageHistory();
              setMessage("Local history cleared. Monthly count and provider charges are unchanged.");
            } catch {
              setMessage("Couldn’t clear history. Try again.");
            }
          }}>Clear history</button>
        </>}
      </>}
      <p role="status">{message}</p>
    </section>
  );
}
