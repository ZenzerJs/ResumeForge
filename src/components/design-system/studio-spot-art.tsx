import React from "react";
import { cn } from "@/lib/utils";

export type StudioSpotArtVariant =
  | "tracker-empty"
  | "tailor-empty"
  | "practice-empty"
  | "auth-studio";

interface StudioSpotArtProps {
  variant: StudioSpotArtVariant;
  size?: number;
  className?: string;
}

/**
 * Lightweight (<5 KB WebP) tactile paper/copper editorial spot illustration
 * with soft radial edge feathering so dark studio margins blend seamlessly.
 */
export function StudioSpotArt({
  variant,
  size = 112,
  className,
}: StudioSpotArtProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/studio/${variant}.webp`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={cn("pointer-events-none select-none shrink-0 object-contain mix-blend-lighten", className)}
      style={{
        width: size,
        height: size,
        maskImage: "radial-gradient(closest-side, #000 65%, transparent 100%)",
        WebkitMaskImage: "radial-gradient(closest-side, #000 65%, transparent 100%)",
      }}
    />
  );
}
