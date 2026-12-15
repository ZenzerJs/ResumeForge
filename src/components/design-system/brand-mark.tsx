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
      ? "w-7 h-7"
      : resolvedSize === "lg"
      ? "w-9 h-9"
      : "w-8 h-8";

  const textSizeClass =
    resolvedSize === "sm"
      ? "text-sm"
      : resolvedSize === "lg"
      ? "text-2xl"
      : "text-xl tracking-[-0.04em]";

  return (
    <div className={cn("inline-flex items-center gap-2.5 min-w-0", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "shrink-0 rounded-[8px] flex items-center justify-center select-none overflow-hidden",
          badgeSizeClass
        )}
        style={{
          background: "linear-gradient(145deg, #211b19 0%, #14100f 100%)",
          boxShadow:
            "0 0 0 1px rgb(215 156 116 / 0.38) inset, 0 6px 18px rgb(0 0 0 / 0.45)",
        }}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="rf-copper-clip" x1="8" y1="4" x2="24" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#f7bd3f" />
              <stop offset="100%" stopColor="#d79c74" />
            </linearGradient>
          </defs>
          {/* Back sheet silhouette */}
          <rect
            x="10.5"
            y="8.5"
            width="13.5"
            height="17.5"
            rx="1.8"
            fill="#d79c74"
            fillOpacity="0.22"
          />
          {/* Front warm ivory resume sheet */}
          <rect
            x="8"
            y="6.5"
            width="14"
            height="18"
            rx="1.8"
            fill="#f3ece2"
          />
          {/* Minimalist typeset lines */}
          <rect x="11" y="13.5" width="8" height="1.4" rx="0.7" fill="#2b2320" fillOpacity="0.82" />
          <rect x="11" y="16.8" width="6.2" height="1.2" rx="0.6" fill="#2b2320" fillOpacity="0.45" />
          <rect x="11" y="19.8" width="7.4" height="1.2" rx="0.6" fill="#2b2320" fillOpacity="0.45" />
          {/* Burnished amber-copper paperclip accent on top-left edge */}
          <path
            d="M11.6 10.2V6.3C11.6 5.03 12.63 4 13.9 4C15.17 4 16.2 5.03 16.2 6.3V10.6C16.2 11.43 15.53 12.1 14.7 12.1C13.87 12.1 13.2 11.43 13.2 10.6V7.1"
            stroke="url(#rf-copper-clip)"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </span>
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
