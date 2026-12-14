"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { fetchSessionPayload, leaveWorkspace, SESSION_CHANGED } from "./session-user";

export function WorkspaceBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    function check(refresh: boolean) {
      void fetchSessionPayload(refresh).then(session => {
        if (active) setState(session.error ? "error" : "ready");
      });
    }
    function onStorage(event: StorageEvent) {
      if (event.key === SESSION_CHANGED) leaveWorkspace();
    }
    function onFocus() {
      check(true);
    }
    function onHide(event: PageTransitionEvent) {
      if (event.persisted) document.body.hidden = true;
    }
    function onShow(event: PageTransitionEvent) {
      if (event.persisted) leaveWorkspace();
    }
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(SESSION_CHANGED);
      channel.onmessage = () => leaveWorkspace();
    } catch {
      // Storage events and focus checks work without BroadcastChannel.
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    check(false);
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [attempt]);

  // Public content, including Discover, can render before identity resolves.
  const privateRoute = /^\/(editor|tailor|library|practice|interview|settings|tracker)(\/|$)/.test(pathname)
    && pathname !== "/tracker/feed";
  if (!privateRoute || state === "ready") return children;
  return (
    <main id="main-content" className="mx-auto max-w-lg px-6 py-20 text-on-surface">
      {state === "loading" ? (
        <p role="status" aria-busy="true">Checking your session…</p>
      ) : (
        <>
          <p role="alert">We couldn’t verify your session. Check your connection and try again.</p>
          <button className="mt-4 font-semibold text-primary underline" onClick={() => {
            setState("loading");
            setAttempt(value => value + 1);
          }}>Try again</button>
        </>
      )}
    </main>
  );
}
