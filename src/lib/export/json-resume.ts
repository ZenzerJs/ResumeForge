import { parseTypstToStructuredModel } from "@/lib/editor/mode-utils";
import { extractMetricsFromText, parseDateRange } from "@/lib/facts/normalize";
import { prepareResumeForDisplay } from "@/lib/typst/resume-emphasis";
import { parseManagedResume } from "@/lib/typst/resume-document";
import { exportResumeSections } from "./resume-text";

interface Entry {
  title: string;
  role: string;
  location: string;
  date: string;
  bullets: string[];
}

function entryDetails(entry: Entry) {
  const { startIso, endIso } = parseDateRange(entry.date);
  return {
    location: entry.location,
    date: entry.date,
    startDate: startIso,
    endDate: endIso,
    highlights: entry.bullets.filter(Boolean),
  };
}

/** Use the visible draft, even for guests or a variant with different content from the master. */
export function exportJsonResume(source: string) {
  const visible = prepareResumeForDisplay(source);
  const { candidateName, contactLine, sections } = exportResumeSections(visible);
  const canonical = visible.includes("// ResumeForge Canonical Resume Template (Typst)");
  const form = canonical ? parseTypstToStructuredModel(visible) : null;
  const managed = form ? null : parseManagedResume(visible)?.document;
  const contacts = contactLine.split(/\s*[|·•]\s*/);
  const linesFor = (heading: RegExp) => sections.filter(s => heading.test(s.title)).flatMap(s => s.lines);

  function entries(heading: RegExp) {
    const result: Entry[] = [];
    for (const section of managed?.sections ?? []) {
      if (!heading.test(section.heading.text)) continue;
      let current: Entry | undefined;
      for (const block of section.blocks) {
        if (block.kind === "entry-title" || !current) {
          current = { title: "", role: "", location: "", date: "", bullets: [] };
          result.push(current);
        }
        switch (block.kind) {
          case "entry-title": current.title = block.text; break;
          case "entry-role": current.role = block.text; break;
          case "entry-location": current.location = block.text; break;
          case "entry-date": current.date = block.text; break;
          default: current.bullets.push(block.text);
        }
      }
    }
    // Free-form sources have no reliable field boundaries. Keep their text together.
    if (!managed) {
      const lines = linesFor(heading);
      if (lines.length) result.push({ title: lines[0], role: "", location: "", date: "", bullets: lines.slice(1) });
    }
    return result;
  }

  const skills = form?.skills ?? linesFor(/skill/i).map(line => {
    const [category, ...items] = line.replace(/^[-•]\s*/, "").split(":");
    return items.length ? { category, items: items.join(":") } : { category: "", items: category };
  });
  const work = form?.experience ?? entries(/experience|work/i);
  const education = form?.education ?? entries(/education/i);
  const projects = form?.projects ?? entries(/project/i);
  return {
    basics: {
      name: form?.fullName || candidateName,
      label: form?.headline,
      email: form?.email || contactLine.match(/[^\s|]+@[^\s|]+/)?.[0],
      phone: form?.phone || contacts.find(value => /^\+?[\d(][\d\s().-]{6,}$/.test(value)),
      location: form?.location ? { address: form.location } : undefined,
      summary: form?.summary || linesFor(/summary|profile/i).join("\n"),
      profiles: contacts.filter(value => /^https?:\/\//.test(value)).map(url => ({ url })),
    },
    work: work.map(entry => ({ name: entry.title, position: entry.role, ...entryDetails(entry) })),
    education: education.map(entry => ({ institution: entry.title, area: entry.role, ...entryDetails(entry) })),
    projects: projects.map(entry => ({ name: entry.title, description: entry.role, ...entryDetails(entry) })),
    skills: skills.map(skill => ({
      name: skill.category || skill.items,
      keywords: skill.items.split(",").map(item => item.trim()).filter(Boolean),
    })),
    metrics: work.concat(projects).flatMap(entry => entry.bullets.flatMap(line => extractMetricsFromText(line))),
    // Retain custom headings and contact fields that have no standard mapping.
    contactLine,
    sections,
  };
}
