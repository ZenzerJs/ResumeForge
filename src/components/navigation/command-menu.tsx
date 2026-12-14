"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { workspaceInvalidated } from "@/lib/workspace-storage";
import { searchCommands, type Command, type LeaveGuard } from "./command-search";

export default function CommandMenu({ pages, guard, signedIn, close, opener }: {
  pages: Command[];
  guard?: LeaveGuard;
  signedIn: boolean;
  close: () => void;
  opener: HTMLElement | null;
}) {
  const router = useRouter();
  const list = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [results, setResults] = useState<Command[]>([]);
  const [status, setStatus] = useState<"loading" | "error" | "idle">("idle");
  const [pending, setPending] = useState<Command>();
  const [failed, setFailed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const term = query.trim().toLowerCase();
  const options = [...pages.filter(page => page.title.toLowerCase().includes(term)), ...results];
  const active = Math.min(selected, options.length - 1);
  const optionId = list + "-" + active;

  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchCommands(query.trim(), signal, signedIn);
        if (signal.aborted) return;
        setResults(items);
        setStatus("idle");
      } catch {
        if (!signal.aborted) setStatus("error");
      }
    }, 160);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, signedIn]);

  useEffect(() => {
    if (pending) cancel.current?.focus();
    else document.getElementById(optionId)?.scrollIntoView({ block: "nearest" });
  }, [optionId, pending]);

  function navigate(command: Command) {
    if (workspaceInvalidated()) return;
    close();
    router.push(command.href);
  }

  function choose(command: Command) {
    if (command.href === window.location.pathname + window.location.search) return close();
    if (guard) setPending(command);
    else navigate(command);
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="top-[min(14dvh,8rem)] max-h-[82dvh] w-[calc(100%-2rem)] max-w-xl translate-y-0 gap-0 overflow-y-auto p-0"
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (opener?.isConnected) opener.focus({ preventScroll: true });
        }}>
        {pending ? (
          <div className="p-6">
            <DialogTitle className="break-words pr-8">Open {pending.title}?</DialogTitle>
            <DialogDescription className="mt-3 text-text-secondary">{guard?.message}</DialogDescription>
            {failed && <p role="alert" className="mt-3 text-sm text-status-danger">Couldn’t save this draft. Copy your edits before leaving.</p>}
            <div className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">
              {guard?.save && <button className="min-h-11 rounded-md bg-primary px-3 text-primary-foreground"
                onClick={() => guard.save?.() ? navigate(pending) : setFailed(true)}>Save draft and continue</button>}
              <button ref={cancel} className="min-h-11 rounded-md border border-outline px-3" onClick={close}>Cancel</button>
              <button className="min-h-11 px-3 text-status-danger" onClick={() => navigate(pending)}>Leave without saving</button>
            </div>
          </div>
        ) : (
          <>
            <DialogTitle className="sr-only">Search workspace</DialogTitle>
            <DialogDescription className="sr-only">Search pages and saved titles. Use arrow keys to move and Enter to open.</DialogDescription>
            <div className="flex items-center gap-2 border-b border-hairline py-2 pl-5 pr-14">
              <Search aria-hidden className="size-5 text-primary" />
              <input id="workspace-search" name="workspace-search" role="combobox" aria-label="Search workspace" aria-expanded="true" aria-autocomplete="list"
                aria-controls={list} aria-activedescendant={active >= 0 ? optionId : undefined}
                className="h-11 w-full min-w-0 rounded-md bg-transparent px-2 text-base placeholder:text-text-secondary"
                placeholder="Search workspace" maxLength={100} autoComplete="off" value={query}
                onChange={event => {
                  const value = event.target.value;
                  setSelected(0);
                  setQuery(value);
                  setResults([]);
                  setStatus(value.trim() ? "loading" : "idle");
                }}
                onKeyDown={event => {
                  if (event.nativeEvent.isComposing || !options.length) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    choose(options[active]);
                  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    setSelected((active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
                  }
                }} />
            </div>
            <div id={list} role="listbox" aria-label="Workspace results" className="max-h-[min(52dvh,26rem)] overflow-y-auto overscroll-contain p-2">
              {options.map((item, index) => (
                <div role="presentation" key={item.href}>
                  {item.group !== options[index - 1]?.group &&
                    <div aria-hidden className="px-3 pb-1 pt-3 text-xs font-semibold text-text-secondary">{item.group}</div>}
                  <div role="option" aria-selected={index === active} id={list + "-" + index}
                    aria-label={[item.title, item.context, item.group].filter(Boolean).join(", ")}
                    onClick={() => choose(item)}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-elevated aria-selected:bg-primary/10 aria-selected:text-primary">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{item.title}</span>
                      {item.context && <span className="block truncate text-xs text-text-secondary">{item.context}</span>}
                    </span>
                    {index === active && <ArrowRight aria-hidden className="size-4" />}
                  </div>
                </div>
              ))}
            </div>
            <p role="status" className="border-t border-hairline px-5 py-3 text-sm text-text-secondary">
              {status === "loading" ? "Searching…" : status === "error" ? "Saved titles unavailable. Clear search to browse pages."
                : !options.length ? "No matches. Try a job title, employer or page name."
                : <><span className="sr-only">{options.length} results. </span>
                    <span className="flex flex-wrap gap-x-4"><span>↑ ↓ Move</span><span>Enter Open</span><span>Esc Close</span></span></>}
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
