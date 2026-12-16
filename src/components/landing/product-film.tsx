"use client";

import { CirclePlay, X } from "lucide-react";
import { useRef, useState } from "react";

const film = "/landing/resumeforge.mp4";

export function ProductFilm() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="inline-flex min-h-11 items-center gap-2 rounded font-mono-data text-mono-data text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <CirclePlay className="size-4" aria-hidden />
        Watch demo · 51s
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="film-heading"
        className="m-auto w-[min(94vw,1120px)] rounded-xl border border-outline bg-panel p-0 text-foreground shadow-2xl backdrop:bg-black/80"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div>
          <header className="flex items-center justify-between gap-2 pl-4 pr-1">
            <h2 id="film-heading" className="font-semibold">ResumeForge in 51 seconds</h2>
            <button type="button" aria-label="Close demo" className="grid size-11 place-items-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => dialog.current?.close()}>
              <X className="size-5" aria-hidden />
            </button>
          </header>
          {open && (
            <video
              aria-label="ResumeForge product demo, silent"
              aria-describedby="film-summary"
              className="aspect-video max-h-[70dvh] w-full bg-black object-contain"
              src={film}
              poster="/landing/resumeforge.webp"
              controls
              playsInline
              muted
              autoPlay
            />
          )}
          <details className="px-4 py-3 text-sm text-text-secondary">
            <summary className="cursor-pointer w-fit">Read the demo summary</summary>
            <div id="film-summary" className="mt-2">
              Alex’s project notes show that caching cut response time from 120 ms to 85 ms.
              ResumeForge blocks an unsupported 35% claim. Alex approves “Cut latency by
              35 ms” and exports a one-page PDF.
            </div>
            <a className="text-primary underline" href={film}>Open the video directly</a>
          </details>
        </div>
      </dialog>
    </>
  );
}
