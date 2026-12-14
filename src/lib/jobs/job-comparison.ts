import { extractJobIntelligence } from "./job-intelligence";
import { extractRequisitionUrl } from "./posting-identity";

export interface ComparisonJob {
  id: string;
  externalId: string;
  applyUrl: string;
  companyName: string;
  title: string;
  location: string;
  workplaceType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  postedAt: string | null;
  createdAt: string;
  fitStatus?: string;
  compatibility?: { matchedSkills: string[]; missingSkills: string[] };
}

export const comparisonKey = (job: ComparisonJob) =>
  extractRequisitionUrl(job.applyUrl) ?? "id:" + job.id;

export function toggleComparison<T extends ComparisonJob>(selected: T[], job: T): T[] {
  const key = comparisonKey(job);
  if (selected.some(row => comparisonKey(row) === key)) {
    return selected.filter(row => comparisonKey(row) !== key);
  }
  return selected.length >= 4 ? selected : [...selected, job];
}

// Preserve the source units. Connector numeric bounds alone have no period.
function pay(job: ComparisonJob, text: string) {
  const excerpt = text.split(/\n|(?<=[.!?])\s+/).find(line =>
    /(?:[$€£]\s*\d|\b(?:CAD|USD|GBP|EUR)\s*[\d$]|\d\s*(?:CAD|USD|GBP|EUR)\b)/i.test(line) &&
    /\b(?:salary|compensation|base pay|wage|annual(?:ly)?|hour(?:ly)?|hr|year|yr|month(?:ly)?|week(?:ly)?)\b/i.test(line)
  );
  if (excerpt) return excerpt.trim();
  const { salaryMin: low, salaryMax: high } = job;
  if (low == null && high == null) return "Unknown";
  const number = (n: number) => n.toLocaleString("en-US");
  const amount = low != null && high != null
    ? low === high ? number(low) : number(low) + " – " + number(high)
    : low != null ? "From " + number(low) : "Up to " + number(high!);
  return amount + " " + (job.salaryCurrency?.trim() || "currency unknown") + " · period unknown";
}

export type PostingCheck = { state: "available"; text: string } | { state: "unavailable" | "error" };

export async function checkPosting(id: string, signal: AbortSignal): Promise<PostingCheck> {
  try {
    const response = await fetch("/api/connectors/jobs?id=" + encodeURIComponent(id), { signal, cache: "no-store" });
    if (response.status === 404 || response.status === 410) return { state: "unavailable" };
    if (!response.ok) return { state: "error" };
    const result = await response.json();
    const row = result?.data;
    if (!result?.success || row?.id !== id || typeof row.description !== "string") return { state: "error" };
    return { state: "available", text: row.description };
  } catch {
    return { state: "error" };
  }
}

export function comparisonRows(job: ComparisonJob, check?: PostingCheck) {
  const text = check?.state === "available" ? check.text : "";
  const intelligence = extractJobIntelligence({
    jobId: job.id, rawDescription: text, notes: "Location: " + job.location,
    postedDate: job.postedAt, capturedAt: job.createdAt,
  });
  const compatible = job.fitStatus === "scored" ? job.compatibility : undefined;
  const matched = compatible?.matchedSkills?.length ?? 0;
  const total = matched + (compatible?.missingSkills?.length ?? 0);
  const mode = intelligence.workMode === "unknown"
    ? job.workplaceType?.replaceAll("_", " ").toLowerCase() || "Unknown"
    : intelligence.workplaceLabel;
  return {
    Listing: !check ? "Checking…" : check.state === "unavailable" ? "Expired or removed"
      : check.state === "error" ? "Could not verify availability" : "Listed in Discover",
    Location: job.location?.trim() || "Unknown",
    Workplace: intelligence.workplaceExcerpt ? mode + " · " + intelligence.workplaceExcerpt : mode,
    Pay: pay(job, text),
    Deadline: intelligence.constraints.find(row => row.category === "deadline")?.excerpt ?? "Unknown",
    "Verified coverage": total ? matched + " of " + total + " required skills" : "Unknown",
  };
}
