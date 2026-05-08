"use client";

import { useEffect, useState, useCallback } from "react";

let announceGlobal: ((message: string) => void) | null = null;

/**
 * Announce a message to screen readers via the global live region.
 * Call from anywhere in the app.
 */
export function announce(message: string) {
  if (announceGlobal) {
    announceGlobal(message);
  }
}

/**
 * UX Wave 6 — Celebration-class announcements.
 *
 * Wraps the underlying `announce()` so celebrations land with prefixed
 * voice ("Achievement: ...") and don't get drowned in non-celebratory
 * status updates. SR users hear the same milestones as sighted users.
 */
export function announceCelebration(
  kind: "level-up" | "streak-saved" | "summit",
  detail: string,
) {
  const prefix =
    kind === "level-up"
      ? "Level up"
      : kind === "streak-saved"
        ? "Streak saved"
        : "Summit reached";
  announce(`${prefix}: ${detail}`);
}

export function SRAnnouncerProvider() {
  const [message, setMessage] = useState("");

  const doAnnounce = useCallback((msg: string) => {
    setMessage("");
    requestAnimationFrame(() => setMessage(msg));
  }, []);

  useEffect(() => {
    announceGlobal = doAnnounce;
    return () => {
      announceGlobal = null;
    };
  }, [doAnnounce]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
    >
      {message}
    </div>
  );
}
