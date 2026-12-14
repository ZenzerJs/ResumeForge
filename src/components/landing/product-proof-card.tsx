"use client";

import { useRef, useState } from "react";
import { Check, FileText, LockKeyhole, RotateCcw, X } from "lucide-react";

const original = "Built backend endpoints for a class project.";
const revision = "Built a Go webhook that uses PostgreSQL transactions to prevent duplicate payments.";

export function ProductProofCard() {
  const [decision, setDecision] = useState<"pending" | "accepted" | "rejected">("pending");
  const acceptButton = useRef<HTMLButtonElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);

  function decide(next: typeof decision) {
    setDecision(next);
    requestAnimationFrame(() => {
      const target = next === "pending" ? acceptButton : resetButton;
      target.current?.focus({ preventScroll: true });
    });
  }

  const pending = decision === "pending";
  const accepted = decision === "accepted";

  return (
    <section
      aria-label="Sample Workspace Layout"
      className="relative isolate mx-auto w-full max-w-xl"
      data-testid="product-proof-card"
    >
      <div className="sample-sheet">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 pb-3 pr-10 text-xs sm:pr-16">
          <span className="inline-flex items-center gap-2 font-mono">
            <FileText className="size-4" aria-hidden />
            <span className="hidden sm:inline">Sample Workspace Layout</span>
            <span className="sm:hidden">Sample resume</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="size-3.5" aria-hidden /> Protected Master
          </span>
        </div>
        <article className="pt-5 sm:pt-7">
          <div className="pr-12">
            <h2 className="font-serif text-4xl font-bold tracking-tight sm:text-5xl">Alex Chen</h2>
            <span aria-hidden="true" className="absolute -top-4 right-3 h-20 w-12 rotate-12 bg-[url('/paperclip.svg')] bg-contain bg-no-repeat sm:right-8 sm:h-24 sm:w-14" />
          </div>
          <p className="mt-1 pr-10 text-sm">Software Engineering Intern</p>
          <h3 className="mb-3 mt-6 border-b border-current pb-1 font-mono text-xs font-semibold uppercase tracking-[0.16em]">Projects</h3>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <strong>Payment processing API</strong>
            <span className="text-xs">Go · PostgreSQL</span>
          </div>
          <ul className="mt-2 list-disc space-y-2 pl-4 text-sm leading-relaxed sm:text-base">
            <li>Wrote integration tests for failed payments and retries.</li>
            <li aria-live="polite">
              <mark className={decision === "rejected" ? "bg-transparent" : "box-decoration-clone rounded-sm bg-[rgb(var(--status-success-paper-bg))] px-1 text-[rgb(var(--status-success-paper))]"}>
                {accepted ? revision : original}
              </mark>
            </li>
          </ul>
        </article>
      </div>
      <div className="sample-note relative p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold" role="status">
            {pending ? "Suggested edit" : accepted ? "Edit accepted" : "Original kept"}
          </h3>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[rgb(var(--status-success-paper))]">
            <Check className="size-4" aria-hidden /> Evidence Bank
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed sm:text-base">
          {pending ? <span className="font-semibold">{revision}</span> : accepted ? "The sample resume now shows the revised bullet. The master stays unchanged." : "The sample resume still shows the original bullet."}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/20 pt-3">
          <span className="text-xs">Source · Payment API project notes</span>
          {pending ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => decide("rejected")} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-black/40 px-3 text-sm font-semibold hover:bg-white/50">
                <X className="size-4" aria-hidden /> Reject
              </button>
              <button type="button" ref={acceptButton} onClick={() => decide("accepted")} className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-canvas px-3 text-sm font-semibold text-white hover:bg-elevated">
                <Check className="size-4" aria-hidden /> Accept
              </button>
            </div>
          ) : (
            <button type="button" ref={resetButton} onClick={() => decide("pending")} className="inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold underline hover:bg-white/50">
              <RotateCcw className="size-4" aria-hidden /> Reset example
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
