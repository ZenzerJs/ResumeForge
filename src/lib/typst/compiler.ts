import { prepareResumeForDisplay } from "./resume-emphasis";
import type { TypstWorkerRequest, TypstWorkerResponse } from "./compiler.worker";

export interface CompileSuccessResult {
  success: true;
  svg: string;
}

export interface CompileErrorResult {
  success: false;
  superseded?: boolean;
  error: {
    message: string;
    line?: number;
  };
}

export type CompileResult = CompileSuccessResult | CompileErrorResult;

export interface CompileRequestOptions {
  callerId?: string;
  mode?: "live" | "export";
}

export class SupersededCompileError extends Error {
  constructor(message = "Compilation superseded by a newer request.") {
    super(message);
    this.name = "SupersededCompileError";
  }
}

export interface TypstWorkerLike {
  onmessage: ((event: MessageEvent<TypstWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent | Event) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
  postMessage: (message: TypstWorkerRequest) => void;
  terminate: () => void;
}

export interface TypstCompilerClientConfig {
  createWorker?: () => TypstWorkerLike;
  timeoutMs?: number;
  maxPending?: number;
  isBrowser?: () => boolean;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_PENDING = 4;

/**
 * Parses error line number and message from Typst compiler error message string.
 */
export function parseTypstError(rawError: unknown): { message: string; line?: number } {
  const errorMessage = rawError instanceof Error ? rawError.message : String(rawError);

  // Match common Typst line error patterns:
  // e.g. "error: unexpected token at line 14", "14:5: error: ...", "at line 14, column 3"
  const lineMatch =
    errorMessage.match(/line\s+(\d+)/i) ||
    errorMessage.match(/^(\d+):/m) ||
    errorMessage.match(/:(\d+):/) ||
    errorMessage.match(/line:?\s*(\d+)/i);

  let line = lineMatch ? parseInt(lineMatch[1], 10) : undefined;

  // Clean readable message from raw WASM diagnostic string
  const cleanedMessage = errorMessage
    .replace(/^error:\s*/i, "")
    .replace(/\[SourceDiagnostic\s*\{[^}]*message:\s*"([^"]+)"[^}]*\}\]/g, "$1")
    .trim();

  // Fallback to line 1 if compilation error occurred without explicit line citation
  if (!line && cleanedMessage.length > 0) {
    line = 1;
  }

  return {
    message: cleanedMessage || "Failed to compile Typst document",
    line,
  };
}

type QueuedJob =
  | {
      id: number;
      kind: "svg";
      source: string;
      callerId?: string;
      mode: "live" | "export";
      resolve: (value: CompileResult) => void;
    }
  | {
      id: number;
      kind: "pdf";
      source: string;
      callerId?: string;
      mode: "live" | "export";
      resolve: (value: Uint8Array) => void;
      reject: (reason?: unknown) => void;
    };

export function createTypstCompilerClient(config: TypstCompilerClientConfig = {}) {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxPending = config.maxPending ?? DEFAULT_MAX_PENDING;
  const isBrowser = config.isBrowser ?? (() => typeof window !== "undefined");
  const createWorker =
    config.createWorker ??
    (() =>
      new Worker(new URL("./compiler.worker.ts", import.meta.url), {
        type: "module",
      }) as unknown as TypstWorkerLike);

  const IDLE_DISPOSE_MS = 60_000;
  let worker: TypstWorkerLike | null = null;
  let nextJobId = 1;
  let activeJob: QueuedJob | null = null;
  let activeTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const pendingQueue: QueuedJob[] = [];

  function clearIdleTimer() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function scheduleIdleDispose() {
    clearIdleTimer();
    if (!worker || activeJob || pendingQueue.length > 0) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (!activeJob && pendingQueue.length === 0) {
        detachAndTerminateWorker();
      }
    }, IDLE_DISPOSE_MS);
  }

  function clearActiveTimer() {
    if (activeTimer !== null) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
  }

  function detachAndTerminateWorker() {
    clearActiveTimer();
    clearIdleTimer();
    if (!worker) return;
    const current = worker;
    worker = null;
    current.onmessage = null;
    current.onerror = null;
    if ("onmessageerror" in current) {
      current.onmessageerror = null;
    }
    try {
      current.terminate();
    } catch {
      // Ignore worker termination errors during teardown.
    }
  }

