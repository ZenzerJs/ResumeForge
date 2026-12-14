import { exportFilenames, exportStem } from "@/lib/export/filename";
import { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import { resolveValidationFacts } from "@/lib/facts/extract";
import { AtsEvaluationResult } from "@/lib/ats-evaluator/types";
import { assertCanExport } from "@/lib/guardrail/policy";
import { assertLayoutExportReady, type LayoutMeasurement } from "@/lib/typst/resume-document";
import { formatPlaintextLink, managedResumeExport } from "@/lib/export/resume-text";

export const ZIP_MANIFEST_SCHEMA_VERSION = 1;

export interface ApplicationPackageZipOptions {
  exportName?: string;
  versionLabel?: string;
  typstSource: string;
  compiledPdf?: Uint8Array;
  layoutMeasurement?: LayoutMeasurement | null;
  twoPageApproval?: string | null;
  reviewApproval?: string | null;
  masterFacts?: ResumeFacts | TailoringValidationContext | null;
  allowUnfrozenMasterSelfExport?: boolean;
  coverLetter?: string | null;
  postingText?: string | null;
  /** Only references explicitly selected for this revision, never the full evidence registry. */
  citationReferences?: readonly string[];
  job?: {
    company?: string | null;
    roleTitle?: string | null;
    requirements?: {
      requiredSkills?: string[];
      preferredSkills?: string[];
      domainTerms?: string[];
      [key: string]: any;
    } | null;
    location?: string | null;
    salarySnippet?: string | null;
    [key: string]: any;
  } | null;
  atsScore?: AtsEvaluationResult | null;
}

export interface ZipExportSnapshot extends Pick<ApplicationPackageZipOptions,
  "exportName" | "versionLabel" | "typstSource" | "coverLetter" | "postingText" | "citationReferences" | "job" | "atsScore"
> {
  masterFacts?: ResumeFacts | null;
  timestamp: string;
}

export interface ManifestArtifact {
  name: string;
  byteLength: number;
  sha256: string;
  mediaType: string;
}

export interface ZipManifest {
  schemaVersion: 1;
  exportedAt: string;
  status: "prepared";
  sourceRevisionSha256: string;
  versionLabel?: string;
  citationReferenceSha256?: string[];
  generator: "ResumeForge Multi-Format Exporter v1.0";
  guardrailStatus: "passed";
  integrityNote: "The manifest provides tamper-evident verification for accidental corruption or independently recorded expected hashes.";
  job: {
    company: string;
    roleTitle: string;
    location: string;
    salarySnippet: string;
  };
  artifacts: ManifestArtifact[];
}

/** Fixed internal bundle entry allowlist */
export const ALLOWED_ZIP_ENTRIES = new Set([
  "resume.pdf",
  "resume.docx",
  "resume.txt",
  "resume.typ",
  "job.posting.txt",
  "cover_letter.md",
  "cover_letter.txt",
  "application_summary.txt",
  "manifest.json",
]);

/** Standard media types for package entries */
export const ENTRY_MEDIA_TYPES: Record<string, string> = {
  "resume.pdf": "application/pdf",
  "resume.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "resume.txt": "text/plain;charset=utf-8",
  "resume.typ": "text/plain;charset=utf-8",
  "job.posting.txt": "text/plain;charset=utf-8",
  "cover_letter.md": "text/markdown;charset=utf-8",
  "cover_letter.txt": "text/plain;charset=utf-8",
  "application_summary.txt": "text/plain;charset=utf-8",
  "manifest.json": "application/json;charset=utf-8",
};

export function sanitizeZipFilename(company?: string | null, roleTitle?: string | null): string {
  const name = [company?.trim(), roleTitle?.trim()].filter(Boolean).join("_") || "ResumeForge";
  return exportFilenames(exportStem(name, "", 50)).zip;
}

function packageNames(options: ApplicationPackageZipOptions) {
  const files = exportFilenames(options.exportName ?? "resume", options.versionLabel);
  return new Map([
    ["resume.pdf", files.pdf],
    ["resume.docx", files.docx],
    ["resume.txt", files.txt],
    ["resume.typ", files.typst],
  ]);
}

/**
 * Computes deterministic SHA-256 checksum hex string for Uint8Array or string data.
 * Require a genuine digest before labelling any artifact as hashed.
 */
export async function computeSha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;

  if (typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest) {
    try {
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const hashBuffer = await crypto.subtle.digest("SHA-256", buffer as ArrayBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      // Try Node crypto when available.
    }
  }

  try {
    const nodeCrypto = await import("crypto");
    return nodeCrypto.createHash("sha256").update(bytes).digest("hex");
  } catch {
    throw new Error("SHA-256 is unavailable. Retry in a secure browser context.");
  }
}

function findMatchingDelimiter(source: string, openIndex: number, openChar: string, closeChar: string): number {
  let depth = 0;
  let inString = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\\" && i + 1 < source.length) {
      i++;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function stripTypstDirectives(source: string): string {
  let result = "";
  let i = 0;
  while (i < source.length) {
    const atLineStart = i === 0 || /\s/.test(source[i - 1]);
    const match = atLineStart ? source.slice(i).match(/^#(let|set|show|import)\b/) : null;
    if (!match) {
      result += source[i];
      i++;
      continue;
    }

    let j = i + match[0].length;
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;
    let inString = false;

    while (j < source.length) {
      const ch = source[j];
      if (ch === "\\" && j + 1 < source.length) {
        j += 2;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        j++;
        continue;
      }
      if (!inString) {
        if (ch === "(") parenDepth++;
        else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
        else if (ch === "[") bracketDepth++;
        else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
        else if (ch === "{") braceDepth++;
        else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === "\n" && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
          const prevNonWs = source.slice(i, j).trimEnd().slice(-1);
          if (prevNonWs !== "=" && prevNonWs !== ":" && prevNonWs !== ",") {
            j++;
            break;
          }
        }
      }
      j++;
    }
    i = j;
  }
  return result;
}

function readTypstArgValue(body: string, startIndex: number): { value: string; nextIndex: number } {
  if (startIndex >= body.length) {
    return { value: "", nextIndex: startIndex };
  }
  if (body[startIndex] === '"') {
    let j = startIndex + 1;
    let raw = "";
    while (j < body.length) {
      if (body[j] === "\\" && j + 1 < body.length) {
        const next = body[j + 1];
        if (next === "n") raw += "\n";
        else if (next === "t") raw += "\t";
        else raw += next;
        j += 2;
        continue;
      }
      if (body[j] === '"') {
        j++;
        break;
      }
      raw += body[j];
      j++;
    }
    return { value: raw.trim(), nextIndex: j };
  }
  if (body[startIndex] === "[") {
    const closeBracket = findMatchingDelimiter(body, startIndex, "[", "]");
    if (closeBracket >= 0) {
      return {
        value: body.slice(startIndex + 1, closeBracket).trim(),
        nextIndex: closeBracket + 1,
      };
    }
    return {
      value: body.slice(startIndex + 1).trim(),
      nextIndex: body.length,
    };
  }

  let j = startIndex;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let inString = false;
  while (j < body.length) {
    const ch = body[j];
    if (ch === "\\" && j + 1 < body.length) { j += 2; continue; }
    if (ch === '"') { inString = !inString; j++; continue; }
    if (!inString) {
      if (ch === "(") parenDepth++;
      else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === "[") bracketDepth++;
      else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
      else if (ch === "{") braceDepth++;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === "," && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) break;
    }
    j++;
  }
  const raw = body.slice(startIndex, j).trim();
  return { value: raw === "none" ? "" : raw, nextIndex: j };
}

