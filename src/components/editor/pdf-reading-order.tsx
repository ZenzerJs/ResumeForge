"use client";

import { useEffect, useState } from "react";
import { missingPdfText, readPdfOrder } from "@/lib/export/pdf-reading-order";
import { compileTypstToPdf } from "@/lib/typst/compiler";

export default function PdfReadingOrder({ source, pdf }: { source: string; pdf?: Uint8Array }) {
  const [result, setResult] = useState<{ source: string; pages: string[][]; missing: string[] }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    const timer = window.setTimeout(async () => {
      try {
        const bytes = pdf ?? await compileTypstToPdf(source, { callerId: "reading-order", mode: "live" });
        controller.signal.throwIfAborted();
        const pages = await readPdfOrder(bytes, controller.signal);
        if (!controller.signal.aborted) setResult({ source, pages, missing: missingPdfText(source, pages) });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, pdf ? 0 : 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [source, pdf, attempt]);

  if (failed) return (
    <p role="alert">PDF text unavailable. Check your source.{" "}
      <button className="text-primary underline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
    </p>
  );
  if (result?.source !== source) return <p role="status">Reading PDF text…</p>;
  return (
    <section data-testid="pdf-reading-order" className="w-full max-w-2xl shrink-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-bold">PDF reading order</h3>
      <p className="text-xs leading-relaxed text-text-secondary">
        PDF.js reads text in file order. Columns may interleave and images can omit text.
        This preview cannot predict an ATS score or certify accessibility.
      </p>
      {result.missing.length > 0 && <details open className="border-y border-hairline py-2">
        <summary className="cursor-pointer font-semibold text-primary">Check {result.missing.length} possible omissions</summary>
        <ul className="list-disc pl-5">{result.missing.map(value => <li key={value}>{value}</li>)}</ul>
      </details>}
      {result.pages.map((lines, page) => (
        <div key={page}>
          <h4 className="mb-2 border-b border-hairline pb-2 font-semibold">Page {page + 1}</h4>
          {lines.length ? <ol className="list-decimal space-y-1 pl-8 marker:font-mono marker:text-text-secondary">
            {lines.map((line, index) => <li key={index}>{line}</li>)}
          </ol> : <p role="status">No selectable text found on this page.</p>}
        </div>
      ))}
    </section>
  );
}
