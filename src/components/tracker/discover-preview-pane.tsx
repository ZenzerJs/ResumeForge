"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { DialogContent } from "@/components/ui/dialog";

const minWidth = 36;
const maxWidth = 72;
const initialWidth = 46;

export function DiscoverPreviewPane({ children, returnTarget }: {
  children: ReactNode;
  returnTarget: () => HTMLElement | null;
}) {
  const [width, setWidth] = useState(initialWidth);
  const resize = (percent: number) => setWidth(Math.max(minWidth, Math.min(maxWidth, Math.round(percent))));

  return (
    <DialogContent
      data-testid="discover-job-preview-dialog"
      style={{ "--preview-width": width + "vw" } as CSSProperties}
      className="flex h-[94dvh] w-[96vw] max-w-2xl flex-col gap-3 overflow-hidden p-4 [overflow-wrap:anywhere] sm:p-6 lg:left-auto lg:right-0 lg:top-0 lg:h-dvh lg:w-[var(--preview-width)] lg:max-w-none lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-l lg:border-hairline lg:pl-8 lg:data-[state=open]:animate-none lg:data-[state=closed]:animate-none"
      onCloseAutoFocus={event => {
        const target = returnTarget();
        if (!target) return;
        event.preventDefault();
        target.focus({ preventScroll: true });
        const bounds = target.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
          target.scrollIntoView({ block: "nearest" });
        }
      }}
    >
      {children}
      <div
        role="separator"
        aria-label="Resize job preview"
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        aria-valuetext={width + "% of window width"}
        tabIndex={0}
        className="group absolute inset-y-0 left-0 hidden w-5 touch-none cursor-col-resize items-center justify-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:flex"
        onPointerDown={event => {
          if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            resize(100 * (1 - event.clientX / window.innerWidth));
          }
        }}
        onKeyDown={event => {
          switch (event.key) {
            case "ArrowLeft": resize(width + 2); break;
            case "ArrowRight": resize(width - 2); break;
            case "Home": resize(minWidth); break;
            case "End": resize(maxWidth); break;
            default: return;
          }
          event.preventDefault();
        }}
      >
        <span className="h-12 w-1 rounded-full bg-muted-foreground group-hover:bg-primary group-focus-visible:bg-primary" />
      </div>
    </DialogContent>
  );
}
