"use client";

import React, { useEffect, useState } from "react";
import { AsciiWaves } from "@/components/design-system/ascii-waves";

export interface LandingAtmosphereProps {
  paused?: boolean;
  shouldReduceMotion?: boolean;
}

export function LandingAtmosphere({ paused = false, shouldReduceMotion = false }: LandingAtmosphereProps) {
  const [internalReduced, setInternalReduced] = useState(shouldReduceMotion);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setInternalReduced(mq.matches || shouldReduceMotion);
    const onChange = () => setInternalReduced(mq.matches || shouldReduceMotion);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [shouldReduceMotion]);

  const isReduced = shouldReduceMotion || internalReduced;

  return (
    <span
      className="score-waves pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(100%+10rem)] overflow-hidden"
      data-testid="landing-atmosphere"
      aria-hidden="true"
    >
      {isReduced || paused ? (
        <span
          className="absolute inset-0 bg-canvas/60"
          data-testid="atmosphere-static-fallback"
        />
      ) : (
        <span
          className="absolute inset-0 opacity-50"
          style={{
            maskImage:
              "radial-gradient(520px 420px at 26% 42%, rgb(0 0 0 / 0.35), #000 75%)",
            WebkitMaskImage:
              "radial-gradient(520px 420px at 26% 42%, rgb(0 0 0 / 0.35), #000 75%)",
          }}
        >
          <AsciiWaves
            color="#f7bd3f"
            secondaryColor="#ff8b3d"
            contrastColor="#4f8fff"
            troughColor="#9e9287"
            speed={0.45}
            intensity={1}
            noiseScale={1}
            elementSize={14}
            waveTension={0.5}
            waveTwist={0.14}
            hasCursorInteraction={false}
          />
        </span>
      )}

      <span
        className="absolute inset-0 backdrop-blur-[1.5px] bg-canvas/[0.06]"
        data-testid="landing-glass-diffusion"
      />
    </span>
  );
}
