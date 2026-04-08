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
