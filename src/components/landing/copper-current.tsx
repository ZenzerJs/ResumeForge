"use client";

import { useEffect, useRef } from "react";

// Every stroke uses the same local coordinates. Moving the paint by one
// gradient period gives the entire bundle a seamless, downhill current.
const lines = Array.from({ length: 192 }, (_, index) => {
  const distance = index - 32;
  const weight = Math.sin(Math.PI * index / 191) ** 2;
  return (
    <use
      key={index}
      href="#current-curve"
      x={distance}
      y={distance * 5}
      strokeWidth={(1 + 1.35 * weight).toFixed(3)}
      opacity={(0.26 + 0.74 * weight).toFixed(3)}
    />
  );
});

export function CopperCurrent({ paused }: { paused: boolean }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const sync = () => {
      if (paused || reduced.matches || document.hidden || !visible) svg.pauseAnimations();
      else svg.unpauseAnimations();
    };
    sync();
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(svg);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [paused]);

  return (
    <div className="copper-current" aria-hidden="true">
      <svg ref={ref} viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient
            id="current-ink"
            gradientUnits="userSpaceOnUse"
            x1="0" y1="0" x2="500" y2="-310"
            spreadMethod="repeat"
          >
            <stop stopColor="#ff8b3d" stopOpacity=".55" />
            <stop offset=".18" stopColor="#ff8b3d" stopOpacity=".62" />
            <stop offset=".34" stopColor="#ff9d36" />
            <stop offset=".42" stopColor="#ffcf68" />
            <stop offset=".57" stopColor="#f7bd3f" />
            <stop offset=".82" stopColor="#ff8b3d" stopOpacity=".72" />
            <stop offset="1" stopColor="#ff8b3d" stopOpacity=".55" />
            <animateTransform
              attributeName="gradientTransform"
              type="translate"
              from="0 0"
              to="-500 310"
              dur="6s"
              calcMode="linear"
              repeatCount="indefinite"
            />
          </linearGradient>
          <path id="current-curve" d="M-160 790 C160 450 330 840 620 840 S980 580 1080 365 S1360 30 1660 0" />
        </defs>
        <g stroke="url(#current-ink)">{lines}</g>
      </svg>
    </div>
  );
}
