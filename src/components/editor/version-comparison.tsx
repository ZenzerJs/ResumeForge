"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { compareVersions } from "@/lib/editor/compare-versions";
import { contactDifference, correctDraftEmail } from "@/lib/facts/contact-consistency";
import { employmentIssues } from "@/lib/facts/employment-consistency";

type Comparison = {
  baselines: Array<{ id: string; title: string; source: string; updatedAt: string }>;
  citations: Array<{ section: string; after: string; title: string; text: string }>;
};

type Props = { variantId: string; source: string; onCorrect: (source: string) => void };
type Exceptions = { revision: string; keys: string[] };

function ComparisonBody({ variantId, source, onCorrect, exceptions, acknowledge }: Props & {
  exceptions: Exceptions;
  acknowledge: (revision: string, key: string) => void;
}) {
  const endpoint = "/api/variants/" + encodeURIComponent(variantId) + "/comparison";
  const [data, setData] = useState<Comparison>();
  const [selection, setSelection] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [created, setCreated] = useState("");
  const baseline = data?.baselines.find(item => item.id === selection);
  const master = data?.baselines.find(item => item.id === "master");
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const findings = useMemo(() => {
    if (!master) return null;
    return { email: contactDifference(master.source, source), work: employmentIssues(master.source, source) };
  }, [master, source]);
  const revision = master?.updatedAt ?? "";
  const accepted = exceptions.revision === revision ? exceptions.keys : [];

  async function correctEmail() {
    if (!master || checking) return;
    setChecking(true);
    setNotice("");
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const fresh: Comparison = await res.json();
      const verified = fresh.baselines.find(item => item.id === "master");
      if (!verified || verified.updatedAt !== revision || verified.source !== master.source) throw new Error();
      if (!active.current) return;
      const next = correctDraftEmail(verified.source, source);
      if (next) {
        onCorrect(next);
        setNotice("Updated the draft email. The master is unchanged.");
      } else {
        setNotice("Check the contact text and links in Editor before changing this email.");
      }
    } catch {
      if (active.current) setNotice("Could not verify the same master revision. Reopen comparison and review it again.");
    } finally {
      if (active.current) setChecking(false);
    }
  }
  const result = useMemo(() => {
    if (!baseline) return null;
    try { return compareVersions(baseline.source, source); }
    catch { return null; }
  }, [baseline, source]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const payload: Comparison = await res.json();
        if (controller.signal.aborted) return;
        if (!payload.baselines?.length) throw new Error();
        setSelection(payload.baselines[0].id);
        setData(payload);
      } catch {
        if (!controller.signal.aborted) setError("Saved versions unavailable. Check your sign-in and try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [endpoint, attempt]);

  async function restore() {
    if (!baseline || restoring) return;
    setRestoring(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: baseline.id, updatedAt: baseline.updatedAt }),
      });
      if (!res.ok) throw new Error();
      const copy = await res.json();
      if (!copy.id) throw new Error();
      setCreated(copy.id);
    } catch {
      setError("Could not confirm a new draft. Check saved versions before trying again.");
    } finally {
      setRestoring(false);
    }
  }

  if (error) return (
    <div role="alert" className="text-sm">
      {error} <button className="min-h-11 text-primary underline" onClick={() => {
        setError("");
        setData(undefined);
        setAttempt(n => n + 1);
      }}>Retry</button>
    </div>
  );
  if (!data || !baseline) return <p role="status">Loading versions…</p>;

  return (
    <>
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        Baseline
        <select id="version-baseline" name="version-baseline" className="h-11 min-w-0 rounded-md border border-outline bg-inset px-3"
          value={selection} disabled={restoring}
          onChange={event => { setSelection(event.target.value); setCreated(""); }}>
          {data.baselines.map(item => (
            <option key={item.id} value={item.id}>{item.title} · {new Date(item.updatedAt).toLocaleString()}</option>
          ))}
        </select>
      </label>
      <div className="min-h-0 overflow-y-auto overscroll-contain border-y border-hairline py-2 text-sm">
        {notice && <p role="status" className="py-2">{notice}</p>}
        {findings?.email && !accepted.includes("email") && (
          <section className="border-b border-hairline py-3" data-testid="contact-mismatch">
            <h3 className="font-semibold text-primary">Contact email differs from the master</h3>
            <p>Master line {findings.email.master.line} · {findings.email.master.value}</p>
            <p>Draft line {findings.email.draft.line} · {findings.email.draft.value}</p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button className="min-h-11 rounded-md border border-outline px-3" disabled={checking}
                onClick={() => acknowledge(revision, "email")}>Keep draft email</button>
              <button className="min-h-11 px-2 font-semibold text-primary" disabled={checking}
                onClick={correctEmail}>Use master email</button>
            </div>
          </section>
        )}
        {findings?.work.map((issue, index) => accepted.includes(String(index)) ? null : (
          <section key={index} className="border-b border-hairline py-3">
            <h3 className="font-semibold">{issue.severity === "warning" ? "Check dates" : "For review"} · {issue.message}</h3>
            {issue.master && <p>Master · {issue.master}</p>}
            <p>Draft · {issue.draft}</p>
            <button className="min-h-11 text-primary underline" onClick={() => acknowledge(revision, String(index))}>
              Acknowledge for this revision
            </button>
          </section>
        ))}
        {result === null ? <p role="alert">Cannot read this source. Choose another version.</p> :
          !result.length ? <p role="status">No text changes found.</p> :
          result.map((change, index) => {
            const evidence = data.citations.filter(item => item.after === change.after &&
              item.section.toLowerCase() === change.section.toLowerCase());
            return (
              <article key={selection + index} tabIndex={0} aria-label={change.kind + " in " + change.section}
                className="border-b border-hairline p-3 last:border-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <h3 className="font-bold">{change.kind} in {change.section}
                  {change.kind === "Moved" && " · " + change.from + " → " + change.to}
                </h3>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div><span className="block text-xs text-text-secondary">Before</span><p>{change.before ?? "—"}</p></div>
                  <div><span className="block text-xs text-text-secondary">Current draft</span><p>{change.after ?? "—"}</p></div>
                </div>
                {evidence.map((item, i) => (
                  <details key={i} className="mt-2">
                    <summary className="cursor-pointer py-2 font-medium text-primary">Evidence · {item.title}</summary>
                    <p>{item.text}</p>
                  </details>
                ))}
              </article>
            );
          })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {created ? (
          <><span role="status">Separate draft created.</span>
            <a className="py-2 font-semibold text-primary underline" href={"/editor?variantId=" + encodeURIComponent(created)}
              target="_blank" rel="noopener noreferrer">Open new draft</a></>
        ) : (
          <><span className="text-text-secondary">Keeps the original and your current edits.</span>
            <button className="min-h-11 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-60"
              disabled={restoring || result === null} onClick={restore}>
              {restoring ? "Creating draft…" : "Restore as new draft"}
            </button></>
        )}
      </div>
    </>
  );
}

export default function VersionComparison(props: Props) {
  const [exceptions, setExceptions] = useState<Exceptions>({ revision: "", keys: [] });
  const latest = useRef(props.source);
  useEffect(() => {
    latest.current = props.source;
    setExceptions({ revision: "", keys: [] });
  }, [props.source]);
  return (
    <Dialog>
      <DialogTrigger className="min-h-10 rounded-md border border-outline px-3 text-xs font-semibold hover:bg-elevated xl:min-h-7">
        Compare versions
      </DialogTrigger>
      <DialogContent className="flex max-h-[94dvh] w-[96vw] max-w-4xl flex-col overflow-y-auto p-4 [overflow-wrap:anywhere] sm:p-6">
        <div className="pr-7">
          <DialogTitle>Compare versions</DialogTitle>
          <DialogDescription>Compare saved text with your current draft. Formatting and match scores are excluded.</DialogDescription>
        </div>
        <ComparisonBody {...props} exceptions={exceptions}
          onCorrect={next => { if (latest.current === props.source) props.onCorrect(next); }}
          acknowledge={(revision, key) => setExceptions(previous => ({
            revision, keys: [...(previous.revision === revision ? previous.keys : []), key],
          }))} />
      </DialogContent>
    </Dialog>
  );
}
