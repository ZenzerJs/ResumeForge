/** Old form drafts escaped both ends of emphasis as literal stars. Remove
 * only paired word markers in generated prose, leaving code and lone stars intact. */
export function prepareResumeForDisplay(source: string) {
  if (!source.includes("// ResumeForge Canonical Resume Template (Typst)")) return source;
  const header = source.indexOf("// HEADER");
  if (header < 0) return source;
  return source.slice(0, header) + source.slice(header).replace(/^(?:[ \t]*- |#section\("Summary"\)\r?\n)[^\r\n]*/gm, line =>
    line.replace(/(?<![\w\\])\\\*(?=\S)([^*\r\n]+?)(?<!\s)\\\*(?!\w)/g, "$1")
  );
}
