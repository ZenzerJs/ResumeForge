"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

type TabsRootProps = React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>;

/**
 * Shared accessible Tabs primitive backed by Radix UI.
 *
 * Radix generates deterministic, collision-free `id`, `aria-controls`, and
 * `aria-labelledby` attributes via React `useId`, handles automatic tab
 * activation and roving focus (ArrowLeft, ArrowRight, Home, End), and skips
 * disabled tabs.
 */
const Tabs = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Root>,
  TabsRootProps
>(({ activationMode = "automatic", ...props }, ref) => (
  <TabsPrimitive.Root
    ref={ref}
    activationMode={activationMode}
    {...props}
  />
));
Tabs.displayName = "Tabs";

type TabsListProps = React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  TabsListProps
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(className)}
    {...props}
  />
));
TabsList.displayName = "TabsList";

type TabsTriggerProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.Trigger
>;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  TabsTriggerProps
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = "TabsTrigger";

type TabsContentProps = React.ComponentPropsWithoutRef<
  typeof TabsPrimitive.Content
>;

/**
 * Accessible tabpanel host.
 *
 * Radix keeps each inactive `role="tabpanel"` node in the DOM with `hidden`
 * while unmounting inactive child trees (unless `forceMount` is specified), so
 * every tab's `aria-controls` always references an existing element ID.
 * `data-[state=inactive]:hidden` ensures Tailwind display utilities such as
 * `flex` or `grid` never visually expose an inactive panel.
 */
const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  TabsContentProps
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
      "data-[state=inactive]:hidden"
    )}
    {...props}
  />
));
TabsContent.displayName = "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
export type { TabsRootProps as TabsProps, TabsListProps, TabsTriggerProps, TabsContentProps };
