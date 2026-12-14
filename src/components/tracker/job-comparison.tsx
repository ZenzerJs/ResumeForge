"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { checkPosting, comparisonRows, type ComparisonJob, type PostingCheck } from "@/lib/jobs/job-comparison";

function ComparisonColumn({ job, remove }: { job: ComparisonJob; remove: () => void }) {
  const [check, setCheck] = useState<PostingCheck>();
  useEffect(() => {
    const controller = new AbortController();
    void checkPosting(job.id, controller.signal).then(result => {
      if (!controller.signal.aborted) setCheck(result);
    });
    return () => controller.abort();
  }, [job.id]);

  return (
    <article className="grid min-w-0 gap-y-3 border-t border-primary pt-3 [overflow-wrap:anywhere] md:row-span-[7] md:grid-rows-subgrid">
      <header>
        <p className="text-xs text-text-secondary">{job.companyName} · {job.externalId || job.id}</p>
        <h3 className="text-lg font-semibold">{job.title}</h3>
        <button type="button" className="min-h-11 rounded-md text-sm text-primary underline focus-visible:ring-2 focus-visible:ring-primary"
          aria-label={"Remove " + job.title + " " + (job.externalId || job.id) + " from comparison"}
          onClick={remove}>Remove</button>
      </header>
      {Object.entries(comparisonRows(job, check)).map(([label, value]) => (
        <dl key={label} className="border-t border-hairline pt-2 text-sm">
          <dt className="text-xs font-semibold text-text-secondary">{label}</dt>
          <dd aria-live={label === "Listing" ? "polite" : undefined} className="mt-1">{value}</dd>
        </dl>
      ))}
    </article>
  );
}

const columns = ["", "", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-2 lg:grid-cols-4"];

export function JobComparison({ jobs, remove, clear }: {
  jobs: ComparisonJob[];
  remove: (job: ComparisonJob) => void;
  clear: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!jobs.length) return null;
  return (
    <div className="sticky bottom-2 z-30 mx-auto flex max-w-full flex-wrap items-center justify-center gap-x-4 rounded-lg border border-control bg-panel px-3 py-1 text-sm shadow-lg">
      <span aria-live="polite">{jobs.length} of 4 selected</span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger disabled={jobs.length < 2} className="min-h-11 rounded-md bg-primary px-3 font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60">
          Compare roles
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] w-[94vw] max-w-6xl overflow-y-auto p-4 md:p-6">
          <DialogHeader className="pr-7">
            <DialogTitle>Compare roles</DialogTitle>
            <DialogDescription>
              Pay uses the original units. Coverage reflects the selected listings. Removing a role here keeps your saved jobs.
            </DialogDescription>
          </DialogHeader>
          <div className={"grid grid-cols-1 gap-5 " + columns[jobs.length]}>
            {jobs.map(job => <ComparisonColumn key={job.id} job={job} remove={() => {
              if (jobs.length === 2) setOpen(false);
              remove(job);
            }} />)}
          </div>
        </DialogContent>
      </Dialog>
      <button type="button" className="min-h-11 rounded-md underline focus-visible:ring-2 focus-visible:ring-primary" onClick={clear}>
        Clear selection
      </button>
    </div>
  );
}
