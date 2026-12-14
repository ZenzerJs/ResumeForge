import { parseManagedResume, renderResumeDocument, updateResumeBlock } from "@/lib/typst/resume-document";

const address = /(?<![\w.%+-])[\w.+%-]+\\?@[\w-]+(?:\.[\w-]+)+/g;
const normalize = (value: string) => value.replace("\\@", "@").toLowerCase();

function contact(source: string) {
  const managed = parseManagedResume(source);
  if (!managed && source.includes("// ResumeForge layout v2")) return null;
  const text = managed?.document.source ?? source;
  const header = managed ? text : text.split(/^\s*(?:==+\s|#(?:resume-)?section\()/m, 1)[0];
  const hits = Array.from(header.matchAll(address)).filter(match => {
    const start = match.index!;
    if (managed) return managed.document.header.some(block => block.kind === "contact" &&
      block.span.start <= start && block.span.end >= start + match[0].length);
    return !text.slice(text.lastIndexOf("\n", start) + 1, start).trimStart().startsWith("//");
  });
  if (!hits.length || new Set(hits.map(hit => normalize(hit[0]))).size !== 1) return null;
  return {
    value: hits[0][0].replace("\\@", "@"),
    line: text.slice(0, hits[0].index).split("\n").length,
    hits, managed,
  };
}

export function contactDifference(master: string, draft: string) {
  const original = contact(master);
  const current = contact(draft);
  if (!original || !current || normalize(original.value) === normalize(current.value)) return null;
  return {
    master: { value: original.value, line: original.line },
    draft: { value: current.value, line: current.line },
  };
}

// Only copy the unambiguous contact from a freshly confirmed master. Never
// replace arbitrary occurrences in employment history, annotations or links.
export function correctDraftEmail(master: string, draft: string): string | null {
  const change = contactDifference(master, draft);
  const current = contact(draft);
  if (!change || !current) return null;
  const replacement = change.master.value;
  const { hits, managed } = current;
  let next = draft;
  if (managed) {
    const start = hits[0].index!;
    const block = managed.document.header.find(b => b.span.start <= start && b.span.end > start);
    if (!block || hits.length !== 1) return null;
    const end = start + hits[0][0].length;
    const delta = replacement.length - (end - start);
    const links = managed.links.map(link => {
      if (link.span && link.span.start < end && link.span.end > start &&
        (link.span.start !== start || link.span.end !== end)) return null;
      const mail = link.url.toLowerCase() === "mailto:" + normalize(current.value);
      if (!mail && (link.label === current.value || link.span?.start === start)) return null;
      return {
        ...link,
        ...(mail ? { url: "mailto:" + replacement } : {}),
        ...(link.label === current.value ? { label: replacement } : {}),
        ...(link.span && link.span.end >= end ? { span: {
          start: link.span.start >= end ? link.span.start + delta : link.span.start,
          end: link.span.end + delta,
        } } : {}),
      };
    });
    if (links.some(link => !link)) return null;
    const offset = start - block.span.start;
    const text = block.text.slice(0, offset) + replacement + block.text.slice(offset + end - start);
    const doc = updateResumeBlock(managed.document, block.span, text);
    next = managed.prefix + renderResumeDocument(doc, managed.profile, links.filter(link => link !== null));
  } else {
    for (const hit of hits.reverse()) {
      const start = hit.index!;
      const escaped = hit[0].includes("\\@");
      const line = draft.slice(draft.lastIndexOf("\n", start) + 1, start);
      if (line.includes("//") || /#(?:let|import|include|read)\b/.test(line)) return null;
      if (!escaped && !line.endsWith("mailto:") && !line.endsWith('"') && line.includes("#")) return null;
      const value = escaped ? replacement.replace("@", "\\@") : replacement;
      next = next.slice(0, start) + value + next.slice(start + hit[0].length);
    }
  }
  return contact(next)?.value === replacement ? next : null;
}

export function letterEmailMismatch(source: string, letter: string) {
  const header = contact(source);
  if (!header) return null;
  const lines = letter.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const signature = lines[i].trim().replace(/^e-?mail:\s*/i, "");
    const match = signature.match(address);
    if (match?.length === 1 && match[0] === signature && normalize(signature) !== normalize(header.value)) {
      return { line: i + 1, resumeLine: header.line, email: header.value };
    }
  }
  return null;
}
