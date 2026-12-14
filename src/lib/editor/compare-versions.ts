import { managedResumeExport } from "@/lib/export/resume-text";

export type Change = {
  section: string;
  kind: "Moved" | "Edited" | "Added" | "Removed";
  before?: string;
  after?: string;
  from?: number;
  to?: number;
};

function sections(source: string) {
  const groups = new Map<string, string[]>();
  function add(title: string, lines: string[]) {
    let name = title;
    for (let n = 2; groups.has(name); n++) name = title + " (" + n + ")";
    groups.set(name, lines.filter(Boolean));
  }
  const managed = managedResumeExport(source);
  if (managed) {
    const { candidateName, contactLine, sections } = managed.sections;
    add("Header", [candidateName, contactLine]);
    for (const section of sections) add(section.title, section.lines);
  } else {
    let title = "Header";
    let lines: string[] = [];
    for (const raw of source.split(/\r?\n/)) {
      const line = raw.trim();
      const heading = line.match(/^#(?:resume-)?section\(\s*"([^"]+)"\s*\)/)?.[1]
        ?? line.match(/^=+\s+(.+)$/)?.[1];
      if (heading) {
        add(title, lines);
        title = heading;
        lines = [];
      } else if (line && !line.startsWith("//")) {
        lines.push(line.replace(/^[-+]\s+/, ""));
      }
    }
    add(title, lines);
  }
  return groups;
}

// Keep the longest ordered subset of exact matches. Insertions and removals
// shift line numbers but do not count as moves.
function stableIndices(matches: number[]) {
  const tails: number[] = [];
  const parent: number[] = [];
  matches.forEach((old, i) => {
    if (old < 0) return;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (matches[tails[mid]] < old) lo = mid + 1;
      else hi = mid;
    }
    parent[i] = tails[lo - 1] ?? -1;
    tails[lo] = i;
  });
  const stable = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = parent[i]) stable.add(i);
  return stable;
}

export function compareVersions(baseline: string, current: string) {
  const left = sections(baseline);
  const right = sections(current);
  const changes: Change[] = [];
  for (const section of new Set([...left.keys(), ...right.keys()])) {
    const before = left.get(section) ?? [];
    const after = right.get(section) ?? [];
    const positions = new Map<string, number[]>();
    for (let i = before.length - 1; i >= 0; i--) {
      const line = before[i];
      if (!positions.has(line)) positions.set(line, []);
      positions.get(line)!.push(i);
    }
    const matches = after.map(line => positions.get(line)?.pop() ?? -1);
    const stable = stableIndices(matches);
    const used = new Set(matches);
    const unmatched = before.map((_, i) => i).filter(i => !used.has(i));
    // With one edit and one relocation, the edited line can be the only
    // anchor. Treat it as stationary when the surviving lines stay ordered.
    if (unmatched.length === 1 && before.length === after.length && stable.size === before.length - 1) {
      const edit = matches.indexOf(-1);
      if (Math.abs(edit - unmatched[0]) === 1) {
        const words = new Set(before[unmatched[0]].toLowerCase().split(/\s+/));
        if (after[edit].toLowerCase().split(/\s+/).some(word => words.has(word))) {
          stable.delete(unmatched[0]);
        }
      }
    }
    let cursor = 0;
    after.forEach((line, i) => {
      if (stable.has(i)) return;
      const old = matches[i];
      if (old >= 0) {
        changes.push({ section, kind: "Moved", before: line, after: line, from: old + 1, to: i + 1 });
      } else if (cursor < unmatched.length) {
        changes.push({ section, kind: "Edited", before: before[unmatched[cursor++]], after: line });
      } else {
        changes.push({ section, kind: "Added", after: line });
      }
    });
    for (; cursor < unmatched.length; cursor++) {
      changes.push({ section, kind: "Removed", before: before[unmatched[cursor]] });
    }
  }
  return changes;
}
