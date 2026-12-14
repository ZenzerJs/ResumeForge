import React from "react";
import { cn } from "@/lib/utils";

export interface BrandMarkProps {
  compact?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  showText?: boolean;
  textClassName?: string;
}

export function BrandMark({
  compact = false,
  size,
  className,
  showText = true,
  textClassName,
}: BrandMarkProps) {
  const resolvedSize = size ?? (compact ? "sm" : "md");

  const badgeSizeClass =
    resolvedSize === "sm"
      ? "w-7 h-7 text-sm"
      : resolvedSize === "lg"
      ? "w-9 h-9 text-xl"
      : "w-8 h-8 text-lg";

  const textSizeClass =
    resolvedSize === "sm"
      ? "text-sm"
      : resolvedSize === "lg"
      ? "text-2xl"
      : "text-xl tracking-[-0.04em]";

  return (
    <div className={cn("inline-flex items-center gap-2.5 min-w-0", className)}>
      <svg aria-hidden="true" viewBox="0 0 36 36" className={cn("shrink-0", badgeSizeClass)}>
        <path fill="rgb(var(--accent-secondary))" d="M2 9 23 3l9 24-21 7a3 3 0 0 1-4-2L1 13a3 3 0 0 1 1-4Z" />
        <path fill="rgb(var(--accent-action))" d="M10 1h14l9 9v19a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3Z" />
        <path fill="rgb(var(--accent-ink))" d="M13 9h7a6 6 0 0 1 3 11l5 6h-5l-5-6h-1v6h-4Zm4 3.5v4h3a2 2 0 0 0 0-4Z" fillRule="evenodd" />
        <path fill="rgb(var(--text-primary))" d="M24 1v7a2 2 0 0 0 2 2h7Z" />
      </svg>
      {showText && (
        <span
          className={cn(
            "truncate font-bold text-foreground",
            textSizeClass,
            textClassName
          )}
        >
          ResumeForge
        </span>
      )}
    </div>
  );
}
