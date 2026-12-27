import { describe, it, expect, vi, beforeEach } from "vitest";

const renderedPagesSpy: number[] = [];
let getDocumentCallCount = 0;
let mockNumPages = 3;
let mockDestroyCount = 0;
let mockRenderHandler: ((pageNumber: number) => Promise<void>) | null = null;
let mockTextContentHandler:
  | ((pageNumber: number) => Promise<{
      items: Array<{ str: string; transform: number[]; width: number; height: number }>;
    }>)
  | null = null;

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: () => {
    getDocumentCallCount += 1;
    return {
      promise: Promise.resolve({
        numPages: mockNumPages,
        getPage: async (pageNumber: number) => ({
          getViewport: () => ({
            width: 850,
            height: 1100,
            convertToViewportPoint: (x: number, y: number) => [x, y],
          }),
          render: () => {
            renderedPagesSpy.push(pageNumber);
            return {
              promise: mockRenderHandler ? mockRenderHandler(pageNumber) : Promise.resolve(),
            };
          },
          getTextContent: async () => {
            if (mockTextContentHandler) {
              return mockTextContentHandler(pageNumber);
            }
            return {
              items: [
                {
                  str: `Page ${pageNumber} text`,
                  transform: [1, 0, 0, 1, 20, 40],
                  width: 100,
                  height: 14,
                },
              ],
            };
          },
        }),
      }),
      destroy: async () => {
        mockDestroyCount += 1;
      },
    };
  },
}));

