"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { applicationIssues } from "@/lib/export/application-checks";
import { measureTypstPageCount, type TypstMeasurement } from "@/lib/typst/compiler";
import { assertLayoutExportReady } from "@/lib/typst/resume-document";
import { Button } from "@/components/ui/button";

export function useApplicationChecks(open: boolean, jobId: string, company: string, source: string, missingProof: string[]) {
  const [letter, setLetter] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const revision = useMemo(() => ({ jobId, source, letter, open, company }), [jobId, source, letter, open, company]);
  const [result, setResult] = useState<{
    revision: typeof revision;
    measurement?: TypstMeasurement;
    error?: string;
    approved?: boolean;
  }>();
  const activeCheck = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setLetter("");
  }, [jobId, open]);
  useLayoutEffect(() => {
    setResult(undefined);
    return () => { activeCheck.current = null; };
  }, [revision]);

  const current = result?.revision === revision ? result : undefined;
  const measurement = current?.measurement;
  const pages = measurement?.pageCount;
  const issues = useMemo(() => applicationIssues({ company, letter, source, missingProof }),
    [company, letter, source, missingProof]);
  const busy = !!current && !current.error && !measurement;
  const approval = current?.approved ? source : null;
  const layoutMeasurement = measurement && { source: measurement.source, pages: measurement.pageCount };
  let blocker = current?.error;
  if (measurement) {
    try {
      assertLayoutExportReady(source, layoutMeasurement, approval);
    } catch (err) {
      blocker = err instanceof Error ? err.message : "Review the layout in Editor.";
    }
  }

  async function check() {
    const attempt = Symbol();
    activeCheck.current = attempt;
    setResult({ revision });
    try {
      const measured = await measureTypstPageCount(source, { callerId: "application-checks", mode: "export" });
      if (attempt !== activeCheck.current) return;
      if (measured.source !== source || !Number.isInteger(measured.pageCount) || measured.pageCount < 1) {
        throw new Error("Invalid measurement");
      }
      setResult({ revision, measurement: measured });
    } catch {
      if (attempt === activeCheck.current) {
        setResult({ revision, error: "Could not compile this résumé. Check the source in Editor and retry." });
      }
    }
  }

  function requireMeasurement() {
    if (!measurement || blocker || (pages === 2 && !approval)) {
      throw new Error(blocker || "Check the current documents and confirm the page count before downloading.");
    }
    return { compiledPdf: measurement.pdf, layoutMeasurement, twoPageApproval: approval };
  }

  const checklist = (
    <section data-testid="application-checks" className="space-y-3 border-y border-hairline py-4 text-sm">
      <h3 className="font-semibold">Application checklist</h3>
      <label className="block">
        Cover letter for this ZIP (optional)
        <textarea id="application-letter" name="application-letter" ref={input} data-testid="application-letter" value={letter}
          onChange={event => setLetter(event.target.value)} rows={3}
          placeholder="Paste the letter you want to include"
          className="mt-2 block w-full rounded-md border border-outline bg-inset p-3 text-foreground" />
      </label>
      <p className="text-xs text-text-secondary">Checked in this browser. Closing this sheet clears the letter. Downloads never mark a job applied.</p>
      {issues.length > 0 && <ul className="space-y-2 text-xs">
        {issues.map((issue, i) => (
          <li key={i}>
            {issue.field === "letter" ? (
              <button type="button" className="mr-1 text-primary underline" onClick={() => {
                const lines = letter.split("\n");
                const index = (issue.line ?? 1) - 1;
                const start = lines.slice(0, index).reduce((n, line) => n + line.length + 1, 0);
                input.current?.focus();
                input.current?.setSelectionRange(start, start + lines[index].length);
              }}>Letter line {issue.line}</button>
            ) : (
              <a className="mr-1 text-primary underline" target="_blank" rel="noopener noreferrer"
                href={issue.field === "resume" ? "/editor" : "/library"}>
                {issue.field === "resume" ? "Résumé line " + issue.line : "Evidence Bank"}
              </a>
            )}
            {issue.message}
          </li>
        ))}
      </ul>}
      <Button type="button" variant="outline" disabled={!source.trim() || busy} onClick={check}>
        {busy ? "Checking…" : "Check documents"}
      </Button>
      <p role="status" className="text-xs text-text-secondary">
        {!source.trim() ? "Add a résumé in Editor to check the page count." : blocker ||
          (pages ? "Compiled " + pages + (pages === 1 ? " page." : " pages.") : busy ? "Compiling résumé…" : "Page count unchecked.")}
      </p>
      {pages === 2 && <label className="flex min-h-11 items-center gap-2">
        <input id="approve-two-pages" name="approve-two-pages" type="checkbox" checked={!!approval} onChange={event => setResult({ ...current, revision, approved: event.target.checked })} />
        Use two pages
      </label>}
    </section>
  );
  return { checklist, revision, letter, requireMeasurement, blocked: !measurement || !!blocker || (pages === 2 && !approval) };
}