  function settleInfraFailure(job: QueuedJob, message: string, superseded = false) {
    if (job.kind === "svg") {
      job.resolve({
        success: false,
        ...(superseded ? { superseded: true } : {}),
        error: { message },
      });
      return;
    }
    job.reject(superseded ? new SupersededCompileError(message) : new Error(message));
  }

  function failWorkerAndAffected(message: string) {
    detachAndTerminateWorker();
    const current = activeJob;
    activeJob = null;
    const queued = pendingQueue.splice(0, pendingQueue.length);
    if (current) {
      settleInfraFailure(current, message);
    }
    for (const job of queued) {
      settleInfraFailure(job, message);
    }
  }

  function ensureWorker(): TypstWorkerLike {
    if (worker) return worker;
    const instance = createWorker();
    instance.onmessage = (event: MessageEvent<TypstWorkerResponse>) => {
      const data = event.data;
      if (!data || typeof data.id !== "number") return;
      if (!activeJob || data.id !== activeJob.id) {
        // Ignore late or mismatched responses from superseded/timed-out work.
        return;
      }

      clearActiveTimer();
      const job = activeJob;
      activeJob = null;

      if (job.kind === "svg") {
        if (data.ok && data.kind === "svg") {
          if (!data.svg) {
            job.resolve({
              success: false,
              error: { message: "Compilation produced empty output." },
            });
          } else {
            job.resolve({
              success: true,
              svg: data.svg,
            });
          }
        } else {
          job.resolve({
            success: false,
            error: parseTypstError(
              !data.ok ? data.errorMessage : "Compilation produced invalid output.",
            ),
          });
        }
      } else {
        if (data.ok && data.kind === "pdf" && data.pdf) {
          const bytes = data.pdf instanceof Uint8Array ? data.pdf : new Uint8Array(data.pdf);
          job.resolve(bytes);
        } else {
          job.reject(
            new Error(
              !data.ok && data.errorMessage
                ? data.errorMessage
                : "Failed to compile Typst document to PDF.",
            ),
          );
        }
      }

      dispatchNext();
    };

    instance.onerror = () => {
      failWorkerAndAffected("Typst compiler worker failed.");
    };

    if ("onmessageerror" in instance) {
      instance.onmessageerror = () => {
        failWorkerAndAffected("Typst compiler worker returned an unreadable response.");
      };
    }

    worker = instance;
    return instance;
  }

