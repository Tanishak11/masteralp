"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/**
 * UX Wave 6 — Offline state banner.
 *
 * Listens for browser online/offline events and slides down from the
 * top when navigator.onLine flips. Once the connection returns, fades
 * away after a 1.5s pause so the user gets visual confirmation.
 *
 * Mounted globally in the authenticated layouts.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [recently, setRecently] = useState(false);

  useEffect(() => {
    function update() {
      if (!navigator.onLine) {
        setOffline(true);
        setRecently(false);
      } else if (offline) {
        setOffline(false);
        setRecently(true);
        const t = setTimeout(() => setRecently(false), 1500);
        return () => clearTimeout(t);
      }
    }
    setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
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
