import { collapseDuplicateTrackerJobs, type TrackerDedupeCandidate } from "./posting-identity";

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function localDay(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(n => String(n).padStart(2, "0")).join("-");
}

export type ApplicationDates = { deadline?: string | null; followUp?: string | null };
export const dueLabels = { today: "Due today", overdue: "Overdue", upcoming: "Upcoming", undated: "No date" };

export function matchesDue(job: ApplicationDates & {status?: string | null }, due: string, today: string) {
  if (due === "all") return true;
  if (job.status === "ARCHIVED" || job.status === "REJECTED") return false;
  const next = [!job.status || job.status === "SAVED" ? job.deadline : null, job.followUp]
    .filter(isCalendarDate).sort()[0];
  if (!next) return due === "undated";
  return due === (next < today ? "overdue" : next === today ? "today" : "upcoming");
}

export function scheduleCounts(rows: (TrackerDedupeCandidate & ApplicationDates)[], today: string) {
  return Object.fromEntries(Object.keys(dueLabels).map(bucket => [
    bucket,
    collapseDuplicateTrackerJobs(rows.filter(row => matchesDue(row, bucket, today))).length,
  ]));
}
