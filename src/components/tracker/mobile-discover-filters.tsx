"use client";

import { useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  CANADIAN_CITIES, CURATED_COMPANIES, MIN_SALARY_OPTIONS, MIN_SCORE_OPTIONS, POSTED_OPTIONS,
  RADIUS_OPTIONS, SOURCES, WORKPLACE_OPTIONS, defaults, type DiscoverFilters,
} from "@/lib/jobs/discover-filters";

const fields = [
  { key: "city", label: "City", options: CANADIAN_CITIES, id: "city" },
  { key: "radiusKm", label: "Distance", options: RADIUS_OPTIONS, id: "radius" },
  { key: "minSalary", label: "Minimum salary", options: MIN_SALARY_OPTIONS, id: "salary" },
  { key: "minScore", label: "Minimum match", options: MIN_SCORE_OPTIONS, id: "match" },
  { key: "postedWithin", label: "Posted within", options: POSTED_OPTIONS, id: "date" },
  { key: "workplace", label: "Workplace", options: WORKPLACE_OPTIONS, id: "workplace" },
  { key: "source", label: "Source", options: SOURCES, id: "source" },
  { key: "company", label: "Company", options: CURATED_COMPANIES.map(c => ({ value: c.query, label: c.label })), id: "company" },
] as const;

type Props = {
  filters: DiscoverFilters;
  commit: (patch: Partial<DiscoverFilters>) => void;
  clear: () => void;
  canClear: boolean;
};

export function MobileDiscoverFilters({ filters, commit, clear, canClear }: Props) {
  const [draft, setDraft] = useState<DiscoverFilters | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const chips = fields.flatMap(({ key, options }) => {
    if (key === "radiusKm" || filters[key] === defaults[key]) return [];
    const label = options.find(o => o.value === filters[key])?.label ?? filters[key];
    const distance = key === "city" ? RADIUS_OPTIONS.find(o => o.value === filters.radiusKm)?.label : null;
    return [{ key, label, distance }];
  });
  const count = chips.length + Number(filters.canadianOnly);

  function remove(patch: Partial<DiscoverFilters>) {
    trigger.current?.focus();
    commit(patch);
  }

  return (
    <>
      <Sheet open={draft !== null} onOpenChange={open => setDraft(open ? filters : null)}>
        <SheetTrigger asChild>
          <button type="button" ref={trigger} data-testid="discover-more-filters-btn"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-hairline bg-rf-elevated px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring">
            <SlidersHorizontal className="size-4 text-primary" aria-hidden /> Filters{count > 0 && " (" + count + ")"}
          </button>
        </SheetTrigger>
        {draft && (
          <SheetContent side="bottom" className="flex max-h-[92dvh] flex-col gap-0 rounded-t-xl p-0 motion-reduce:animate-none">
            <div className="px-4 pb-3 pt-4">
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Apply changes together to update the list.</SheetDescription>
            </div>
            <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto overscroll-contain border-y border-hairline p-4 sm:grid-cols-2">
              {fields.map(({ key, options, label, id }) => {
                if (key === "radiusKm" && draft.city === "ALL") return null;
                return (
                  <label key={key} className="grid min-w-0 gap-1 text-sm font-medium">
                    {label}
                    <select id={"discover-mobile-" + id} name={"discover-mobile-" + id} data-testid={"discover-" + id + "-select"} value={draft[key]}
                      className="h-11 w-full min-w-0 rounded-md border border-hairline bg-inset px-3 text-base text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      onChange={event => setDraft({ ...draft, [key]: event.target.value })}>
                      {key === "company" && !options.some(o => o.value === draft.company) &&
                        <option value={draft.company}>{draft.company}</option>}
                      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                );
              })}
              <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                <input id="discover-canada" name="discover-canada" type="checkbox" data-testid="discover-canadian-toggle" checked={draft.canadianOnly}
                  onChange={event => setDraft({ ...draft, canadianOnly: event.target.checked })} />
                Canada only
              </label>
            </div>
            <div className="flex shrink-0 gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <SheetClose className="min-h-11 flex-1 rounded-md border border-hairline text-sm">Cancel</SheetClose>
              <button type="button" className="min-h-11 flex-1 rounded-md bg-primary text-sm font-semibold text-primary-foreground"
                onClick={() => {
                  commit({ ...draft, q: filters.q, sort: filters.sort, page: filters.page });
                  setDraft(null);
                }}>Apply filters</button>
            </div>
          </SheetContent>
        )}
      </Sheet>
      <span className="sr-only" role="status" aria-atomic="true">{count} active {count === 1 ? "filter" : "filters"}</span>
      {canClear && (
        <div className="col-span-full flex flex-wrap items-center gap-2">
          {chips.map(({ key, label, distance }) => (
            <button key={key} type="button" aria-label={"Remove " + label}
              className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border border-hairline px-2 text-xs"
              onClick={() => remove({ [key]: defaults[key] })}>
              <span className="[overflow-wrap:anywhere]">{label}{distance && " · " + distance}</span>
              <X className="size-4 shrink-0" aria-hidden />
            </button>
          ))}
          {filters.canadianOnly && (
            <button type="button" aria-label="Remove Canada only" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-hairline px-2 text-xs"
              onClick={() => remove({ canadianOnly: false })}>Canada only <X className="size-4" aria-hidden /></button>
          )}
          <button type="button" data-testid="discover-clear-filters-btn" className="min-h-11 px-2 text-xs font-semibold text-primary"
            onClick={() => { trigger.current?.focus(); clear(); }}>Clear filters</button>
        </div>
      )}
    </>
  );
}
