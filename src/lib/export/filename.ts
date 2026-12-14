// Bound UTF-8 bytes without splitting multi-byte characters. Leave room for the ZIP suffix.
const encoder = new TextEncoder();
function clean(value: string, limit: number): string {
  const safe = value.normalize("NFC").trim()
    .replace(/(?:\.(?:pdf|docx|txt|typ|json|zip))+$/i, "")
    .replace(/[^\p{L}\p{M}\p{N}-]+/gu, "_")
    .replace(/^[_-]+/, "");
  let result = "";
  for (const char of safe) {
    limit -= encoder.encode(char).length;
    if (limit < 0) break;
    result += char;
  }
  return result.replace(/[_-]+$/, "");
}

export function exportStem(name: string, version = "", limit = 176): string {
  const suffix = clean(version, 40);
  const base = clean(name, limit - (suffix ? encoder.encode(suffix).length + 1 : 0)) || "resume";
  const stem = suffix ? base + "_" + suffix : base;
  return /^(?:application_summary|cover_letter)$/i.test(stem) || /^(?:con|prn|aux|nul|(?:com|lpt)[0-9¹²³])(?:_|$)/i.test(stem)
    ? "App_" + stem
    : stem;
}

export function suggestedExportName(candidate?: string | null, company?: string, role?: string) {
  const parts = [candidate, company, role].map((part) => clean(part || "", 44)).filter(Boolean);
  return parts.join("_") || "resume";
}

export function exportFilenames(name: string, version = "") {
  const stem = exportStem(name, version);
  return {
    pdf: stem + ".pdf",
    docx: stem + ".docx",
    txt: stem + ".txt",
    typst: stem + ".typ",
    json: stem + ".json",
    zip: stem + "_Application_Package.zip",
  };
}
