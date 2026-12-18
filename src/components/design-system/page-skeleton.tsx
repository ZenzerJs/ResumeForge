import React from "react";
import { LoadingRegion } from "./loading-region";
import { LoadingStatus } from "./loading-status";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { EditorWorkspaceSkeleton } from "@/components/editor/editor-workspace-skeleton";
import { WorkspaceAtmosphere } from "@/components/design-system/workspace-atmosphere";
import type { AtmosphereVariant } from "@/components/design-system/app-shell";

export type PageSkeletonVariant =
  | "default"
  | "editor"
  | "tailor"
  | "library"
  | "tracker"
  | "settings"
  | "discover"
  | "outcomes"
  | "practice";

interface PageSkeletonProps {
  variant?: PageSkeletonVariant;
  className?: string;
}

function toAtmosphereVariant(variant: PageSkeletonVariant): AtmosphereVariant {
  switch (variant) {
    case "default":
    case "practice":
      return "quiet";
    case "outcomes":
      return "tracker";
    default:
      return variant;
  }
}

function BannerHeaderSkeleton({
  withAction = true,
  withEyebrow = true,
  withDescription = true,
}: {
  withAction?: boolean;
  withEyebrow?: boolean;
  withDescription?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl surface-raised edge-glow p-4 sm:p-6 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-2 border-l-2 border-primary pl-3 sm:pl-4">
        {withEyebrow ? <Skeleton className="h-4 w-24 rounded-full" /> : null}
        <Skeleton className="h-7 w-56 max-w-full" />
        {withDescription ? <Skeleton className="h-3.5 w-80 max-w-full" /> : null}
      </div>
      {withAction ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5 md:max-w-[50%] md:justify-end xl:max-w-none xl:shrink-0">
          <Skeleton className="h-9 w-28 rounded-md" />
          <Skeleton className="h-9 w-32 rounded-md" />
        </div>
      ) : null}
    </div>
  );
}

