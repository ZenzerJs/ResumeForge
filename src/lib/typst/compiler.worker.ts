import { $typst, createTypstCompiler, loadFonts } from "@myriaddreamin/typst.ts";

export type TypstWorkerRequest =
  | {
      id: number;
      kind: "svg" | "pdf";
      source: string;
    }
  | {
      id: number;
      kind: "warmup";
      source?: undefined;
    };

export type TypstWorkerResponse =
  | {
      id: number;
      kind: "svg";
      ok: true;
      svg: string;
    }
  | {
      id: number;
      kind: "pdf";
      ok: true;
      pdf: Uint8Array;
    }
  | {
      id: number;
      kind: "warmup";
      ok: true;
    }
  | {
      id: number;
      kind: "svg" | "pdf" | "warmup";
      ok: false;
      errorMessage: string;
    };

export const CORE_FONT_PATHS = [
  "/fonts/typst/LibertinusSerif-Regular.otf",
  "/fonts/typst/LibertinusSerif-Bold.otf",
  "/fonts/typst/LibertinusSerif-Italic.otf",
  "/fonts/typst/LibertinusSerif-BoldItalic.otf",
  "/fonts/typst/DejaVuSansMono.ttf",
] as const;

export const EXTENDED_FONT_PATHS = [
  "/fonts/typst/HankenGrotesk-400.ttf",
  "/fonts/typst/HankenGrotesk-700.ttf",
  "/fonts/typst/LibertinusSerif-Semibold.otf",
  "/fonts/typst/LibertinusSerif-SemiboldItalic.otf",
  "/fonts/typst/NewCM10-Regular.otf",
  "/fonts/typst/NewCM10-Bold.otf",
  "/fonts/typst/NewCM10-Italic.otf",
  "/fonts/typst/NewCM10-BoldItalic.otf",
  "/fonts/typst/NewCMMath-Regular.otf",
  "/fonts/typst/NewCMMath-Book.otf",
  "/fonts/typst/NewCMMath-Bold.otf",
  "/fonts/typst/DejaVuSansMono-Bold.ttf",
  "/fonts/typst/DejaVuSansMono-Oblique.ttf",
  "/fonts/typst/DejaVuSansMono-BoldOblique.ttf",
] as const;

const EXTENDED_FONT_FAMILY_PATTERN =
  /\b(?:Hanken Grotesk|New Computer Modern|NewComputerModern(?:10|Math)?|NewCM10|NewCMMath|NewCM|DejaVu Sans Mono)\b/i;
const SEMIBOLD_WEIGHT_PATTERN = /weight\s*:\s*(?:"semibold"|600\b)/i;
const UNESCAPED_MATH_PATTERN = /\$[^$]+\$/;

/**
 * Strips double-quoted string literals only inside `#ident(...)` code calls
 * (e.g. `#entry(role: "Managed $5M")`), leaving smart-quoted markup prose
 * like `Runtime: "$x^2$"` untouched.
 */