function extractTypstCallArgs(body: string): { named: Record<string, string>; positional: string[] } {
  const named: Record<string, string> = {};
  const positional: string[] = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /[\s,]/.test(body[i])) i++;
    if (i >= body.length) break;

    const keyMatch = body.slice(i).match(/^([a-zA-Z_][\w-]*)\s*:/);
    if (!keyMatch) {
      const parsed = readTypstArgValue(body, i);
      if (parsed.value) {
        positional.push(parsed.value);
      }
      i = parsed.nextIndex > i ? parsed.nextIndex : i + 1;
      continue;
    }

    const key = keyMatch[1];
    i += keyMatch[0].length;
    while (i < body.length && /\s/.test(body[i])) i++;

    const parsed = readTypstArgValue(body, i);
    named[key] = parsed.value;
    i = parsed.nextIndex > i ? parsed.nextIndex : i + 1;
  }
  return { named, positional };
}

function formatTypstEntries(source: string): string {
  let current = source;
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    let result = "";
    let i = 0;
    while (i < current.length) {
      if (i > 0 && current[i - 1] === "\\") {
        result += current[i];
        i++;
        continue;
      }
      const callMatch = current
        .slice(i)
        .match(/^#(entry|resume-entry|project-entry|skill-line|skills-line|skill-row|skill-item|skill-entry|resume-skill)\s*\(/);
      if (!callMatch) {
        result += current[i];
        i++;
        continue;
      }

      const fnName = callMatch[1];
      const openParen = i + callMatch[0].length - 1;
      const closeParen = findMatchingDelimiter(current, openParen, "(", ")");
      if (closeParen < 0) {
        result += current[i];
        i++;
        continue;
      }

      const body = current.slice(openParen + 1, closeParen);
      const { named, positional } = extractTypstCallArgs(body);

      let formatted = "";
      let endIndex = closeParen + 1;

      if (fnName === "entry" || fnName === "resume-entry") {
        const title = named.title || "";
        const role = named.role || named.subtitle || "";
        const location = named.location || "";
        const date = named.date || "";
        const details = named.details || "";
        const left = [title, role].filter(Boolean).join(" -- ");
        const right = [location, date].filter(Boolean).join(" | ");
        const header = [left, right].filter(Boolean).join(" | ");
        formatted = [header, details].filter(Boolean).join("\n");
        result += formatted ? `${formatted}\n` : "";
      } else if (fnName === "project-entry") {
        const title = named.title || "";
        const links = named.links || "";
        const stack = named.stack || "";
        const date = named.date || "";
        const details = named.details || "";
        const titlePart = [title, links].filter(Boolean).join(" | ");
        const header = [titlePart, stack, date].filter(Boolean).join(" | ");
        formatted = [header, details].filter(Boolean).join("\n");
        result += formatted ? `${formatted}\n` : "";
      } else {
        let trailingBody = "";
        let cursor = closeParen + 1;
        while (cursor < current.length && (current[cursor] === " " || current[cursor] === "\t")) {
          cursor++;
        }
        if (current[cursor] === "[") {
          const closeBracket = findMatchingDelimiter(current, cursor, "[", "]");
          if (closeBracket >= 0) {
            trailingBody = current.slice(cursor + 1, closeBracket).trim();
            endIndex = closeBracket + 1;
          }
        }
        const hasNamedCategory = Boolean(named.category || named.label || named.title || named.name);
        const category = named.category || named.label || named.title || named.name || positional[0] || "";
        const items =
          named.items ||
          named.skills ||
          named.values ||
          named.content ||
          (hasNamedCategory ? positional[0] : positional[1]) ||
          trailingBody ||
          "";
        formatted = category && items ? `${category}: ${items}` : [category, items].filter(Boolean).join(" ");
        if (formatted) {
          const followedByNewline = /^[ \t]*\r?\n/.test(current.slice(endIndex));
          result += followedByNewline ? formatted : `${formatted}\n`;
        }
      }

      changed = true;
      i = endIndex;
    }
    current = result;
    if (!changed) break;
  }
  return current;
}

