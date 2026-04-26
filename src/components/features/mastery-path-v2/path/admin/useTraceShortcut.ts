"use client";

import { useEffect } from "react";

/**
 * Wires Cmd+Shift+T (Ctrl+Shift+T on Windows/Linux) to a callback. Only fires
 * when the listener is mounted, so the page that renders <AdminTracePill/>
 * gates this entirely.
 *
 * Browsers reserve Cmd+Shift+T for "reopen closed tab" — but only when no
 * preventDefault() runs first. We call preventDefault when handling, which is
 * a small, scoped UX trade-off the staff users sign up for by holding the
 * shortcut on this page.
 */
export function useTraceShortcut(onTrigger: () => void): void {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod || !e.shiftKey) return;
      if (e.key.toLowerCase() !== "t") return;
      e.preventDefault();
      onTrigger();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTrigger]);
}
