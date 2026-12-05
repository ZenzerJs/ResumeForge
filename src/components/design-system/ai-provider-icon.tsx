"use client";

import React from "react";

const AI_PROVIDER_KEYS = new Set(["openai", "anthropic", "gemini", "google", "groq", "ollama"]);

export function hasAiProviderIcon(name?: string | null): boolean {
  if (!name) return false;
  return AI_PROVIDER_KEYS.has(name.trim().toLowerCase());
}

export function AiProviderIcon({
  name,
  className = "h-3.5 w-3.5 shrink-0",
}: {
  name: string;
  className?: string;
}) {
  const key = name.trim().toLowerCase();
  const label = name.trim();

  if (key === "anthropic") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} role="img" aria-label={label}>
        <path d="M17.3041 3.541h-3.6717l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z" />
      </svg>
    );
  }

  if (key === "gemini" || key === "google") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} role="img" aria-label={label}>
        <path d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" />
      </svg>
    );
  }

  if (key === "ollama") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} role="img" aria-label={label}>
        <circle cx="12" cy="12" r="8" />
        <circle cx="9.5" cy="11" r="1" fill="currentColor" />
        <circle cx="14.5" cy="11" r="1" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} role="img" aria-label={label}>
      <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </svg>
  );
}
