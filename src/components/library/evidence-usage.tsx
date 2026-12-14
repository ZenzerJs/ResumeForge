import Link from "next/link";
import { useEffect, useState } from "react";
import type { EvidenceUsage } from "@/lib/db/evidence-usage";
import type { EvidenceItem } from "./library-workspace";

type History = { owner: string; rows: Map<string, EvidenceUsage> | null };

export function useEvidenceUsage(userId?: string | null) {
  const [history, setHistory] = useState<History>();
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function refresh() {
      try {
        const response = await fetch("/api/evidence/usage", { signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const result: { userId: string; data: (EvidenceUsage & { id: string })[] } = await response.json();
        if (userId !== result.userId || !Array.isArray(result.data)) throw new Error();
        const rows = new Map(result.data.map(entry => [entry.id, entry]));
        if (!signal.aborted) setHistory({ owner: result.userId, rows });
      } catch {
        if (!signal.aborted && userId) setHistory({ owner: userId, rows: null });
      }
    }
    void refresh();
    return () => controller.abort();
  }, [userId]);
  return history?.owner === userId ? history?.rows : undefined;
}

export function EvidenceUsageDetails({ item, rows, onEdit }: {
  item: EvidenceItem;
  rows: ReturnType<typeof useEvidenceUsage>;
  onEdit: (opener: HTMLButtonElement) => void;
}) {
  const usage = rows?.get(item.id);
  const accepted = usage?.accepted ?? [];
  const suggested = item.status === "verified" ? usage?.suggested ?? [] : [];
  const versions = accepted.reduce((sum, role) => sum + role.versions.length, 0);
  if (!rows) return <p className="mt-3 text-xs text-muted-foreground sm:pl-7">
    {rows === null ? "Usage unavailable. Reload to try again." : "Loading usage…"}
  </p>;

  return (
    <details className="mt-3 text-sm text-text-secondary sm:pl-7" data-testid="evidence-usage">
      <summary className="w-fit cursor-pointer rounded-md py-2 font-medium text-foreground focus-visible:ring-2 focus-visible:ring-primary">
        Accepted edits for {accepted.length} {accepted.length === 1 ? "job" : "jobs"}
        {versions > 0 && <span className="font-normal text-text-secondary"> · {versions} saved {versions === 1 ? "version" : "versions"}</span>}
      </summary>
      <div className="space-y-2 border-l border-hairline pl-3">
        {!accepted.length && <p>No accepted edits cite this item yet.</p>}
        {accepted.map(role => (
          <div key={role.id}>
            <p className="font-semibold text-foreground">{role.roleTitle || "Untitled role"} · {role.company || "Unknown company"}</p>
            <ul>
              {role.versions.map(version => (
                <li key={version.id} className="break-words">
                  <Link prefetch={false} href={"/editor?variantId=" + encodeURIComponent(version.id)}
                    className="inline-block rounded-sm py-1 text-primary underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-primary">
                    {version.title} · {version.date.slice(0, 10)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {suggested.length > 0 && <div>
          <p className="font-medium text-foreground">Open suggestions (excluded from the count)</p>
          <ul>{suggested.map(job => <li key={job.id}>{job.roleTitle || "Untitled role"} · {job.company || "Unknown company"}</li>)}</ul>
        </div>}
        <p className="text-xs">Submitted use is unknown. Saved versions don’t confirm which file you sent.</p>
        {item.status !== "archived" && (!accepted.length || !item.bullets.some(b => b.verified)) && <div>
          <p>What did you contribute, and what changed as a result?</p>
          <button type="button" onClick={event => onEdit(event.currentTarget)}
            className="min-h-10 rounded-md font-semibold text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary">
            Edit evidence
          </button>
        </div>}
      </div>
    </details>
  );
}
