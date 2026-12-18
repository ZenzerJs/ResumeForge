import React from "react";

export interface LoadingRegionProps
  extends Omit<React.ComponentPropsWithoutRef<"div">, "aria-label"> {
  label: string;
  children?: React.ReactNode;
}

export function LoadingRegion({
  label,
  className,
  children,
  ...rest
}: LoadingRegionProps) {
  return (
    <div {...rest} className={className} aria-busy="true">
      <span role="status" className="sr-only">
        {label}
      </span>
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}
