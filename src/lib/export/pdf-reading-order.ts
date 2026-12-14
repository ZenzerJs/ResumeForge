import { extractCandidateNameFromTypst, managedResumeExport } from "./resume-text";

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function missingPdfText(source: string, pages: string[][]) {
  const expected = new Set<string>();
  const name = extractCandidateNameFromTypst(source);
  if (name) expected.add(name);
  let managed;
  try { managed = managedResumeExport(source); } catch { /* Fall back to literal source. */ }
  const lines = managed
    ? managed.sections.sections.flatMap(section => {
        expected.add(section.title);
        return section.lines;
      })
    : source.split(/\r?\n/).filter(line => !line.trimStart().startsWith("//"));
  for (const raw of lines) {
    const line = raw.trim();
    const heading = line.match(/^={2,}\s+([^#*[\]]+)$/)?.[1]
      ?? line.match(/^#(?:resume-)?section\(\s*"([^"]+)"/)?.[1];
    if (heading) expected.add(heading);
    const bullet = line.match(/^[-+]\s+([^#*[\]]+)$/)?.[1];
    if (bullet) expected.add(bullet);
    for (const year of line.matchAll(/\b(?:19|20)\d{2}\b/g)) expected.add(year[0]);
  }
  const extracted = normalize(pages.flat().join(" "));
  return [...expected].filter(value => !extracted.includes(normalize(value)));
}

export async function readPdfOrder(pdf: Uint8Array, signal: AbortSignal) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  signal.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  try {
    const file = await task.promise;
    const pages: string[][] = [];
    for (let index = 1; index <= file.numPages; index++) {
      signal.throwIfAborted();
      const page = await file.getPage(index);
      const { items } = await page.getTextContent();
      const lines: string[] = [];
      let line = "";
      for (const item of items) {
        if (!("str" in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          if (line.trim()) lines.push(line.trim());
          line = "";
        }
      }
      if (line.trim()) lines.push(line.trim());
      pages.push(lines);
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
