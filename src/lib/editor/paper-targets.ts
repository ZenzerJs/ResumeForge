import type { PreviewTextItem } from "@/lib/typst/preview-mapping";
import { parseManagedResume } from "@/lib/typst/resume-document";
import {
  isResumeSourceSafeForForm,
  parseTypstToStructuredModel,
} from "./mode-utils";
import { layouts } from "./resume-design";

export interface PaperTarget {
  section: string;
  field: string;
  label: string;
}
interface Entry extends PaperTarget {
  text: string;
}
interface Group {
  heading: string;
  target: PaperTarget;
  entries: Entry[];
}

function groupsFor(source: string): Group[] {
  const managed = parseManagedResume(source);
  if (managed) {
    const { header, sections } = managed.document;
    const groups: Group[] = [
      {
        heading: "",
        target: {
          section: "header",
          field: "header-0",
          label: "Personal details",
        },
        entries: header.map((block, i) => ({
          section: "header",
          field: "header-" + i,
          label: "Personal details",
          text: block.text,
        })),
      },
    ];
    sections.forEach(({ heading, blocks }, i) => {
      if (managed.document.design && !blocks.length) return;
      const section = String(i),
        label = heading.text;
      const entries: Entry[] = [];
      blocks.forEach((block, j) => {
        if (
          !entries.length ||
          ["entry-title", "skill", "paragraph"].includes(block.kind)
        )
          entries.push({
            section,
            field: "block-" + i + "-" + j,
            label: label + " · " + block.text.slice(0, 45),
            text: block.text,
          });
      });
      groups.push({
        heading: label,
        target: { section, field: "heading-" + i, label },
        entries,
      });
    });
    return groups;
  }
  if (!isResumeSourceSafeForForm(source)) return [];
  const model = parseTypstToStructuredModel(source);
  const identity = {
    section: "contact",
    field: "fullName",
    label: "Personal details",
  };
  const groups: Group[] = [{ heading: "", target: identity, entries: [] }];
  if (model.summary.trim())
    groups.push({
      heading: "Summary",
      target: { ...identity, field: "summary", label: "Summary" },
      entries: [],
    });
  for (const section of model.order ?? layouts.experience) {
    const entries: Entry[] = [];
    const heading = section[0].toUpperCase() + section.slice(1);
    if (section === "skills") {
      model.skills.forEach(({ category, items }, i) => {
        const text = category.trim() || items.trim();
        if (text)
          entries.push({
            section,
            field:
              "skill-" + i + "-" + (category.trim() ? "category" : "items"),
            text,
            label: "Skills · " + text,
          });
      });
    } else {
      model[section].forEach((row, i) => {
        const key = (["title", "role", "location", "date"] as const).find(
          (key) => row[key].trim(),
        );
        const bullet = row.bullets.findIndex((b) => b.trim());
        if (!key && bullet < 0) return;
        const text = key ? row[key] : row.bullets[bullet];
        entries.push({
          section,
          field: section + "-" + i + "-" + (key ?? "bullet-" + bullet),
          text,
          label: heading + " · " + text.slice(0, 45),
        });
      });
    }
    if (entries.length)
      groups.push({
        heading,
        target: { ...entries[0], label: heading },
        entries,
      });
  }
  return groups;
}

const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]/gu, "");

// Use actual typeset lines, including their page breaks. Headings and entries
// are consumed in print order so two positions at one company stay distinct.
export function paperTargets(source: string, items: PreviewTextItem[]) {
  const groups = groupsFor(source);
  if (!groups.length) return [];
  const lines: { page: number; top: number; bottom: number; text: string }[] =
    [];
  for (const item of [...items].sort(
    (a, b) => a.page - b.page || a.top - b.top || a.left - b.left,
  )) {
    const prev = lines.at(-1);
    if (
      prev &&
      prev.page === item.page &&
      item.top < prev.bottom - item.height * 0.35
    ) {
      prev.text += normalize(item.text);
      prev.bottom = Math.max(prev.bottom, item.top + item.height);
    } else
      lines.push({
        page: item.page,
        top: item.top,
        bottom: item.top + item.height,
        text: normalize(item.text),
      });
  }
  const spans: (PaperTarget & { page: number; top: number; bottom: number })[] =
    [];
  let group = 0,
    next = 0,
    active = groups[0].target;
  for (const line of lines) {
    const following = groups[group + 1];
    if (following && line.text === normalize(following.heading)) {
      group++;
      next = 0;
      active = following.target;
    } else {
      const entry = groups[group].entries[next];
      if (
        entry &&
        line.text &&
        (line.text.includes(normalize(entry.text)) ||
          (line.text.length >= 5 &&
            normalize(entry.text).startsWith(line.text)))
      ) {
        active = entry;
        next++;
      }
    }
    const prev = spans.at(-1);
    if (prev && prev.page === line.page && prev.field === active.field)
      prev.bottom = line.bottom;
    else
      spans.push({
        ...active,
        page: line.page,
        top: line.top,
        bottom: line.bottom,
      });
  }
  // Avoid linking unmatched content to a different section.
  if (group !== groups.length - 1) return [];
  return spans.map((span, i) => {
    const before = spans[i - 1],
      after = spans[i + 1];
    const top =
      span.top -
      Math.min(
        0.65,
        before?.page === span.page ? (span.top - before.bottom) / 2 : 0.65,
      );
    const bottom =
      span.bottom +
      Math.min(
        0.8,
        after?.page === span.page ? (after.top - span.bottom) / 2 : 0.8,
      );
    return { ...span, top, height: bottom - top };
  });
}
