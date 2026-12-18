"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2, RefreshCw, Compass, LayoutList, Send, Bookmark, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";

interface TrackerSubNavProps {
  /** Right-side action (sync / refresh). */
  actions?: React.ReactNode;
}

let lastIndicatorRect: { left: number; width: number } | null = null;

export function TrackerSubNav({ actions }: TrackerSubNavProps) {
  const pathname = usePathname();
  const navListRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(
    () => lastIndicatorRect,
  );
  const [animateIndicator, setAnimateIndicator] = useState(() => lastIndicatorRect !== null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const isFeed = pathname === "/tracker/feed" || pathname.startsWith("/tracker/feed/");
  const isApplied = pathname.startsWith("/tracker/applied");
  const isSaved = pathname.startsWith("/tracker/saved");
  const isOutcomes = pathname.startsWith("/tracker/outcomes");
  const isAll = pathname === "/tracker" || pathname === "/tracker/";

  const updateScrollCue = useCallback(() => {
    const container = navListRef.current;
    if (!container) return;
    setCanScrollRight(container.scrollLeft + container.clientWidth < container.scrollWidth - 2);
  }, []);

  const measureIndicator = useCallback(() => {
    const container = navListRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (!activeEl) return;
    const next = { left: activeEl.offsetLeft, width: activeEl.offsetWidth };
    lastIndicatorRect = next;
    setIndicator(next);
  }, []);

  useEffect(() => {
    const container = navListRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-current="page"]');
    measureIndicator();
    updateScrollCue();
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (!animateIndicator) {
      const id = requestAnimationFrame(() => setAnimateIndicator(true));
      return () => cancelAnimationFrame(id);
    }
  }, [pathname, animateIndicator, measureIndicator, updateScrollCue]);

  useEffect(() => {
    const container = navListRef.current;
    if (!container) return;

    const handleSync = () => {
      measureIndicator();
      updateScrollCue();
    };

    container.addEventListener("scroll", updateScrollCue, { passive: true });
    window.addEventListener("resize", handleSync);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(handleSync);
      observer.observe(container);
      const activeEl = container.querySelector<HTMLElement>('[aria-current="page"]');
      if (activeEl) observer.observe(activeEl);
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(handleSync);
    }

    return () => {
      container.removeEventListener("scroll", updateScrollCue);
      window.removeEventListener("resize", handleSync);
      observer?.disconnect();
    };
  }, [pathname, measureIndicator, updateScrollCue]);


  const linkClass = (active: boolean) =>
    cn(
      "relative flex shrink-0 items-center gap-1.5 whitespace-nowrap min-h-11 text-xs sm:text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
      active ? "text-[#f3be93]" : "text-text-secondary hover:text-foreground",
    );

  return (
    <nav aria-label="Job board" className="jobsSubnav shrink-0 border-b border-hairline">
      <div className="flex min-w-0 items-center gap-3 sm:gap-6">
        <div className="relative min-w-0 flex-1">
          <div
            ref={navListRef}
            className="relative flex min-w-0 items-center gap-3 overflow-x-auto sm:gap-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <span
              aria-hidden="true"
              data-testid="tracker-sub-nav-indicator"
              className={cn(
                "pointer-events-none absolute bottom-0 left-0 h-[2px] bg-[#eab58b] motion-reduce:transition-none",
                animateIndicator ? "transition-[transform,width] duration-200 ease-out" : "",
              )}
              style={
                indicator
                  ? {
                      transform: `translateX(${indicator.left}px)`,
                      width: `${indicator.width}px`,
                      opacity: 1,
                    }
                  : { opacity: 0 }
              }
            />
            <Link
              href="/tracker/feed"
              className={linkClass(isFeed)}
              aria-current={isFeed ? "page" : undefined}
              aria-label="Discover"
              data-testid="tracker-tab-feed"
            >
              <Compass className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Discover</span>
            </Link>
            <Link
              href="/tracker"
              className={linkClass(isAll)}
              aria-current={isAll ? "page" : undefined}
              aria-label="All Applications"
              data-testid="tracker-tab-all"
            >
              <LayoutList className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">All</span>
              <span className="hidden sm:inline">All Applications</span>
            </Link>
            <Link
              href="/tracker/applied"
              className={linkClass(isApplied)}
              aria-current={isApplied ? "page" : undefined}
              data-testid="tracker-tab-applied"
            >
              <Send className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Applied
            </Link>
            <Link
              href="/tracker/saved"
              className={linkClass(isSaved)}
              aria-current={isSaved ? "page" : undefined}
              data-testid="tracker-tab-saved"
            >
              <Bookmark className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Saved
            </Link>
            <Link
              href="/tracker/outcomes"
              className={linkClass(isOutcomes)}
              aria-current={isOutcomes ? "page" : undefined}
              data-testid="tracker-tab-outcomes"
            >
              <BarChart3 className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Outcomes
            </Link>
          </div>
          {canScrollRight ? (
            <div
              aria-hidden="true"
              data-testid="tracker-sub-nav-scroll-fade"
              className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-panel via-panel/85 to-transparent"
            />
          ) : null}
        </div>

        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </nav>
  );
}

export function TrackerRefreshButton({
  onClick,
  isImporting,
  lastSyncAt,
}: {
  onClick: () => void;
  isImporting: boolean;
  lastSyncAt?: string | null;
}) {
  const syncLabel = lastSyncAt
    ? `Last sync ${new Date(lastSyncAt).toLocaleString()}`
    : "No connector sync yet";

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={isImporting}
        aria-haspopup="dialog"
        data-testid="refresh-from-source-btn"
        className="studio-secondary flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-medium text-text-secondary transition hover:bg-elevated hover:text-foreground disabled:opacity-50"
        title={syncLabel}
      >
        {isImporting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span className="sr-only sm:not-sr-only">
          {isImporting ? "Refreshing…" : "Refresh from Source"}
        </span>
      </button>
      {lastSyncAt ? (
        <span
          className="hidden xl:inline text-xs font-normal text-muted-foreground"
          title={syncLabel}
        >
          {new Date(lastSyncAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </span>
      ) : null}
    </div>
  );
}
