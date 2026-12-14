import { extractResumeFacts } from "./extract";
import { parseDateRange, tokenizeTitle } from "./normalize";
import type { FactDateRange } from "./types";

type EmploymentIssue = {
  severity: "warning" | "info";
  message: string;
  master?: string;
  draft: string;
};

// Parse each endpoint separately so a bare year retains its full uncertainty
// and the hyphen in an ISO month isn't treated as the range separator.
const month = "(?:0?[1-9]|1[0-2])";
const year = "(?:19|20)\\d{2}";
const date = `(?:${year}[-/]${month}|${month}[-/]${year}|(?:[a-z]+\\.?[,]?\\s+)?${year})`;
const range = new RegExp(`^(${date})(?:\\s*(?:--?|–|—|to)\\s*(${date}|present|current|now))?$`, "i");

function bounds(value: string) {
  if (/^(present|current|now)$/i.test(value)) return { min: Infinity, max: Infinity };
  const normalized = value.replace(/^(\d{4})[-/](\d{1,2})$/, "$2/$1").replace("-", "/");
  const { startIso, endIso } = parseDateRange(normalized);
  if (!startIso || !endIso) return undefined;
  return { min: Number(startIso.replace("-", "")), max: Number(endIso.replace("-", "")) };
}

function dates(facts: FactDateRange[]) {
  return facts.flatMap(({ raw, employerNormalized }) => {
    const match = range.exec(raw);
    if (!match) return [];
    const start = bounds(match[1]);
    const end = bounds(match[2] ?? match[1]);
    if (!start || !end) return [];
    return [{ raw, employerNormalized, start, end, single: !match[2], reversed: start.min > end.max }];
  });
}

type Dates = ReturnType<typeof dates>[number];

function conflicts(a: Dates, b: Dates) {
  if (a.single || b.single) return a.start.min > b.end.max || b.start.min > a.end.max;
  return a.start.min > b.start.max || b.start.min > a.start.max ||
    a.end.min > b.end.max || b.end.min > a.end.max;
}

export function employmentIssues(master: string, draft: string): EmploymentIssue[] {
  const baseline = extractResumeFacts(master);
  const variant = extractResumeFacts(draft);
  const issues: EmploymentIssue[] = [];
  const employers = new Map(variant.employers.map(e => [e.normalized, e.raw]));
  const originals = dates(baseline.dateRanges);
  const entries = dates(variant.dateRanges);

  for (const [index, entry] of entries.entries()) {
    const key = entry.employerNormalized;
    const name = key && employers.get(key);
    if (entry.reversed) {
      issues.push({
        severity: "warning",
        message: `The start date${name ? ` at ${name}` : ""} comes after the end date.`,
        draft: entry.raw,
      });
      continue;
    }
    if (!name) continue;
    // Promotions and returning employees can have several valid ranges.
    // Only assert a conflict when the pairing is unambiguous.
    const unique = baseline.dateRanges.filter(d => d.employerNormalized === key).length === 1 &&
      variant.dateRanges.filter(d => d.employerNormalized === key).length === 1;
    const original = originals.find(d => d.employerNormalized === key);
    if (unique && original && !original.reversed && conflicts(original, entry)) {
      issues.push({
        severity: "warning",
        message: `Employment dates at ${name} differ from the master.`,
        master: original.raw,
        draft: entry.raw,
      });
    }
    for (const other of entries.slice(0, index)) {
      const otherName = other.employerNormalized && employers.get(other.employerNormalized);
      if (!otherName || other.reversed || other.end.max < entry.start.min || entry.end.max < other.start.min) continue;
      issues.push({
        severity: "info",
        message: `Work at ${name} may overlap with ${otherName} (${other.raw}). Concurrent roles can be valid.`,
        draft: entry.raw,
      });
    }
  }

  for (const title of variant.titles) {
    const key = title.employerNormalized;
    const name = key && employers.get(key);
    if (!name) continue;
    const matches = baseline.titles.filter(t => t.employerNormalized === key);
    const normalized = tokenizeTitle(title.raw).join(" ");
    if (!matches.length || matches.some(t => tokenizeTitle(t.raw).join(" ") === normalized)) continue;
    issues.push({
      severity: "info",
      message: `The job title at ${name} differs from the master.`,
      master: matches.map(t => t.raw).join(" / "),
      draft: title.raw,
    });
  }
  return issues;
}
