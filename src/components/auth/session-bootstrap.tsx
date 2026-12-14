"use client";

import React, { createContext, useContext, useEffect, useRef } from "react";
import {
  getCachedSessionPayload,
  invalidateSessionCache,
  revalidateSessionOnFocus,
  seedDemoConfigCache,
  seedSessionCache,
  type DemoConfig,
  type SessionPayload,
} from "@/components/auth/session-user";
import { clearClientCache } from "@/lib/client-cache";

export interface InitialSessionContextValue {
  initialSession: SessionPayload | null;
  initialDemoConfig: DemoConfig | null;
}

const InitialSessionContext = createContext<InitialSessionContextValue>({
  initialSession: null,
  initialDemoConfig: null,
});

export function useInitialSession(): InitialSessionContextValue {
  return useContext(InitialSessionContext);
}

interface SessionBootstrapProps {
  initialSession: SessionPayload | null;
  initialDemoConfig: DemoConfig;
  children: React.ReactNode;
}

/**
 * Hydrates the client-side session and demo-config caches synchronously from SSR
 * props so workspaces, nav, and banners render ready on first paint without an
 * initial /api/auth/me + /api/demo-config waterfall.
 */
export function SessionBootstrap({
  initialSession,
  initialDemoConfig,
  children,
}: SessionBootstrapProps) {
  const seededRef = useRef<{ session: SessionPayload | null; demoConfig: DemoConfig } | null>(null);
  const selfDispatchingRef = useRef(false);

  if (
    typeof window !== "undefined" &&
    (!seededRef.current ||
      seededRef.current.session !== initialSession ||
      seededRef.current.demoConfig !== initialDemoConfig)
  ) {
    if (initialSession !== null) {
      seedSessionCache(initialSession);
    }
    if (typeof navigator === "undefined" || navigator.webdriver !== true) {
      seedDemoConfigCache(initialDemoConfig);
    }
    seededRef.current = { session: initialSession, demoConfig: initialDemoConfig };
  }

  useEffect(() => {
    const handleSessionUpdated = () => {
      if (selfDispatchingRef.current) return;
      invalidateSessionCache();
      clearClientCache();
    };
    const handleFocus = () => {
      if (document.visibilityState === "hidden") return;
      const previous = getCachedSessionPayload();
      const pending = revalidateSessionOnFocus();
      if (!pending) return;
      void pending.then((next) => {
        if (next.error) return;
        const prevId = previous?.data?.id ?? null;
        const nextId = next.data?.id ?? null;
        const prevGuest = Boolean(previous?.guest);
        const nextGuest = Boolean(next.guest);
        if (prevId !== nextId || prevGuest !== nextGuest) {
          clearClientCache();
          selfDispatchingRef.current = true;
          try {
            window.dispatchEvent(new CustomEvent("resumeforge:session-updated"));
          } finally {
            selfDispatchingRef.current = false;
          }
        }
      });
    };
    window.addEventListener("resumeforge:session-updated", handleSessionUpdated);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("resumeforge:session-updated", handleSessionUpdated);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  return (
    <InitialSessionContext.Provider value={{ initialSession, initialDemoConfig }}>
      {children}
    </InitialSessionContext.Provider>
  );
}