function stripCodeCallStrings(source: string): string {
  let out = "";
  let i = 0;
  let parenDepth = 0;
  let inCodeCall = false;

  while (i < source.length) {
    const ch = source[i];
    if (!inCodeCall && ch === "#") {
      const match = /^#[A-Za-z_][\w.-]*\s*\(/.exec(source.slice(i));
      if (match) {
        out += match[0];
        i += match[0].length;
        inCodeCall = true;
        parenDepth = 1;
        continue;
      }
    }
    if (inCodeCall) {
      if (ch === '"') {
        i += 1;
        while (i < source.length) {
          if (source[i] === "\\" && i + 1 < source.length) {
            i += 2;
          } else if (source[i] === '"') {
            i += 1;
            break;
          } else {
            i += 1;
          }
        }
        out += '""';
        continue;
      }
      if (ch === "(") parenDepth += 1;
      else if (ch === ")") {
        parenDepth -= 1;
        if (parenDepth <= 0) inCodeCall = false;
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Returns true when Typst source references NewCM/math/extra font weights that
 * are excluded from the default ~1.5 MB resume font bundle.
 */
export function needsExtendedFonts(source: string): boolean {
  if (EXTENDED_FONT_FAMILY_PATTERN.test(source)) return true;
  if (SEMIBOLD_WEIGHT_PATTERN.test(source)) return true;
  const withoutNoise = stripCodeCallStrings(source)
    .replace(/(^|\s)\/\/[^\n]*/g, "$1")
    .replace(/\\\$/g, "");
  return UNESCAPED_MATH_PATTERN.test(withoutNoise);
}

interface WorkerGlobalLike {
  location?: { origin?: string };
  onmessage: ((event: MessageEvent<TypstWorkerRequest>) => void) | null;
  postMessage: (message: TypstWorkerResponse, transfer?: Transferable[]) => void;
}

const workerScope = typeof self !== "undefined" ? (self as unknown as WorkerGlobalLike) : null;

let isInitialized = false;
let extendedFontsLoaded = false;
let workerQueue: Promise<void> = Promise.resolve();

function resolveAssetUrl(path: string): string {
  const origin = workerScope?.location?.origin;
  if (origin && origin !== "null") {
    return new URL(path, origin).toString();
  }
  return path;
}

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = workerQueue.then(work);
  workerQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

type WasmBindgenModuleOption = { module_or_path: string };

function buildCompilerInitOptions(fontPaths: readonly string[]) {
  return {
    getModule: () =>
      ({
        module_or_path: resolveAssetUrl("/wasm/typst_ts_web_compiler_bg.wasm"),
      }) satisfies WasmBindgenModuleOption as unknown as string,
    beforeBuild: [
      loadFonts(
        fontPaths.map((fontPath) => resolveAssetUrl(fontPath)),
        { assets: false },
      ),
    ],
  };
}

async function ensureTypstInitialized() {
  if (isInitialized) return;
  $typst.setCompilerInitOptions(buildCompilerInitOptions(CORE_FONT_PATHS));
  $typst.setRendererInitOptions({
    getModule: () =>
      ({
        module_or_path: resolveAssetUrl("/wasm/typst_ts_renderer_bg.wasm"),
      }) satisfies WasmBindgenModuleOption as unknown as string,
  });
  isInitialized = true;
}

async function ensureExtendedFontsLoaded(source: string) {
  if (extendedFontsLoaded || !needsExtendedFonts(source)) return;
  const extendedCompiler = createTypstCompiler();
  await extendedCompiler.init(
    buildCompilerInitOptions([...CORE_FONT_PATHS, ...EXTENDED_FONT_PATHS]),
  );
  $typst.setCompiler(extendedCompiler);
  extendedFontsLoaded = true;
}

if (workerScope) {
  workerScope.onmessage = (event: MessageEvent<TypstWorkerRequest>) => {
    const request = event.data;
    if (!request || typeof request.id !== "number") return;

    void serialized(async () => {
      try {
        await ensureTypstInitialized();
        if (request.kind === "warmup") {
          await $typst.getCompiler();
          workerScope.postMessage({
            id: request.id,
            kind: "warmup",
            ok: true,
          });
          return;
        }

        await ensureExtendedFontsLoaded(request.source);

        if (request.kind === "svg") {
          const svgResult = await $typst.svg({ mainContent: request.source });
          if (!svgResult) {
            workerScope.postMessage({
              id: request.id,
              kind: "svg",
              ok: false,
              errorMessage: "Compilation produced empty output.",
            });
            return;
          }
          workerScope.postMessage({
            id: request.id,
            kind: "svg",
            ok: true,
            svg: svgResult,
          });
          return;
        }

        const pdfBytes = await $typst.pdf({ mainContent: request.source });
        if (!pdfBytes) {
          workerScope.postMessage({
            id: request.id,
            kind: "pdf",
            ok: false,
            errorMessage: "Failed to compile Typst document to PDF.",
          });
          return;
        }

        // Copy into an owned Uint8Array so transferring never detaches WASM memory.
        const ownedBytes = pdfBytes.slice();
        workerScope.postMessage(
          {
            id: request.id,
            kind: "pdf",
            ok: true,
            pdf: ownedBytes,
          },
          [ownedBytes.buffer],
        );
      } catch (err) {
        workerScope.postMessage({
          id: request.id,
          kind: request.kind,
          ok: false,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    });
  };
}
