"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type ScrollableRegionTag = "div" | "pre";

type ScrollableRegionAccessibleName =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-label"?: string; "aria-labelledby": string };

export type ScrollableRegionProps = Omit<
  React.HTMLAttributes<HTMLElement>,
  "aria-label" | "aria-labelledby"
> &
  ScrollableRegionAccessibleName & {
    as?: ScrollableRegionTag;
    [dataAttr: `data-${string}`]: string | number | boolean | undefined;
  };

const ScrollableRegion = React.forwardRef<HTMLElement, ScrollableRegionProps>(
  (
    {
      as: Component = "div",
      className,
      tabIndex = 0,
      role = "region",
      ...props
    },
    ref
  ) => {
    const sharedClassName = cn(
      "overflow-y-auto focus-visible:outline focus-visible:outline-2 focus-visible:!outline-offset-[-2px] focus-visible:outline-ring",
      className
    );

    if (Component === "pre") {
      return (
        <pre
          ref={ref as React.Ref<HTMLPreElement>}
          role={role}
          tabIndex={tabIndex}
          className={sharedClassName}
          {...(props as React.HTMLAttributes<HTMLPreElement>)}
        />
      );
    }

    return (
      <div
        ref={ref as React.Ref<HTMLDivElement>}
        role={role}
        tabIndex={tabIndex}
        className={sharedClassName}
        {...(props as React.HTMLAttributes<HTMLDivElement>)}
      />
    );
  }
);

ScrollableRegion.displayName = "ScrollableRegion";

export { ScrollableRegion };