describe("PERF-02b compiler measurement deduplication and selective page rendering", () => {
  beforeEach(() => {
    renderedPagesSpy.length = 0;
    getDocumentCallCount = 0;
  });

  it("shares one in-flight PDF measurement per exact source and skips canvas rasterization", async () => {
    const originalWindow = globalThis.window;
    const originalWorker = globalThis.Worker;
    let workerPostCount = 0;
    const fakePdf = new Uint8Array([37, 80, 68, 70]);

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: { id: number; kind: string; source: string }) {
        workerPostCount += 1;
        setTimeout(() => {
          if (msg.source === "bad-source") {
            this.onmessage?.({
              data: { id: msg.id, ok: false, kind: "pdf", errorMessage: "broken typst" },
            } as MessageEvent);
            return;
          }
          this.onmessage?.({
            data: { id: msg.id, ok: true, kind: "pdf", pdf: fakePdf },
          } as MessageEvent);
        }, 10);
      }
      terminate() {}
    }

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {},
    });
    Object.defineProperty(globalThis, "Worker", {
      configurable: true,
      value: FakeWorker,
    });

    try {
      vi.resetModules();
      const { measureTypstPageCount, measureTypstDocument } = await import("@/lib/typst/compiler");

      // Concurrent measureTypstPageCount + measureTypstDocument(false) for exact same source share 1 worker compile
      const [m1, m2, m3] = await Promise.all([
        measureTypstPageCount("same-source", { callerId: "editor-preview-measure", mode: "live" }),
        measureTypstPageCount("same-source", { callerId: "editor-preview-measure", mode: "export" }),
        measureTypstDocument("same-source", false, { callerId: "editor-preview-measure", mode: "live" }),
      ]);
      expect(workerPostCount).toBe(1);
      expect(m1.pageCount).toBe(3);
      expect(m2.pageCount).toBe(3);
      expect(m3.pageCount).toBe(3);
      expect(m3.pageImages).toEqual([]);
      expect(m1.pdf).toEqual(fakePdf);
      expect(renderedPagesSpy).toEqual([]);

      // Failed measurement cleans up inFlightMeasurements so a retry dispatches again
      await expect(measureTypstPageCount("bad-source")).rejects.toThrow("broken typst");
      await expect(measureTypstPageCount("bad-source")).rejects.toThrow("broken typst");
      expect(workerPostCount).toBe(3);
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
      Object.defineProperty(globalThis, "Worker", {
        configurable: true,
        value: originalWorker,
      });
    }
  });

  it("rasterizes only requested pages in renderPdfPages without recompiling", async () => {
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: {
          createElement: () => ({
            width: 0,
            height: 0,
            getContext: () => ({}),
            toDataURL: () => "data:image/png;base64,PAGE",
          }),
        },
      },
    });
    try {
      const { renderPdfPages } = await import("@/lib/typst/compiler");
      const out1 = await renderPdfPages(new Uint8Array([1, 2, 3]), [1]);
      expect(Object.keys(out1)).toEqual(["1"]);
      expect(renderedPagesSpy).toEqual([1]);

      const out2 = await renderPdfPages(new Uint8Array([1, 2, 3]), [2, 2, 99]);
      expect(Object.keys(out2)).toEqual(["2"]);
      expect(renderedPagesSpy).toEqual([1, 2]);
      expect(getDocumentCallCount).toBe(2);
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it("compiles, counts, and renders requested pages in a single PDF.js pass using WebP blob URLs", async () => {
    const originalWindow = globalThis.window;
    const originalWorker = globalThis.Worker;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const fakePdf = new Uint8Array([37, 80, 68, 70]);
    const revoked: string[] = [];
    let toBlobFormat = "";
    let workerPostCount = 0;

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: { id: number; kind: string }) {
        workerPostCount += 1;
        setTimeout(() => {
          this.onmessage?.({
            data: { id: msg.id, ok: true, kind: "pdf", pdf: fakePdf },
          } as MessageEvent);
        }, 5);
      }
      terminate() {}
    }

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: {
          createElement: () => ({
            width: 0,
            height: 0,
            getContext: () => ({}),
            toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
              toBlobFormat = type ?? "";
              cb(new Blob(["webp-bytes"], { type: type ?? "image/webp" }));
            },
            toDataURL: () => "data:image/png;base64,FALLBACK",
          }),
        },
      },
    });
    Object.defineProperty(globalThis, "Worker", {
      configurable: true,
      value: FakeWorker,
    });
    URL.createObjectURL = () => "blob:mock-page-1";
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
    };

    try {
      vi.resetModules();
      const { measureAndRenderTypstPages, revokePdfPageUrls } = await import("@/lib/typst/compiler");
      const result = await measureAndRenderTypstPages("single-pass-source", [1]);

      expect(workerPostCount).toBe(1);
      expect(getDocumentCallCount).toBe(1);
      expect(result.pageCount).toBe(3);
      expect(renderedPagesSpy).toEqual([1]);
      expect(toBlobFormat).toBe("image/webp");
      expect(result.renderedPages[1]).toBe("blob:mock-page-1");

      revokePdfPageUrls([result.renderedPages[1], "data:image/png;base64,IGNORED", undefined]);
      expect(revoked).toEqual(["blob:mock-page-1"]);
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
      Object.defineProperty(globalThis, "Worker", {
        configurable: true,
        value: originalWorker,
      });
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it("loads only 5 core fonts by default and detects when extended fonts are required", async () => {
    const { CORE_FONT_PATHS, EXTENDED_FONT_PATHS, needsExtendedFonts } = await import(
      "@/lib/typst/compiler.worker"
    );

    expect(CORE_FONT_PATHS).toHaveLength(5);
    expect(EXTENDED_FONT_PATHS.length).toBeGreaterThan(0);

    // Standard Libertinus resume, escaped currency signs, and quoted string literals stay on core fonts.
    expect(needsExtendedFonts('= Jane Doe\nSaved \\$50k annually and \\$120k total.')).toBe(false);
    expect(
      needsExtendedFonts('#entry(role: "Managed $5M budget")\n#entry(role: "Saved $2M annually")'),
    ).toBe(false);
    // Math mode (inline, quoted prose, after bare URL, multiline), NewCM/DejaVu variants, and semibold trigger extended fonts.
    expect(needsExtendedFonts('Solved $O(n log n)$ optimization.')).toBe(true);
    expect(needsExtendedFonts('Described "$x^2$" as optimal.')).toBe(true);
    expect(needsExtendedFonts('Runtime: "$x^2$"')).toBe(true);
    expect(needsExtendedFonts('See https://example.com and $O(n)$ runtime.')).toBe(true);
    expect(needsExtendedFonts('$\n  x = y + 1\n$')).toBe(true);
    expect(needsExtendedFonts('$ x +\n y $')).toBe(true);
    expect(needsExtendedFonts('#set text(font: "New Computer Modern")')).toBe(true);
    expect(needsExtendedFonts('#set text(font: "NewComputerModern10")')).toBe(true);
    expect(needsExtendedFonts('#show math.equation: set text(font: "NewComputerModernMath")')).toBe(true);
    expect(needsExtendedFonts('#text(font: "DejaVu Sans Mono", weight: "bold")[CLI]')).toBe(true);
    expect(needsExtendedFonts('#text(weight: "semibold")[Summary]')).toBe(true);
  });

  it("warms up the Typst worker once without duplicating warmup messages", async () => {
    const { createTypstCompilerClient } = await import("@/lib/typst/compiler");
    const posted: unknown[] = [];

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: unknown) {
        posted.push(msg);
      }
      terminate() {}
    }

    const client = createTypstCompilerClient({
      isBrowser: () => true,
      createWorker: () => new FakeWorker(),
    });

    client.warmup();
    client.warmup();
    expect(posted).toEqual([{ id: 0, kind: "warmup" }]);
  });
});

