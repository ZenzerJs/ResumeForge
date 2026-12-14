import { describe, it, expect, vi, beforeEach } from "vitest";

const renderedPagesSpy: number[] = [];
let getDocumentCallCount = 0;

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: () => {
    getDocumentCallCount += 1;
    return {
      promise: Promise.resolve({
        numPages: 3,
        getPage: async (pageNumber: number) => ({
          getViewport: () => ({ width: 850, height: 1100 }),
          render: () => {
            renderedPagesSpy.push(pageNumber);
            return { promise: Promise.resolve() };
          },
        }),
      }),
      destroy: async () => {},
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