  function dispatchNext() {
    if (activeJob) return;
    if (pendingQueue.length === 0) {
      scheduleIdleDispose();
      return;
    }
    clearIdleTimer();
    const next = pendingQueue.shift();
    if (!next) return;

    activeJob = next;
    const dispatchedId = next.id;
    activeTimer = setTimeout(() => {
      if (!activeJob || activeJob.id !== dispatchedId) return;
      const timedOut = activeJob;
      activeJob = null;
      detachAndTerminateWorker();
      settleInfraFailure(timedOut, "Typst compilation timed out after 15 seconds.");
      dispatchNext();
    }, timeoutMs);

    try {
      const instance = ensureWorker();
      instance.postMessage({
        id: next.id,
        kind: next.kind,
        source: prepareResumeForDisplay(next.source),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to dispatch Typst compilation.";
      failWorkerAndAffected(message);
    }
  }

  function enqueueSvg(source: string, options?: CompileRequestOptions): Promise<CompileResult> {
    if (!isBrowser()) {
      return Promise.resolve({
        success: false,
        error: { message: "Typst compiler can only run in browser environment." },
      });
    }

    const mode = options?.mode ?? "live";
    const callerId = options?.callerId;

    return new Promise<CompileResult>((resolve) => {
      const job: QueuedJob = {
        id: nextJobId++,
        kind: "svg",
        source,
        callerId,
        mode,
        resolve,
      };

      if (activeJob === null && pendingQueue.length === 0) {
        pendingQueue.push(job);
        dispatchNext();
        return;
      }

      if (mode === "live" && callerId) {
        const existingIndex = pendingQueue.findIndex(
          (pending) =>
            pending.kind === job.kind &&
            pending.mode === "live" &&
            pending.callerId === callerId,
        );
        if (existingIndex >= 0) {
          const replaced = pendingQueue[existingIndex];
          pendingQueue[existingIndex] = job;
          settleInfraFailure(replaced, "Compilation superseded by a newer request.", true);
          return;
        }
      }

      if (pendingQueue.length >= maxPending) {
        settleInfraFailure(
          job,
          "Typst compiler queue is full. Please wait for current compilations to finish.",
        );
        return;
      }

      pendingQueue.push(job);
    });
  }

  function enqueuePdf(source: string, options?: CompileRequestOptions): Promise<Uint8Array> {
    if (!isBrowser()) {
      return Promise.reject(new Error("PDF compilation requires browser environment."));
    }

    const mode = options?.mode ?? "export";
    const callerId = options?.callerId;

    return new Promise<Uint8Array>((resolve, reject) => {
      const job: QueuedJob = {
        id: nextJobId++,
        kind: "pdf",
        source,
        callerId,
        mode,
        resolve,
        reject,
      };

      if (activeJob === null && pendingQueue.length === 0) {
        pendingQueue.push(job);
        dispatchNext();
        return;
      }

      if (mode === "live" && callerId) {
        const existingIndex = pendingQueue.findIndex(
          (pending) =>
            pending.kind === job.kind &&
            pending.mode === "live" &&
            pending.callerId === callerId,
        );
        if (existingIndex >= 0) {
          const replaced = pendingQueue[existingIndex];
          pendingQueue[existingIndex] = job;
          settleInfraFailure(replaced, "Compilation superseded by a newer request.", true);
          return;
        }
      }

      if (pendingQueue.length >= maxPending) {
        settleInfraFailure(
          job,
          "Typst compiler queue is full. Please wait for current compilations to finish.",
        );
        return;
      }

      pendingQueue.push(job);
    });
  }

  function warmup() {
    if (!isBrowser() || worker) return;
    try {
      const instance = ensureWorker();
      instance.postMessage({ id: 0, kind: "warmup" });
    } catch {
      // Warmup is best-effort; subsequent compile calls will handle errors.
    }
  }

  function dispose() {
    failWorkerAndAffected("Typst compiler was disposed.");
  }

  return {
    compileTypstToSvg: enqueueSvg,
    compileTypstToPdf: enqueuePdf,
    warmup,
    dispose,
  };
}

const defaultCompilerClient = createTypstCompilerClient();

/**
 * Eagerly spawns the Typst Web Worker and initializes the WASM compiler + core fonts.
 */
export function warmupTypstCompiler(): void {
  defaultCompilerClient.warmup();
}

/**
 * Compiles Typst source markup string to SVG image output for live preview.
 */
export async function compileTypstToSvg(
  source: string,
  options?: CompileRequestOptions,
): Promise<CompileResult> {
  return defaultCompilerClient.compileTypstToSvg(source, options);
}

/**
 * Compiles Typst source markup string to PDF binary Uint8Array for export.
 */
export async function compileTypstToPdf(
  source: string,
  options?: CompileRequestOptions,
): Promise<Uint8Array> {
  return defaultCompilerClient.compileTypstToPdf(source, options);
}
export interface TypstMeasurement {
  source: string;
  pageCount: number;
  pdf: Uint8Array;
}

export interface TypstRenderedMeasurement extends TypstMeasurement {
  renderedPages: Record<number, string>;
}

/**
 * Encodes a rendered preview canvas asynchronously as a WebP object URL,
 * avoiding the synchronous main-thread PNG stall of canvas.toDataURL().
 * Falls back to toDataURL("image/png") when toBlob / URL.createObjectURL is unavailable.
 */
export async function canvasToImageUrl(canvas: HTMLCanvasElement): Promise<string> {
  if (
    typeof canvas.toBlob === "function" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), "image/webp", 0.92);
    });
    if (blob) {
      return URL.createObjectURL(blob);
    }
  }
  return canvas.toDataURL("image/png");
}

/**
 * Revokes any blob: object URLs created by canvasToImageUrl().
 */