describe("Unified PDF compile deduplication and bounded parallel page rendering", () => {
  beforeEach(() => {
    renderedPagesSpy.length = 0;
    getDocumentCallCount = 0;
    mockNumPages = 3;
    mockDestroyCount = 0;
    mockRenderHandler = null;
    mockTextContentHandler = null;
  });

  it("deduplicates overlapping PDF compiles across all four helpers and clears failed entries for retries", async () => {
    const originalWindow = globalThis.window;
    const originalWorker = globalThis.Worker;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const fakePdf = new Uint8Array([37, 80, 68, 70, 45, 49]);
    let workerPostCount = 0;
    let blobCounter = 0;

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: { id: number; kind: string; source: string }) {
        workerPostCount += 1;
        setTimeout(() => {
          if (msg.source === "failing-source") {
            this.onmessage?.({
              data: { id: msg.id, ok: false, kind: "pdf", errorMessage: "compile boom" },
            } as MessageEvent);
            return;
          }
          this.onmessage?.({
            data: { id: msg.id, ok: true, kind: "pdf", pdf: fakePdf },
          } as MessageEvent);
        }, 15);
      }
      terminate() {}
    }

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: {
          createElement: () => ({
            width: 0,
            height: 0,
            getContext: () => ({}),
            toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
              cb(new Blob(["webp"], { type: type ?? "image/webp" }));
            },
            toDataURL: () => "data:image/png;base64,FALLBACK",
          }),
        },
      },
    });
    Object.defineProperty(globalThis, "Worker", {
      configurable: true,
      value: FakeWorker,
    });
    URL.createObjectURL = () => `blob:dedupe-${++blobCounter}`;
    URL.revokeObjectURL = () => {};

    try {
      vi.resetModules();
      const {
        compileTypstToPdf,
        measureAndRenderTypstPages,
        measureTypstPageCount,
        measureTypstDocument,
        renderTypstReview,
      } = await import("@/lib/typst/compiler");

      const [renderedMeasurement, pageCountMeasurement, fullDoc, review] = await Promise.all([
        measureAndRenderTypstPages("shared-resume-source", [1, 2, 3], {
          callerId: "editor-preview-measure",
          mode: "live",
        }),
        measureTypstPageCount("shared-resume-source", {
          callerId: "tailor-ats-measure",
          mode: "live",
        }),
        measureTypstDocument("shared-resume-source", true, {
          callerId: "editor-export",
          mode: "export",
        }),
        renderTypstReview("shared-resume-source", true, {
          callerId: "suggestion-preview",
          mode: "live",
        }),
      ]);

      expect(workerPostCount).toBe(1);
      expect(renderedMeasurement.pageCount).toBe(3);
      expect(Object.keys(renderedMeasurement.renderedPages)).toEqual(["1", "2", "3"]);
      expect(pageCountMeasurement.pageCount).toBe(3);
      expect(fullDoc.pageImages).toHaveLength(3);
      expect(review.pages).toHaveLength(3);
      expect(review.items.map((item) => item.page)).toEqual([0, 1, 2]);

      // Failed compile removes inFlightPdfCompiles entry so immediate retry dispatches again
      await expect(compileTypstToPdf("failing-source")).rejects.toThrow("compile boom");
      await expect(compileTypstToPdf("failing-source")).rejects.toThrow("compile boom");
      expect(workerPostCount).toBe(3);
    } finally {
      Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
      Object.defineProperty(globalThis, "Worker", { configurable: true, value: originalWorker });
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it("protects a queued live PDF compile from superseding once an export request joins the same source", async () => {
    const { createTypstCompilerClient } = await import("@/lib/typst/compiler");
    const dispatched: Array<{ id: number; source: string }> = [];
    let workerInstance: FakeWorker | null = null;

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: { id: number; kind: string; source?: string }) {
        dispatched.push({ id: msg.id, source: msg.source ?? "" });
      }
      terminate() {}
      complete(id: number, tag: number) {
        this.onmessage?.({
          data: { id, ok: true, kind: "pdf", pdf: new Uint8Array([tag]) },
        } as MessageEvent);
      }
    }

    const client = createTypstCompilerClient({
      isBrowser: () => true,
      createWorker: () => {
        workerInstance = new FakeWorker();
        return workerInstance;
      },
    });

    // Job 1 is active in the worker
    const activePromise = client.compileTypstToPdf("source-active", {
      callerId: "editor-preview-measure",
      mode: "live",
    });
    expect(dispatched).toHaveLength(1);

    // Job 2 is queued as live
    const queuedLivePromise = client.compileTypstToPdf("source-shared", {
      callerId: "editor-preview-measure",
      mode: "live",
    });
    // Export caller joins Job 2 for the exact same source
    const exportJoinedPromise = client.compileTypstToPdf("source-shared", {
      callerId: "editor-preview-measure",
      mode: "export",
    });
    expect(exportJoinedPromise).toBe(queuedLivePromise);

    // A newer live request with the same callerId arrives; it must NOT supersede Job 2
    const newerLivePromise = client.compileTypstToPdf("source-newer", {
      callerId: "editor-preview-measure",
      mode: "live",
    });

    // Complete job 1 -> job 2 ("source-shared") dispatches next
    workerInstance!.complete(dispatched[0].id, 1);
    expect(await activePromise).toEqual(new Uint8Array([1]));
    expect(dispatched).toHaveLength(2);
    expect(dispatched[1].source).toContain("source-shared");

    // Complete job 2 -> both live and export callers resolve, job 3 ("source-newer") dispatches
    workerInstance!.complete(dispatched[1].id, 2);
    expect(await queuedLivePromise).toEqual(new Uint8Array([2]));
    expect(await exportJoinedPromise).toEqual(new Uint8Array([2]));
    expect(dispatched).toHaveLength(3);
    expect(dispatched[2].source).toContain("source-newer");

    // Complete job 3
    workerInstance!.complete(dispatched[2].id, 3);
    expect(await newerLivePromise).toEqual(new Uint8Array([3]));
  });

  it("parallelizes page rendering with bounded concurrency (<= 4), preserves exact page order, and runs text extraction in parallel with rendering", async () => {
    const originalWindow = globalThis.window;
    const originalWorker = globalThis.Worker;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const fakePdf = new Uint8Array([37, 80, 68, 70]);
    mockNumPages = 6;

    let activeRenders = 0;
    let peakRenders = 0;
    let renderAndTextOverlapped = false;
    const renderingPages = new Set<number>();

    // Reverse staggered delays so later pages finish before earlier pages if parallelized
    mockRenderHandler = async (pageNumber: number) => {
      activeRenders += 1;
      peakRenders = Math.max(peakRenders, activeRenders);
      renderingPages.add(pageNumber);
      try {
        await new Promise((resolve) => setTimeout(resolve, (7 - pageNumber) * 12));
      } finally {
        renderingPages.delete(pageNumber);
        activeRenders -= 1;
      }
    };

    mockTextContentHandler = async (pageNumber: number) => {
      if (renderingPages.has(pageNumber)) {
        renderAndTextOverlapped = true;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      return {
        items: [
          {
            str: `Page-${pageNumber}`,
            transform: [1, 0, 0, 1, 10, 20],
            width: 80,
            height: 12,
          },
        ],
      };
    };

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage(msg: { id: number; kind: string }) {
        setTimeout(() => {
          this.onmessage?.({
            data: { id: msg.id, ok: true, kind: "pdf", pdf: fakePdf },
          } as MessageEvent);
        }, 5);
      }
      terminate() {}
    }

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: {
          createElement: () => {
            const canvas = {
              width: 0,
              height: 0,
              _tag: "",
              getContext: () => ({}),
              toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
                cb(new Blob([canvas._tag || "page"], { type: type ?? "image/webp" }));
              },
              toDataURL: () => "data:image/png;base64,FALLBACK",
            };
            return canvas;
          },
        },
      },
    });
    Object.defineProperty(globalThis, "Worker", {
      configurable: true,
      value: FakeWorker,
    });

    // Encode pageNumber into viewport width so we can verify exact slot ordering on each returned blob URL
    const originalCreateElement = window.document.createElement;
    let pageCounter = 0;
    const blobToPage = new WeakMap<Blob, number>();
    window.document.createElement = (() => {
      const assigned = ++pageCounter;
      return {
        width: 0,
        height: 0,
        getContext: () => ({}),
        toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
          const blob = new Blob([`p-${assigned}`], { type: type ?? "image/webp" });
          blobToPage.set(blob, assigned);
          cb(blob);
        },
        toDataURL: () => `data:image/png;base64,PAGE-${assigned}`,
      };
    }) as unknown as typeof window.document.createElement;

    URL.createObjectURL = (blob: Blob | MediaSource) =>
      `blob:ordered-${blobToPage.get(blob as Blob)}`;
    URL.revokeObjectURL = () => {};

    try {
      vi.resetModules();
      const {
        measureAndRenderTypstPages,
        renderPdfPages,
        measureTypstDocument,
        readPdfReview,
      } = await import("@/lib/typst/compiler");

      // 1. measureAndRenderTypstPages
      pageCounter = 0;
      peakRenders = 0;
      const mRendered = await measureAndRenderTypstPages("six-page-source-1", [1, 2, 3, 4, 5, 6]);
      expect(peakRenders).toBeGreaterThan(1);
      expect(peakRenders).toBeLessThanOrEqual(4);
      expect(Object.keys(mRendered.renderedPages)).toEqual(["1", "2", "3", "4", "5", "6"]);
      expect(Object.values(mRendered.renderedPages)).toEqual([
        "blob:ordered-1",
        "blob:ordered-2",
        "blob:ordered-3",
        "blob:ordered-4",
        "blob:ordered-5",
        "blob:ordered-6",
      ]);

      // 2. renderPdfPages
      pageCounter = 0;
      peakRenders = 0;
      const rPages = await renderPdfPages(fakePdf, [1, 2, 3, 4, 5, 6]);
      expect(peakRenders).toBeGreaterThan(1);
      expect(peakRenders).toBeLessThanOrEqual(4);
      expect(Object.keys(rPages)).toEqual(["1", "2", "3", "4", "5", "6"]);
      expect(Object.values(rPages)).toEqual([
        "blob:ordered-1",
        "blob:ordered-2",
        "blob:ordered-3",
        "blob:ordered-4",
        "blob:ordered-5",
        "blob:ordered-6",
      ]);

      // 3. measureTypstDocument(source, true)
      pageCounter = 0;
      peakRenders = 0;
      const mDoc = await measureTypstDocument("six-page-source-2", true);
      expect(peakRenders).toBeGreaterThan(1);
      expect(peakRenders).toBeLessThanOrEqual(4);
      expect(mDoc.pageImages).toEqual([
        "blob:ordered-1",
        "blob:ordered-2",
        "blob:ordered-3",
        "blob:ordered-4",
        "blob:ordered-5",
        "blob:ordered-6",
      ]);

      // 4. readPdfReview(pdf, true) - bounded parallelism + parallel render & text extraction + exact order
      pageCounter = 0;
      peakRenders = 0;
      renderAndTextOverlapped = false;
      const review = await readPdfReview(fakePdf, true);
      expect(peakRenders).toBeGreaterThan(1);
      expect(peakRenders).toBeLessThanOrEqual(4);
      expect(renderAndTextOverlapped).toBe(true);
      expect(review.pages).toEqual([
        "blob:ordered-1",
        "blob:ordered-2",
        "blob:ordered-3",
        "blob:ordered-4",
        "blob:ordered-5",
        "blob:ordered-6",
      ]);
      expect(review.items.map((item) => item.text)).toEqual([
        "Page-1",
        "Page-2",
        "Page-3",
        "Page-4",
        "Page-5",
        "Page-6",
      ]);
      expect(review.items.map((item) => item.page)).toEqual([0, 1, 2, 3, 4, 5]);
    } finally {
      window.document.createElement = originalCreateElement;
      Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
      Object.defineProperty(globalThis, "Worker", { configurable: true, value: originalWorker });
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it("waits for in-flight sibling tasks on mid-batch error, revokes every created blob URL, and destroys the PDF task", async () => {
    const originalWindow = globalThis.window;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const fakePdf = new Uint8Array([37, 80, 68, 70]);
    mockNumPages = 5;

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    let siblingCompletedBeforeCatch = false;

    mockRenderHandler = async (pageNumber: number) => {
      if (pageNumber === 2) {
        await new Promise((resolve) => setTimeout(resolve, 15));
        throw new Error("page-2-render-failed");
      }
      // Sibling pages take slightly longer than failing page 2 so they finish in-flight
      await new Promise((resolve) => setTimeout(resolve, pageNumber === 3 ? 35 : 5));
      if (pageNumber === 3) {
        siblingCompletedBeforeCatch = true;
      }
    };

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        document: {
          createElement: () => ({
            width: 0,
            height: 0,
            getContext: () => ({}),
            toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
              cb(new Blob(["webp"], { type: type ?? "image/webp" }));
            },
            toDataURL: () => "data:image/png;base64,FALLBACK",
          }),
        },
      },
    });
    URL.createObjectURL = () => {
      const url = `blob:cleanup-${createdUrls.length + 1}`;
      createdUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      revokedUrls.push(url);
    };

    try {
      vi.resetModules();
      const { renderPdfPages, readPdfReview } = await import("@/lib/typst/compiler");

      await expect(renderPdfPages(fakePdf, [1, 2, 3, 4, 5])).rejects.toThrow("page-2-render-failed");
      expect(siblingCompletedBeforeCatch).toBe(true);
      expect(createdUrls.length).toBeGreaterThan(0);
      expect(revokedUrls).toEqual(createdUrls);
      expect(mockDestroyCount).toBe(1);

      // Also verify readPdfReview revokes URLs when getTextContent fails while render succeeds
      createdUrls.length = 0;
      revokedUrls.length = 0;
      mockRenderHandler = async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
      };
      mockTextContentHandler = async (pageNumber: number) => {
        if (pageNumber === 1) {
          await new Promise((resolve) => setTimeout(resolve, 5));
          throw new Error("text-extract-failed");
        }
        return { items: [] };
      };

      await expect(readPdfReview(fakePdf, true)).rejects.toThrow("text-extract-failed");
      expect(createdUrls.length).toBeGreaterThan(0);
      expect(revokedUrls).toEqual(createdUrls);
      expect(mockDestroyCount).toBe(2);
    } finally {
      Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });
});