function ShellFrame({
  children,
  className,
  variant = "default",
  withCompactActions = false,
}: {
  children: React.ReactNode;
  className?: string;
  variant?: PageSkeletonVariant;
  withCompactActions?: boolean;
}) {
  return (
    <LoadingRegion
      label="Loading page"
      className={cn(
        "relative min-h-dvh overflow-x-hidden bg-rf-bg text-rf-body",
        className
      )}
      data-testid="page-skeleton"
      data-scroll-gutter=""
    >
      {variant !== "editor" ? (
        <WorkspaceAtmosphere variant={toAtmosphereVariant(variant)} />
      ) : null}

      <div className="relative z-10 flex min-h-dvh flex-col">
        {/* Nav bar placeholder aligned with 1024px (lg) TopNav boundary */}
        <div className="fixed inset-x-0 top-0 z-40 h-[calc(4rem+env(safe-area-inset-top))] border-b border-border bg-rf-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div aria-hidden="true" className="ombre-bar pointer-events-none absolute inset-x-0 top-0 h-[2px]" />
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <Skeleton className="h-8 w-8 shrink-0 rounded-[8px]" />
              <Skeleton className="h-5 w-28" />
            </div>
            <div className="hidden flex-1 items-center justify-center gap-4 lg:flex">
              <Skeleton className="h-3.5 w-14 rounded-full" />
              <Skeleton className="h-3.5 w-20 rounded-full" />
              <Skeleton className="h-3.5 w-12 rounded-full" />
              <Skeleton className="h-3.5 w-14 rounded-full" />
              <Skeleton className="h-3.5 w-16 rounded-full" />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Skeleton className="h-11 w-11 rounded-[6px] lg:hidden" />
              {withCompactActions ? (
                <div className="hidden items-center gap-2 lg:flex">
                  <Skeleton className="h-8 w-24 rounded-[6px]" />
                  <Skeleton className="h-8 w-32 rounded-[6px]" />
                </div>
              ) : null}
              <div className="hidden items-center gap-2 lg:flex">
                <Skeleton className="h-8 w-20 rounded-[7px]" />
                <Skeleton className="h-8 w-20 rounded-[7px]" />
              </div>
            </div>
          </div>
          <div aria-hidden="true" className="ombre-divider pointer-events-none absolute inset-x-0 bottom-0 h-px" />
        </div>
        <main
          className={cn(
            "flex-1 pt-[calc(4rem+env(safe-area-inset-top))]",
            variant === "tracker" && "flex min-h-0 flex-col lg:h-dvh lg:overflow-hidden"
          )}
        >
          {withCompactActions ? (
            <div className="lg:hidden flex flex-wrap items-center justify-start gap-2 border-b border-outline/70 glass-bar px-4 py-2 sm:justify-end">
              <Skeleton className="h-11 w-28 rounded-[6px]" />
              <Skeleton className="h-11 w-36 rounded-[6px]" />
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </LoadingRegion>
  );
}

function TailorSkeleton() {
  return (
    <ShellFrame variant="tailor">
      <div className="mx-auto w-full max-w-[1600px] space-y-5 px-4 pt-8 pb-12 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            <Skeleton className="h-11 w-full rounded-md sm:w-48" />
            <Skeleton className="h-11 w-full rounded-md sm:w-44" />
          </div>
        </div>

        {/* Compact job header matching Workstream 2 tailor-workspace.tsx */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl surface-raised edge-glow px-4 py-3.5 sm:px-5">
          <div className="min-w-0 flex items-center gap-3">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-36 rounded-md" />
            <Skeleton className="h-9 w-28 rounded-md" />
            <Skeleton className="h-9 w-28 rounded-md" />
          </div>
        </div>

        {/* Primary tabs + More tools button matching tailor-workspace.tsx */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 glass-bar">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-28 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>

        {/* Default Job-Info 2-col layout (2fr / 1fr) matching tailor-workspace.tsx */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 rounded-xl surface-raised edge-glow p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <Skeleton className="h-6 w-44 max-w-full" />
              <Skeleton className="h-8 w-36 rounded-md" />
            </div>
            <Skeleton className="h-56 w-full rounded-lg" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-7 w-24 rounded-full" />
              <Skeleton className="h-7 w-28 rounded-full" />
              <Skeleton className="h-7 w-20 rounded-full" />
            </div>
          </div>

          <div className="min-w-0 space-y-4 rounded-xl surface-raised edge-glow p-5">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <Skeleton className="h-6 w-36 max-w-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    </ShellFrame>
  );
}

function LibrarySkeleton() {
  return (
    <ShellFrame variant="library">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-8 pb-16 sm:px-6">
        <div className="space-y-6">
          <BannerHeaderSkeleton withAction={false} withEyebrow={false} withDescription={false} />
          <div className="rounded-xl surface-raised p-5">
            <div className="flex flex-col items-center justify-center gap-2 py-3">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-4 w-64 max-w-full" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
          </div>
        </div>

        {/* Tab strip */}
        <div className="flex flex-wrap gap-4 border-b border-hairline pb-2">
          <Skeleton className="h-8 w-20 rounded" />
          <Skeleton className="h-8 w-28 rounded" />
        </div>

        {/* Search input (max-w-md) + filter/status controls */}
        <div className="flex flex-col items-stretch justify-between gap-4 rounded-xl border glass-bar px-4 py-3 sm:flex-row sm:items-center">
          <Skeleton className="h-11 w-full max-w-md rounded-[6px]" />
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <Skeleton className="h-9 flex-1 rounded-[6px] sm:w-36 sm:flex-none" />
            <Skeleton className="h-4 w-14 shrink-0" />
          </div>
        </div>

        {/* Stacked 1-column evidence cards */}
        <div className="grid gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-4 rounded-xl surface-raised edge-glow p-4 sm:p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-52 max-w-full" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </div>
                <Skeleton className="h-7 w-24 shrink-0 rounded-md" />
              </div>
              <div className="space-y-2 pl-0 sm:pl-12">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-11/12" />
                <Skeleton className="h-3 w-3/4" />
              </div>
              <div className="flex flex-wrap gap-1.5 pl-0 sm:pl-12">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </ShellFrame>
  );
}

function DefaultSkeleton() {
  return (
    <ShellFrame variant="default">
      <div className="mx-auto max-w-5xl space-y-6 p-6">
        <BannerHeaderSkeleton />
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-xl surface-raised edge-glow p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-8 w-8 rounded-md" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
              </div>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          ))}
        </div>
      </div>
    </ShellFrame>
  );
}

export function PageSkeleton({ variant = "default", className }: PageSkeletonProps) {
  const body = (() => {
    switch (variant) {
      case "editor":
        return <EditorWorkspaceSkeleton />;
      case "tailor":
        return <TailorSkeleton />;
      case "library":
        return <LibrarySkeleton />;
      case "tracker":
      case "discover":
      case "outcomes":
      case "practice":
      case "settings":
        return <LoadingStatus className="min-h-dvh" />;
      default:
        return <DefaultSkeleton />;
    }
  })();

  if (!className) return body;
  return <div className={className}>{body}</div>;
}
