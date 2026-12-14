import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocalDay } from "@/components/tracker/use-local-day";
import { dueLabels, scheduleCounts } from "@/lib/jobs/application-dates";
import { workspaceStorage, workspaceInvalidated } from "@/lib/workspace-storage";

export function ApplicationSchedule({ guest }: { guest: boolean }) {
  const today = useLocalDay();
  const [summary, setSummary] = useState<{ day: string; counts: Record<string, number> }>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (guest) {
        const rows = JSON.parse(workspaceStorage.getItem("resumeforge_guest_jobs") ?? "[]");
        return Array.isArray(rows) ? scheduleCounts(rows, today) : undefined;
      }
      const response = await fetch(`/api/jobs?summary=schedule&today=${today}`, {
        signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) return;
      return (await response.json()).data;
    }
    void load().then(counts => {
      if (!controller.signal.aborted && !workspaceInvalidated() &&
          Object.keys(dueLabels).every(key => Number.isSafeInteger(counts?.[key]))) {
        setSummary({ day: today, counts });
      }
    }).catch(() => { /* A failed schedule must leave the rest of Home usable. */ });
    return () => controller.abort();
  }, [guest, today]);
  if (summary?.day !== today) return null;
  const { counts } = summary;
  if (!counts.today && !counts.overdue && !counts.upcoming) return null;
  return (
    <section aria-label="Application schedule" className="mx-auto max-w-7xl px-5 py-6 sm:px-12">
      <h2 className="mb-3 text-xl font-semibold">Application schedule</h2>
      <div className="grid grid-cols-2 gap-x-5 sm:grid-cols-4">
        {Object.entries(dueLabels).map(([key, label]) => (
          <Link key={key} href={`/tracker?due=${key}`} prefetch={false}
            className="flex items-center justify-between gap-2 border-t border-hairline py-3 text-sm hover:underline">
            {label}<strong className="text-xl tabular-nums text-primary">{counts[key]}</strong>
          </Link>
        ))}
      </div>
    </section>
  );
}
