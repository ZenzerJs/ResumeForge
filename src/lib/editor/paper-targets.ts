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
export interface PaperTargetBand extends PaperTarget {
  page: number;
  top: number;
  bottom: number;
  height: number;
}
export const DEFAULT_FIT_PAGE_WIDTH_PX = 461;
export const DEFAULT_FIT_PAGE_HEIGHT_PX =
  (DEFAULT_FIT_PAGE_WIDTH_PX * 11) / 8.5;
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
    return { ...span, top, bottom, height: bottom - top };
  });
}

const EPSILON = 1e-6;
export const MIN_PAPER_TARGET_PX = 24;

function sectionLabel(label: string) {
  const separatorIndex = label.indexOf(" · ");
  return separatorIndex === -1 ? label : label.slice(0, separatorIndex);
}

function expandIntoFreeSpace(bands: PaperTargetBand[], minHeightPct: number) {
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    const currentHeight = band.bottom - band.top;
    if (currentHeight >= minHeightPct - EPSILON) continue;

    const minBound = i > 0 ? bands[i - 1].bottom : 0;
    const maxBound = i < bands.length - 1 ? bands[i + 1].top : 100;
    const available = maxBound - minBound;
    if (available <= currentHeight + EPSILON) continue;

    const targetHeight = Math.min(minHeightPct, available);
    const needed = targetHeight - currentHeight;
    let nextTop = band.top - needed / 2;
    let nextBottom = band.bottom + needed / 2;

    if (nextTop < minBound) {
      nextTop = minBound;
      nextBottom = Math.min(maxBound, nextTop + targetHeight);
    }
    if (nextBottom > maxBound) {
      nextBottom = maxBound;
      nextTop = Math.max(minBound, nextBottom - targetHeight);
    }

    band.top = nextTop;
    band.bottom = nextBottom;
    band.height = nextBottom - nextTop;
  }
}

function layoutPageTargets(
  pageTargets: PaperTargetBand[],
  minHeightPct: number,
): PaperTargetBand[] {
  const bands: PaperTargetBand[] = [...pageTargets]
    .sort((a, b) => a.top - b.top || a.bottom - b.bottom)
    .map((target) => {
      const top = Math.max(0, Math.min(100, target.top));
      const bottom = Math.max(top, Math.min(100, target.top + target.height));
      return { ...target, top, bottom, height: bottom - top };
    });

  // 1. Expand targets shorter than 24px vertically into adjacent free space.
  expandIntoFreeSpace(bands, minHeightPct);

  // 2. Coalesce stacked same-section targets that still overlap at 24px.
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < bands.length; i++) {
      if (bands[i].bottom - bands[i].top >= minHeightPct - EPSILON) continue;

      const canMergeNext =
        i < bands.length - 1 && bands[i + 1].section === bands[i].section;
      const canMergePrev = i > 0 && bands[i - 1].section === bands[i].section;

      if (!canMergeNext && !canMergePrev) continue;

      const firstIndex = canMergeNext ? i : i - 1;
      const first = bands[firstIndex];
      const second = bands[firstIndex + 1];
      const top = Math.min(first.top, second.top);
      const bottom = Math.max(first.bottom, second.bottom);

      bands.splice(firstIndex, 2, {
        ...first,
        label: sectionLabel(first.label),
        top,
        bottom,
        height: bottom - top,
      });

      expandIntoFreeSpace(bands, minHeightPct);
      merged = true;
      break;
    }
  }

  // 3. Fallback for isolated undersized targets with no same-section neighbors:
  // borrow only the deficit from adjacent taller bands with slack above 24px.
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    const deficit = minHeightPct - (band.bottom - band.top);
    if (deficit <= EPSILON) continue;

    let remaining = deficit;
    const prev = i > 0 ? bands[i - 1] : null;
    const next = i < bands.length - 1 ? bands[i + 1] : null;
    const prevSlack = prev
      ? Math.max(0, prev.bottom - prev.top - minHeightPct)
      : 0;
    const nextSlack = next
      ? Math.max(0, next.bottom - next.top - minHeightPct)
      : 0;

    if (prev && prevSlack > EPSILON) {
      const take = Math.min(
        prevSlack,
        remaining / (nextSlack > EPSILON ? 2 : 1),
      );
      prev.bottom -= take;
      prev.height = prev.bottom - prev.top;
      band.top -= take;
      remaining -= take;
    }
    if (next && nextSlack > EPSILON && remaining > EPSILON) {
      const take = Math.min(nextSlack, remaining);
      next.top += take;
      next.height = next.bottom - next.top;
      band.bottom += take;
      remaining -= take;
    }
    if (prev && remaining > EPSILON) {
      const extraPrevSlack = Math.max(
        0,
        prev.bottom - prev.top - minHeightPct,
      );
      const take = Math.min(extraPrevSlack, remaining);
      if (take > EPSILON) {
        prev.bottom -= take;
        prev.height = prev.bottom - prev.top;
        band.top -= take;
      }
    }

    band.top = Math.max(0, band.top);
    band.bottom = Math.min(100, band.bottom);
    band.height = band.bottom - band.top;
  }

  return bands;
}

export function layoutPaperTargets(
  targets: PaperTargetBand[],
  pageHeightPx: number,
  minTargetPx = MIN_PAPER_TARGET_PX,
): PaperTargetBand[] {
  if (!targets.length) return [];
  const resolvedPageHeight =
    Number.isFinite(pageHeightPx) && pageHeightPx > 0
      ? pageHeightPx
      : DEFAULT_FIT_PAGE_HEIGHT_PX;
  const minHeightPct = Math.min(100, (minTargetPx / resolvedPageHeight) * 100);

  const byPage = new Map<number, PaperTargetBand[]>();
  for (const target of targets) {
    const list = byPage.get(target.page);
    if (list) list.push(target);
    else byPage.set(target.page, [target]);
  }

  const laidOut: PaperTargetBand[] = [];
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    laidOut.push(...layoutPageTargets(byPage.get(page)!, minHeightPct));
  }
  return laidOut;
}


export function paperEditControls(targets: PaperTargetBand[], pageHeightPx: number) {
  const resolvedHeight =
    Number.isFinite(pageHeightPx) && pageHeightPx > 0
      ? pageHeightPx
      : DEFAULT_FIT_PAGE_HEIGHT_PX;
  // Leave a one-pixel margin for subpixel rounding and paper borders.
  const minTargetPx = MIN_PAPER_TARGET_PX + 1;
  const laidOut = layoutPaperTargets(targets, resolvedHeight, minTargetPx);
  const fits = laidOut.every((band, index) => {
    const prev = laidOut[index - 1];
    return (
      band.height * resolvedHeight / 100 >= minTargetPx - EPSILON &&
      band.top >= 0 && band.bottom <= 100 &&
      (!prev || prev.page !== band.page || prev.bottom <= band.top + EPSILON)
    );
  });
  // Don't place minimum-size absolute buttons on top of one another. Preserve
  // the original field-level actions as normal-flow buttons outside the paper.
  return fits
    ? { overlays: laidOut, fallback: [] }
    : { overlays: [], fallback: targets };
}
