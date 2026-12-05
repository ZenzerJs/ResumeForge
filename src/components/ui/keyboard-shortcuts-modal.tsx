"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const KeyboardShortcutsDialog = dynamic(
  () => import("./keyboard-shortcuts-dialog").then((m) => m.KeyboardShortcutsDialog),
  { ssr: false }
);

export function KeyboardShortcutsModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasActivated, setHasActivated] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const captureOpener = () => {
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const isInput =
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        (document.activeElement as HTMLElement)?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && (e.key === "/" || e.key === "?")) {
        e.preventDefault();
        setHasActivated(true);
        setIsOpen((prev) => {
          if (!prev) captureOpener();
          return !prev;
        });
        return;
      }

      if (e.key === "?" && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setHasActivated(true);
        if (!isOpen) captureOpener();
        setIsOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!hasActivated) return null;

  return (
    <KeyboardShortcutsDialog
      open={isOpen}
      onOpenChange={setIsOpen}
      openerRef={openerRef}
    />
  );
}
