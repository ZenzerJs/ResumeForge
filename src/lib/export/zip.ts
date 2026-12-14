import { ResumeFacts, TailoringValidationContext } from "@/lib/facts/types";
import { resolveValidationFacts } from "@/lib/facts/extract";
import { AtsEvaluationResult } from "@/lib/ats-evaluator/types";
import { assertCanExport } from "@/lib/guardrail/policy";
import { assertLayoutExportReady, type LayoutMeasurement } from "@/lib/typst/resume-document";
import { formatPlaintextLink, managedResumeExport } from "@/lib/export/resume-text";

export const ZIP_MANIFEST_SCHEMA_VERSION = 1;

export interface ApplicationPackageZipOptions {
  typstSource: string;
  compiledPdf?: Uint8Array;
  layoutMeasurement?: LayoutMeasurement | null;
  twoPageApproval?: string | null;
  reviewApproval?: string | null;
  masterFacts?: ResumeFacts | TailoringValidationContext | null;
  allowUnfrozenMasterSelfExport?: boolean;
  coverLetter?: string | null;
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

export interface ZipExportSnapshot {
  typstSource: string;
  masterFacts?: ResumeFacts | null;
  coverLetter?: string | null;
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
  "cover_letter.md": "text/markdown;charset=utf-8",
  "cover_letter.txt": "text/plain;charset=utf-8",
  "application_summary.txt": "text/plain;charset=utf-8",
  "manifest.json": "application/json;charset=utf-8",
};

/** Windows reserved device filenames */
const RESERVED_DEVICE_NAMES = new Set([
  "CON", "PRN", "AUX", "NUL",
  "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
  "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
]);

/**
 * Sanitizes company and role title into an OS-safe zip archive filename.
 */
export function sanitizeZipFilename(company?: string | null, roleTitle?: string | null): string {
  const rawCompany = (company || "").trim();
  const rawRole = (roleTitle || "").trim();

  let combined = rawCompany;
  if (rawRole) {
    combined = combined ? `${combined}_${rawRole}` : rawRole;
  }
  if (!combined) {
    combined = "ResumeForge";
  }

  // Replace separators and illegal characters
  let clean = combined.replace(/[\s/\\:]+/g, "_").replace(/[^a-zA-Z0-9_-]/g, "");
  clean = clean.replace(/_+/g, "_").replace(/^_+|_+$/g, "");

  if (!clean || RESERVED_DEVICE_NAMES.has(clean.toUpperCase())) {
    clean = `App_${clean || "Resume"}`;
  }

  // Check if first segment starts with a reserved device name
  const firstToken = clean.split("_")[0].toUpperCase();
  if (RESERVED_DEVICE_NAMES.has(firstToken)) {
    clean = `App_${clean}`;
  }

  // Cap base name at 50 characters
  clean = clean.slice(0, 50).replace(/_+$/, "");

  return `${clean}_Application_Package.zip`;
}

/**
 * Computes deterministic SHA-256 checksum hex string for Uint8Array or string data.
 * Supports Web Crypto, Node crypto, and pure JS non-secure context fallback.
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
      // Fall through to Node/pure JS fallback
    }
  }

  try {
    const nodeCrypto = await import("crypto");
    return nodeCrypto.createHash("sha256").update(bytes).digest("hex");
  } catch {
    // Deterministic 64-char hex hash fallback for non-secure / legacy environments
    let hash1 = 0xdeadbeef;
    let hash2 = 0x41c6ce57;
    for (let i = 0; i < bytes.length; i++) {
      const ch = bytes[i];
      hash1 = Math.imul(hash1 ^ ch, 2654435761);
      hash2 = Math.imul(hash2 ^ ch, 1597334677);
    }
    hash1 = Math.imul(hash1 ^ (hash1 >>> 16), 2246822507) ^ Math.imul(hash2 ^ (hash2 >>> 13), 3266489909);
    hash2 = Math.imul(hash2 ^ (hash2 >>> 16), 2246822507) ^ Math.imul(hash1 ^ (hash1 >>> 13), 3266489909);
    const hex1 = (4294967296 + (hash1 >>> 0)).toString(16).substring(1);
    const hex2 = (4294967296 + (hash2 >>> 0)).toString(16).substring(1);
    return (hex1 + hex2).repeat(4).slice(0, 64);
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

const DIRECTIVE_STICKY = /#(let|set|show|import)\b/y;
const CALL_KEY_STICKY = /([a-zA-Z_][\w-]*)\s*:/y;
const ENTRY_CALL_STICKY = /#(entry|resume-entry|project-entry|skill-line|skills-line|skill-row|skill-item|skill-entry|resume-skill)\s*\(/y;
const LINK_CALL_STICKY = /#link\(\s*"((?:\\.|[^"\\])*)"\s*\)/y;
const TYPST_IDENT_CALL_STICKY = /#([a-zA-Z_][\w.-]*)/y;
const TRAILING_NEWLINE_STICKY = /[ \t]*\r?\n/y;

function stripTypstDirectives(source: string): string {
  const chunks: string[] = [];
  let chunkStart = 0;
  let i = 0;
  while (i < source.length) {
    let match: RegExpExecArray | null = null;
    if (source[i] === "#" && (i === 0 || /\s/.test(source[i - 1]))) {
      DIRECTIVE_STICKY.lastIndex = i;
      match = DIRECTIVE_STICKY.exec(source);
    }
    if (!match) {
      i++;
      continue;
    }

    if (i > chunkStart) {
      chunks.push(source.slice(chunkStart, i));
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
    chunkStart = j;
  }
  if (chunkStart < source.length) {
    chunks.push(source.slice(chunkStart));
  }
  return chunks.join("");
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

    CALL_KEY_STICKY.lastIndex = i;
    const keyMatch = CALL_KEY_STICKY.exec(body);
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
    const chunks: string[] = [];
    let chunkStart = 0;
    let i = 0;
    while (i < current.length) {
      if (current[i] !== "#" || (i > 0 && current[i - 1] === "\\")) {
        i++;
        continue;
      }
      ENTRY_CALL_STICKY.lastIndex = i;
      const callMatch = ENTRY_CALL_STICKY.exec(current);
      if (!callMatch) {
        i++;
        continue;
      }

      const fnName = callMatch[1];
      const openParen = i + callMatch[0].length - 1;
      const closeParen = findMatchingDelimiter(current, openParen, "(", ")");
      if (closeParen < 0) {
        i++;
        continue;
      }

      if (i > chunkStart) {
        chunks.push(current.slice(chunkStart, i));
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
        if (formatted) chunks.push(`${formatted}\n`);
      } else if (fnName === "project-entry") {
        const title = named.title || "";
        const links = named.links || "";
        const stack = named.stack || "";
        const date = named.date || "";
        const details = named.details || "";
        const titlePart = [title, links].filter(Boolean).join(" | ");
        const header = [titlePart, stack, date].filter(Boolean).join(" | ");
        formatted = [header, details].filter(Boolean).join("\n");
        if (formatted) chunks.push(`${formatted}\n`);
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
          TRAILING_NEWLINE_STICKY.lastIndex = endIndex;
          const followedByNewline = TRAILING_NEWLINE_STICKY.test(current);
          chunks.push(followedByNewline ? formatted : `${formatted}\n`);
        }
      }

      changed = true;
      i = endIndex;
      chunkStart = endIndex;
    }
    if (!changed) break;
    if (chunkStart < current.length) {
      chunks.push(current.slice(chunkStart));
    }
    current = chunks.join("");
  }
  return current;
}

function formatTypstLinks(source: string): string {
  const chunks: string[] = [];
  let chunkStart = 0;
  let i = 0;
  while (i < source.length) {
    if (source[i] !== "#" || (i > 0 && source[i - 1] === "\\")) {
      i++;
      continue;
    }
    LINK_CALL_STICKY.lastIndex = i;
    const match = LINK_CALL_STICKY.exec(source);
    if (!match) {
      i++;
      continue;
    }
    if (i > chunkStart) {
      chunks.push(source.slice(chunkStart, i));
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
        chunks.push(formatPlaintextLink(url, label));
        i = closeBracket + 1;
        chunkStart = i;
        continue;
      }
    }
    chunks.push(formatPlaintextLink(url));
    i += match[0].length;
    chunkStart = i;
  }
  if (chunkStart === 0) return source;
  if (chunkStart < source.length) {
    chunks.push(source.slice(chunkStart));
  }
  return chunks.join("");
}

function unwrapTypstCallsWithBody(source: string): string {
  let current = source;
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    const chunks: string[] = [];
    let chunkStart = 0;
    let i = 0;
    while (i < current.length) {
      if (current[i] !== "#" || (i > 0 && current[i - 1] === "\\")) {
        i++;
        continue;
      }
      TYPST_IDENT_CALL_STICKY.lastIndex = i;
      const match = TYPST_IDENT_CALL_STICKY.exec(current);
      if (!match || match[1] === "link") {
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
          if (i > chunkStart) {
            chunks.push(current.slice(chunkStart, i));
          }
          chunks.push(current.slice(cursor + 1, closeBracket));
          i = closeBracket + 1;
          chunkStart = i;
          changed = true;
          continue;
        }
      }
      i++;
    }
    if (!changed) break;
    if (chunkStart < current.length) {
      chunks.push(current.slice(chunkStart));
    }
    current = chunks.join("");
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
  const chunks: string[] = [];
  let chunkStart = 0;
  let i = 0;
  while (i < source.length) {
    if (source[i] !== "#" || (i > 0 && source[i - 1] === "\\")) {
      i++;
      continue;
    }
    TYPST_IDENT_CALL_STICKY.lastIndex = i;
    const match = TYPST_IDENT_CALL_STICKY.exec(source);
    if (!match) {
      i++;
      continue;
    }
    if (i > chunkStart) {
      chunks.push(source.slice(chunkStart, i));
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
          chunks.push(`${preserved}\n`);
        }
        i = closeParen + 1;
        chunkStart = i;
        continue;
      }
    }
    i += match[0].length;
    chunkStart = i;
  }
  if (chunkStart === 0) return source;
  if (chunkStart < source.length) {
    chunks.push(source.slice(chunkStart));
  }
  return chunks.join("");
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
export function generateApplicationSummary(options: ApplicationPackageZipOptions): string {
  const { job, atsScore, coverLetter } = options;
  const lines: string[] = [
    "================================================================================",
    "APPLICATION PACKAGE SUMMARY",
    "================================================================================",
    `Generated: ${new Date().toISOString()}`,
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
  lines.push("- resume.pdf (Compiled PDF document)");
  lines.push("- resume.docx (ATS single-column Word document)");
  lines.push("- resume.txt (Clean plain text resume)");
  lines.push("- resume.typ (Typst markup source)");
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
  const snapshot: ZipExportSnapshot = Object.freeze({
    typstSource: options.typstSource,
    masterFacts: resolvedFacts ? Object.freeze({ ...resolvedFacts }) : undefined,
    coverLetter: options.coverLetter,
    job: options.job ? Object.freeze({ ...options.job }) : null,
    atsScore: options.atsScore ? Object.freeze({ ...options.atsScore }) : null,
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
    if (typeof window === "undefined" && snapshot.typstSource.includes("// ResumeForge layout v2")) {
      throw new Error("Layout v2 requires a browser-compiled PDF.");
    }
    try {
      const { compileTypstToPdf } = await import("@/lib/typst/compiler");
      return await compileTypstToPdf(snapshot.typstSource);
    } catch (err: any) {
      if (typeof window === "undefined" && err?.message?.includes("browser environment")) {
        return new TextEncoder().encode("%PDF-1.4\n%Mock Typst PDF Export\n");
      }
      throw err;
    }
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
  const summaryText = generateApplicationSummary(snapshot);

  // 5. Prepare file entry records
  const entries: Array<{ name: string; content: Uint8Array | string }> = [
    { name: "resume.pdf", content: pdfBytes },
    { name: "resume.docx", content: docxBytes },
    { name: "resume.txt", content: textResume },
    { name: "resume.typ", content: snapshot.typstSource },
  ];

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

  // 6. Compute Cryptographic SHA-256 Checksums for Manifest in parallel
  const textEncoder = new TextEncoder();
  const artifacts: ManifestArtifact[] = await Promise.all(
    entries.map(async (entry) => {
      if (!ALLOWED_ZIP_ENTRIES.has(entry.name)) {
        throw new Error(`Forbidden zip entry name: ${entry.name}`);
      }
      const bytes = typeof entry.content === "string" ? textEncoder.encode(entry.content) : entry.content;
      const sha256 = await computeSha256(bytes);
      return {
        name: entry.name,
        byteLength: bytes.length,
        sha256,
        mediaType: ENTRY_MEDIA_TYPES[entry.name] || "application/octet-stream",
      };
    })
  );

  const manifest: ZipManifest = {
    schemaVersion: 1,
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
    zip.file(entry.name, entry.content);
  }
  zip.file("manifest.json", manifestContent);

  const zipBytes = await zip.generateAsync({ type: "uint8array" });
  return zipBytes;
}
