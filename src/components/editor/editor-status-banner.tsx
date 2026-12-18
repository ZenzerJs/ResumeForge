"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type EditorStatusBannerVariant = "error" | "warning" | "success" | "info";

export interface EditorStatusBannerProps {
  variant: EditorStatusBannerVariant;
  icon?: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

const VARIANT_CLASSES: Record<EditorStatusBannerVariant, string> = {
  error: "bg-status-danger/10 border-status-danger/30 text-status-danger",
  warning: "bg-primary/10 border-primary/30 text-primary",
  success: "bg-status-success/15 border-status-success/35 text-status-success-soft",
  info: "bg-status-info/10 border-status-info/30 text-foreground",
};

/**
 * Shared accessible status banner for EditorWorkspace notifications.
 * - `error` uses `role="alert"` + `aria-live="assertive"` (WCAG 2.2 ARIA19).
 * - `info`, `warning`, and `success` use `role="status"` + `aria-live="polite"` (WCAG 2.2 ARIA22).
 */
export function EditorStatusBanner({
  variant,
  icon,
  children,
  action,
  className,
  "data-testid": testId,
}: EditorStatusBannerProps) {
  const isError = variant === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      aria-atomic="true"
      data-testid={testId}
      className={cn(
        "flex items-center gap-2 px-4 py-1.5 border-b text-xs",
        action && "justify-between",
        VARIANT_CLASSES[variant],
        className
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        {icon && (
          <span aria-hidden="true" className="inline-flex shrink-0 items-center">
            {icon}
          </span>
        )}
        <span>{children}</span>
      </div>
      {action}
    </div>
  );
}