function formatTypstLinks(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    if (i > 0 && source[i - 1] === "\\") {
      out += source[i];
      i++;
      continue;
    }
    const match = source.slice(i).match(/^#link\(\s*"((?:\\.|[^"\\])*)"\s*\)/);
    if (!match) {
      out += source[i];
      i++;
      continue;
    }
    const url = match[1].replace(/\\"/g, '"');
    let cursor = i + match[0].length;
    while (cursor < source.length && (source[cursor] === " " || source[cursor] === "\t")) {
      cursor++;
    }
    if (source[cursor] === "[") {
      const closeBracket = findMatchingDelimiter(source, cursor, "[", "]");
      if (closeBracket >= 0) {
        const label = source
          .slice(cursor + 1, closeBracket)
          .replace(/\\(.)/g, "$1")
          .replace(/\*+/g, "")
          .replace(/(?<![a-zA-Z0-9/])_+|_+(?![a-zA-Z0-9])/g, "");
        out += formatPlaintextLink(url, label);
        i = closeBracket + 1;
        continue;
      }
    }
    out += formatPlaintextLink(url);
    i += match[0].length;
  }
  return out;
}

function unwrapTypstCallsWithBody(source: string): string {
  let current = source;
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    let out = "";
    let i = 0;
    while (i < current.length) {
      if (i > 0 && current[i - 1] === "\\") {
        out += current[i];
        i++;
        continue;
      }
      const match = current.slice(i).match(/^#([a-zA-Z_][\w.-]*)/);
      if (!match || match[1] === "link") {
        out += current[i];
        i++;
        continue;
      }
      let cursor = i + match[0].length;
      while (cursor < current.length && (current[cursor] === " " || current[cursor] === "\t")) {
        cursor++;
      }
      if (current[cursor] === "(") {
        const closeParen = findMatchingDelimiter(current, cursor, "(", ")");
        if (closeParen < 0) {
          out += current[i];
          i++;
          continue;
        }
        cursor = closeParen + 1;
        while (cursor < current.length && (current[cursor] === " " || current[cursor] === "\t")) {
          cursor++;
        }
      }
      if (current[cursor] === "[") {
        const closeBracket = findMatchingDelimiter(current, cursor, "[", "]");
        if (closeBracket >= 0) {
          out += current.slice(cursor + 1, closeBracket);
          i = closeBracket + 1;
          changed = true;
          continue;
        }
      }
      out += current[i];
      i++;
    }
    current = out;
    if (!changed) break;
  }
  return current;
}

function extractContentFromUnknownCallArgs(argBody: string): string {
  const blocks: string[] = [];
  let j = 0;
  while (j < argBody.length) {
    if (argBody[j] === '"') {
      const prefix = argBody.slice(0, j);
      const isDetailsString = /\bdetails\s*:\s*$/.test(prefix);
      let k = j + 1;
      let strVal = "";
      while (k < argBody.length) {
        if (argBody[k] === "\\" && k + 1 < argBody.length) {
          strVal += argBody[k + 1] === "n" ? "\n" : argBody[k + 1];
          k += 2;
          continue;
        }
        if (argBody[k] === '"') {
          k++;
          break;
        }
        strVal += argBody[k];
        k++;
      }
      if (isDetailsString && strVal.trim()) {
        blocks.push(strVal.trim());
      }
      j = k;
      continue;
    }
    if (argBody[j] === "[") {
      const closeBracket = findMatchingDelimiter(argBody, j, "[", "]");
      if (closeBracket >= 0) {
        const inner = argBody.slice(j + 1, closeBracket).trim();
        if (inner) blocks.push(inner);
        j = closeBracket + 1;
        continue;
      }
    }
    j++;
  }
  if (blocks.length === 0) return "";
  const joined = blocks.join(blocks.some((b) => b.includes("\n")) || blocks.length > 1 ? "\n" : " ");
  return stripRemainingTypstCalls(formatTypstLinks(unwrapTypstCallsWithBody(formatTypstEntries(joined))));
}

function stripRemainingTypstCalls(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    if (i > 0 && source[i - 1] === "\\") {
      out += source[i];
      i++;
      continue;
    }
    const match = source.slice(i).match(/^#([a-zA-Z_][\w.-]*)/);
    if (!match) {
      out += source[i];
      i++;
      continue;
    }
    let cursor = i + match[0].length;
    if (currentCharIsOpenParen(source, cursor)) {
      while (cursor < source.length && (source[cursor] === " " || source[cursor] === "\t")) {
        cursor++;
      }
      const closeParen = findMatchingDelimiter(source, cursor, "(", ")");
      if (closeParen >= 0) {
        const preserved = extractContentFromUnknownCallArgs(source.slice(cursor + 1, closeParen));
        if (preserved) {
          out += `${preserved}\n`;
        }
        i = closeParen + 1;
        continue;
      }
    }
    i += match[0].length;
  }
  return out;
}

function currentCharIsOpenParen(source: string, idx: number): boolean {
  let cursor = idx;
  while (cursor < source.length && (source[cursor] === " " || source[cursor] === "\t")) {
    cursor++;
  }
  return source[cursor] === "(";
}

/**
 * Converts Typst markup source to clean human-readable plain text.
 */
export function cleanTypstToText(source: string): string {
  const managed = managedResumeExport(source);
  if (managed) return managed.text;

  let text = source
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/(?<!:)\s+\/\/.*$/gm, "");

  text = stripTypstDirectives(text);
  text = formatTypstEntries(text);

  text = text
    .replace(/#(?:resume-)?section\(\s*"([^"]*)"\s*\)/g, "\n--- $1 ---\n")
    .replace(/#(?:resume-)?section\s*\[([^\]]*)\]/g, "\n--- $1 ---\n")
    .replace(/^==+\s*(.+?)$/gm, "\n--- $1 ---\n")
    .replace(/^=+\s*(.+?)$/gm, "\n=== $1 ===\n")
    .replace(/#sym\.dot\b/g, "·")
    .replace(/#sym\.bullet\b/g, "•")
    .replace(/#sym\.dash\.en\b/g, "–")
    .replace(/#sym\.dash\.em\b/g, "—")
    .replace(/#sym\.arrow\.r\b/g, "->");

  text = unwrapTypstCallsWithBody(text);
  text = formatTypstLinks(text);
  text = stripRemainingTypstCalls(text);

  return text
    .replace(/\[|\]/g, "")
    .replace(/\*+/g, "")
    .replace(/(?<![a-zA-Z0-9/])_+|_+(?![a-zA-Z0-9])/g, "")
    .replace(/\\/g, "")
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Generates an application summary document auditing the package, job metadata, and ATS score.
 */
export function generateApplicationSummary(options: ApplicationPackageZipOptions, timestamp = new Date().toISOString()): string {
  const { job, atsScore, coverLetter } = options;
  const lines: string[] = [
    "================================================================================",
    "APPLICATION PACKAGE SUMMARY",
    "================================================================================",
    `Generated: ${timestamp}`,
    "",
    "TARGET ROLE & COMPANY:",
    `Company: ${job?.company || "N/A"}`,
    `Role: ${job?.roleTitle || "N/A"}`,
    `Location: ${job?.location || "N/A"}`,
    `Salary / Compensation: ${job?.salarySnippet || "N/A"}`,
    "",
    "ATS MATCH EVALUATION:",
  ];

  if (atsScore) {
    lines.push(`Overall Match Score: ${atsScore.overallScore} / 100`);
    if (atsScore.requiredMatch) {
      lines.push(
        `Required Skills Match: ${atsScore.requiredMatch.score}/${atsScore.requiredMatch.maxScore} (${atsScore.requiredMatch.percentage ?? Math.round((atsScore.requiredMatch.score / (atsScore.requiredMatch.maxScore || 1)) * 100)}%)`
      );
    }
    if (atsScore.preferredMatch) {
      lines.push(
        `Preferred Skills Match: ${atsScore.preferredMatch.score}/${atsScore.preferredMatch.maxScore} (${atsScore.preferredMatch.percentage ?? Math.round((atsScore.preferredMatch.score / (atsScore.preferredMatch.maxScore || 1)) * 100)}%)`
      );
    }
    if (atsScore.gaps && atsScore.gaps.length > 0) {
      lines.push("");
      lines.push("Identified Skill Gaps / Recommendations:");
      atsScore.gaps.forEach((gap) => lines.push(`- ${gap}`));
    }
  } else {
    lines.push("Overall Match Score: Not evaluated");
  }

  if (job?.requirements) {
    lines.push("");
    lines.push("TARGET REQUIREMENTS AUDIT:");
    if (job.requirements.requiredSkills && job.requirements.requiredSkills.length > 0) {
      lines.push(`Required Skills: ${job.requirements.requiredSkills.join(", ")}`);
    }
    if (job.requirements.preferredSkills && job.requirements.preferredSkills.length > 0) {
      lines.push(`Preferred Skills: ${job.requirements.preferredSkills.join(", ")}`);
    }
    if (job.requirements.domainTerms && job.requirements.domainTerms.length > 0) {
      lines.push(`Domain Keywords: ${job.requirements.domainTerms.join(", ")}`);
    }
  }

  lines.push("");
  lines.push("INCLUDED ASSETS:");
  const names = packageNames(options);
  lines.push(`- ${names.get("resume.pdf")} (Compiled PDF document)`);
  lines.push(`- ${names.get("resume.docx")} (ATS single-column Word document)`);
  lines.push(`- ${names.get("resume.txt")} (Clean plain text resume)`);
  lines.push(`- ${names.get("resume.typ")} (Typst markup source)`);
  if (options.postingText?.trim()) {
    lines.push("- job.posting.txt (Selected job posting)");
  }
  if (coverLetter && coverLetter.trim()) {
    lines.push("- cover_letter.md (Tailored markdown cover letter)");
    lines.push("- cover_letter.txt (Plain text cover letter)");
  }
  lines.push("- application_summary.txt (This summary document)");
  lines.push("- manifest.json (Package cryptographic manifest and metadata)");
  lines.push("================================================================================");

  return lines.join("\n");
}

/**
 * Packages resume PDF, DOCX, TXT, TYP, cover letter, manifest, and application summary into a ZIP bundle.
 * Enforces mechanical guardrail checks, manifest metadata, and cryptographic checksum verification.
 */
export async function generateApplicationPackageZip(
  options: ApplicationPackageZipOptions
): Promise<Uint8Array> {
  // 1. Freeze Snapshot
  const resolvedFacts = options.masterFacts
    ? resolveValidationFacts(options.masterFacts)
    : undefined;
  const names = packageNames(options);
  const snapshot: ZipExportSnapshot = Object.freeze({
    exportName: options.exportName,
    versionLabel: options.versionLabel?.trim() || undefined,
    typstSource: options.typstSource,
    masterFacts: resolvedFacts ? structuredClone(resolvedFacts) : undefined,
    coverLetter: options.coverLetter,
    postingText: options.postingText,
    citationReferences: [...new Set(options.citationReferences?.map(ref => ref.trim()).filter(Boolean))],
    job: options.job ? structuredClone(options.job) : null,
    atsScore: options.atsScore ? structuredClone(options.atsScore) : null,
    timestamp: new Date().toISOString(),
  });

  assertLayoutExportReady(snapshot.typstSource, options.layoutMeasurement, options.twoPageApproval, options.reviewApproval);
  if (snapshot.typstSource.includes("// ResumeForge layout v2") && !options.compiledPdf) throw new Error("Layout v2 requires the measured browser-compiled PDF.");

  // 2. Mechanical Guardrail Gate
  assertCanExport(snapshot.typstSource, options.masterFacts, {
    allowUnfrozenMasterSelfExport: options.allowUnfrozenMasterSelfExport,
  });

  // 3. Generate PDF and DOCX concurrently
  const getPdfBytes = async (): Promise<Uint8Array> => {
    if (options.compiledPdf) return new Uint8Array(options.compiledPdf);
    const { compileTypstToPdf } = await import("@/lib/typst/compiler");
    return compileTypstToPdf(snapshot.typstSource);
  };

  const getDocxBytes = async (): Promise<Uint8Array> => {
    const { generateAtsDocx } = await import("@/lib/export/docx");
    return await generateAtsDocx(snapshot.typstSource, {
      facts: snapshot.masterFacts || undefined,
    });
  };

  const [pdfBytes, docxBytes] = await Promise.all([getPdfBytes(), getDocxBytes()]);

  // 4. Generate Plain Text Resume & Summary
  const textResume = cleanTypstToText(snapshot.typstSource);
  const summaryText = generateApplicationSummary(snapshot, snapshot.timestamp);

  // 5. Prepare file entry records
  const entries: Array<{ name: string; content: Uint8Array | string }> = [
    { name: "resume.pdf", content: pdfBytes },
    { name: "resume.docx", content: docxBytes },
    { name: "resume.txt", content: textResume },
    { name: "resume.typ", content: snapshot.typstSource },
  ];

  // Sanitized resume stems never contain dots, so this cannot overwrite the resume TXT.
  if (snapshot.postingText?.trim()) {
    entries.push({ name: "job.posting.txt", content: snapshot.postingText });
  }

  if (snapshot.coverLetter && snapshot.coverLetter.trim()) {
    entries.push({ name: "cover_letter.md", content: snapshot.coverLetter });
    const cleanCoverLetter = snapshot.coverLetter
      .replace(/#+\s+/g, "")
      .replace(/\*+/g, "")
      .replace(/_+/g, "")
      .trim();
    entries.push({ name: "cover_letter.txt", content: cleanCoverLetter });
  }

  entries.push({ name: "application_summary.txt", content: summaryText });

  // 6. Compute Cryptographic SHA-256 Checksums for Manifest
  const artifacts: ManifestArtifact[] = [];
  for (const entry of entries) {
    if (!ALLOWED_ZIP_ENTRIES.has(entry.name)) {
      throw new Error(`Forbidden zip entry name: ${entry.name}`);
    }
    const bytes = typeof entry.content === "string" ? new TextEncoder().encode(entry.content) : entry.content;
    const sha256 = await computeSha256(bytes);
    artifacts.push({
      name: names.get(entry.name) ?? entry.name,
      byteLength: bytes.length,
      sha256,
      mediaType: ENTRY_MEDIA_TYPES[entry.name] || "application/octet-stream",
    });
  }

  const manifest: ZipManifest = {
    schemaVersion: ZIP_MANIFEST_SCHEMA_VERSION,
    status: "prepared",
    sourceRevisionSha256: artifacts.find(entry => entry.name === names.get("resume.typ"))!.sha256,
    versionLabel: snapshot.versionLabel,
    citationReferenceSha256: snapshot.citationReferences?.length
      ? await Promise.all(snapshot.citationReferences.map(computeSha256))
      : undefined,
    exportedAt: snapshot.timestamp,
    generator: "ResumeForge Multi-Format Exporter v1.0",
    guardrailStatus: "passed",
    integrityNote: "The manifest provides tamper-evident verification for accidental corruption or independently recorded expected hashes.",
    job: {
      company: snapshot.job?.company || "N/A",
      roleTitle: snapshot.job?.roleTitle || "N/A",
      location: snapshot.job?.location || "N/A",
      salarySnippet: snapshot.job?.salarySnippet || "N/A",
    },
    artifacts,
  };

  const manifestContent = JSON.stringify(manifest, null, 2);

  // 7. Bundle ZIP with JSZip
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(names.get(entry.name) ?? entry.name, entry.content);
  }
  zip.file("manifest.json", manifestContent);

  const zipBytes = await zip.generateAsync({ type: "uint8array" });
  return zipBytes;
}