export function revokePdfPageUrls(urls: Iterable<string | undefined>): void {
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") return;
  for (const url of urls) {
    if (url && url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
  }
}

const inFlightMeasurements = new Map<string, Promise<TypstMeasurement>>();

/** Share one in-flight PDF compile and cheap PDF.js page count per exact source. */
export function measureTypstPageCount(
  source: string,
  options?: CompileRequestOptions,
): Promise<TypstMeasurement> {
  const existing = inFlightMeasurements.get(source);
  if (existing) return existing;

  const promise = (async (): Promise<TypstMeasurement> => {
    const pdf = await compileTypstToPdf(source, options);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
    const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
    try {
      const document = await task.promise;
      return { source, pageCount: document.numPages, pdf };
    } finally {
      await task.destroy();
    }
  })().finally(() => {
    if (inFlightMeasurements.get(source) === promise) {
      inFlightMeasurements.delete(source);
    }
  });

  inFlightMeasurements.set(source, promise);
  return promise;
}

/**
 * Compiles Typst to PDF and performs page counting + requested page rasterization
 * in a single PDFDocumentProxy pass (avoiding a second pdfjs.getDocument parse).
 */
export async function measureAndRenderTypstPages(
  source: string,
  pageNumbers: number[],
  options?: CompileRequestOptions,
): Promise<TypstRenderedMeasurement> {
  const uniquePages = Array.from(
    new Set(pageNumbers.filter((pageNumber) => Number.isInteger(pageNumber) && pageNumber >= 1)),
  );
  const pdf = await compileTypstToPdf(source, options);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const renderedPages: Record<number, string> = {};
  try {
    const document = await task.promise;
    for (const pageNumber of uniquePages) {
      if (pageNumber > document.numPages) continue;
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not render document preview.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      renderedPages[pageNumber] = await canvasToImageUrl(canvas);
    }
    return { source, pageCount: document.numPages, pdf, renderedPages };
  } catch (err) {
    revokePdfPageUrls(Object.values(renderedPages));
    throw err;
  } finally {
    await task.destroy();
  }
}

/** Rasterize only the requested 1-based PDF pages from existing bytes without recompiling Typst. */
export async function renderPdfPages(
  pdf: Uint8Array,
  pageNumbers: number[],
): Promise<Record<number, string>> {
  const uniquePages = Array.from(
    new Set(pageNumbers.filter((pageNumber) => Number.isInteger(pageNumber) && pageNumber >= 1)),
  );
  if (uniquePages.length === 0) return {};
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const rendered: Record<number, string> = {};
  try {
    const document = await task.promise;
    for (const pageNumber of uniquePages) {
      if (pageNumber > document.numPages) continue;
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not render document preview.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      rendered[pageNumber] = await canvasToImageUrl(canvas);
    }
    return rendered;
  } catch (err) {
    revokePdfPageUrls(Object.values(rendered));
    throw err;
  } finally {
    await task.destroy();
  }
}

/** Compile and measure the exact source; optionally render each PDF page for preview. */
export async function measureTypstDocument(
  source: string,
  renderPages = false,
  options?: CompileRequestOptions,
) {
  if (!renderPages) {
    const measurement = await measureTypstPageCount(source, options);
    return {
      source: measurement.source,
      pageCount: measurement.pageCount,
      pdf: measurement.pdf,
      pageImages: [] as string[],
    };
  }
  const pdf = await compileTypstToPdf(source, options);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const pageImages: string[] = [];
  try {
    const document = await task.promise;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not render document preview.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      pageImages.push(await canvasToImageUrl(canvas));
    }
    return {
      source,
      pageCount: document.numPages,
      pdf,
      pageImages,
    };
  } catch (err) {
    revokePdfPageUrls(pageImages);
    throw err;
  } finally {
    await task.destroy();
  }
}

/** Render the exact PDF and expose conservative, normalized text-item rectangles. */
export async function renderTypstReview(
  source: string,
  renderPages = true,
  options?: CompileRequestOptions,
) {
  const pdf = await compileTypstToPdf(source, options);
  return readPdfReview(pdf,renderPages);
}

/** Reuse the already measured preview bytes for navigation. */
export async function readPdfReview(pdf:Uint8Array, renderPages=false) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf) });
  const pages: string[] = [];
  try {
    const document = await task.promise;
    const items: import("@/lib/typst/preview-mapping").PreviewTextItem[] = [];
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index);
      const viewport = page.getViewport({ scale: 1.5 });
      if (renderPages) {
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not render document preview.");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        pages.push(await canvasToImageUrl(canvas));
      }
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim() || Math.abs(item.transform[1]) > 0.01 || Math.abs(item.transform[2]) > 0.01) continue;
        const [x1, y1] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        const [x2, y2] = viewport.convertToViewportPoint(item.transform[4] + item.width, item.transform[5] + item.height);
        items.push({ text: item.str, page: index - 1, left: Math.min(x1, x2) / viewport.width * 100, top: Math.min(y1, y2) / viewport.height * 100, width: Math.abs(x2 - x1) / viewport.width * 100, height: Math.abs(y2 - y1) / viewport.height * 100 });
      }
    }
    return { pages, items };
  } catch (err) {
    revokePdfPageUrls(pages);
    throw err;
  } finally { await task.destroy(); }
}
