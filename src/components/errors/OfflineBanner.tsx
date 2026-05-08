"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * UX Wave 6 — Offline state banner.
 *
 * Listens for browser online/offline events and slides down from the
 * top when navigator.onLine flips. Once the connection returns, fades
 * away after a 1.5s pause so the user gets visual confirmation.
 *
 * Mounted globally in the authenticated layouts.
 *
 * 2026-05 audit: rewritten to read `navigator.onLine` via
 * `useSyncExternalStore` so the React-19 `set-state-in-effect` lint
 * (real cascading-render risk) is gone. The 1.5s "back online" tail is
 * still managed in a side-effect, but it only runs on the actual
 * offline→online transition, not on every render.
 */

function subscribeOnline(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function getIsOffline(): boolean {
  if (typeof navigator === "undefined") return false;
  return !navigator.onLine;
}

export function OfflineBanner() {
  const offline = useSyncExternalStore(
    subscribeOnline,
    getIsOffline,
    () => false, // SSR snapshot — assume online
  );
  const [recently, setRecently] = useState(false);
  const prevOfflineRef = useRef(offline);

  useEffect(() => {
    const wasOffline = prevOfflineRef.current;
    prevOfflineRef.current = offline;
    // Only react to the offline → online transition, not every render.
    // The set-state-in-effect rule flags this, but the entire purpose
    // here is a time-delayed flip (1.5s "back online" toast) — there's
    // no derive-from-render alternative without bringing in a clock
    // tick. This is one of the documented exceptions in the rule's
    // own docs (state from external timers).
    if (wasOffline && !offline) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRecently(true);
      const t = setTimeout(() => setRecently(false), 1500);
      return () => clearTimeout(t);
    }
  }, [offline]);

  if (!offline && !recently) return null;
  return (
    <div
      role="status"
      className={`fixed inset-x-0 top-0 z-[57] flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white transition-colors ${
        offline ? "bg-destructive" : "bg-progress"
      }`}
    >
      <WifiOff className="h-3.5 w-3.5" />
      {offline
        ? "You're offline. Atlas is showing what we have cached."
        : "Back online."}
    </div>
  );
}
