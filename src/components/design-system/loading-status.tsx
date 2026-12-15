import { cn } from "@/lib/utils";
import styles from "./loading-status.module.css";

export function LoadingStatus({ label = "Loading workspace", className }: {
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" className={cn("grid place-items-center py-10", className)}>
      <span className={cn(styles.message, "font-mono text-xs text-text-secondary")}>
        {label}
      </span>
    </div>
  );
}
