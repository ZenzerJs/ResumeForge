"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buildEditorHref, buildTailorHref } from "@/lib/tailor/application-context";
import { clearRecent, resolveRecent, type RecentTitle } from "@/lib/tailor/recent-items";
import { workspaceInvalidated } from "@/lib/workspace-storage";

export function RecentItems() {
  const [items, setItems] = useState<RecentTitle[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const titles = await resolveRecent(signal);
        if (!signal.aborted && !workspaceInvalidated()) setItems(titles);
      } catch {
        if (!signal.aborted) setItems([]);
      }
    }
    function reset() {
      controller?.abort();
      setItems([]);
    }
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("resumeforge:leaving-workspace", reset);
    window.addEventListener("resumeforge:recent-cleared", reset);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("resumeforge:leaving-workspace", reset);
      window.removeEventListener("resumeforge:recent-cleared", reset);
    };
  }, []);

  return (
    <>
      <span role="status" className="sr-only">{message}</span>
      {items.length > 0 && (
        <section aria-label="Recently opened" className="mx-auto w-full max-w-7xl border-y border-hairline px-5 py-5 sm:px-12">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h2 className="text-xl font-bold">Recently opened</h2>
            <button className="min-h-11 text-sm text-text-secondary underline underline-offset-4 hover:text-primary"
              onClick={() => {
                if (!clearRecent()) { setMessage("Could not clear recent items."); return; }
                window.dispatchEvent(new Event("resumeforge:recent-cleared"));
                setMessage("Recent items cleared. Your jobs and drafts are unchanged.");
                document.getElementById("workspace-tools-heading")?.focus({ preventScroll: true });
              }}>Clear recent</button>
          </div>
          <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(({ id, kind, title }) => (
              <li key={kind + id} className="min-w-0">
                <Link prefetch={false} className="group flex min-h-11 items-center gap-3 border-t border-hairline py-3 text-sm focus-visible:ring-2 focus-visible:ring-ring"
                  href={kind === "job" ? buildTailorHref({ jobId: id }) : buildEditorHref({ variantId: id })}>
                  <span className="text-xs text-text-secondary">{kind === "job" ? "Job" : "Variant"}</span>
                  <span className="truncate font-semibold group-hover:text-primary">{title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
