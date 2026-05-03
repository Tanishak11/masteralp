"use client";

import { useEffect, useRef } from "react";

/**
 * FocusBeacon — Phase 24 (Pillar 8) client-side focus signal collector.
 *
 * Mounts once at the student layout level. Listens to:
 *   - `visibilitychange` — tab_blur on hidden, tab_focus on visible.
 *     The follow-up event carries `durationMs` for the span the tab
 *     was in the prior state.
 *   - input activity (keydown / mousemove / touchstart / wheel) — tracks
 *     the last interaction timestamp. After IDLE_THRESHOLD_MS of
 *     inactivity, emits idle_start; on resume, emits idle_end with the
 *     observed idle duration.
 *
 * Buffering + transport:
 *   - Events go into a ring buffer (cap MAX_BUFFER) so a long-idle
 *     session doesn't accumulate a 10k-row flush.
 *   - Flushed every FLUSH_INTERVAL_MS via fetch with keepalive, AND
 *     on visibilitychange-hidden / pagehide via sendBeacon (the only
 *     transport reliably delivered after unload).
 *
 * Renders nothing.
 *
 * Privacy: events carry only the timing + tab-state metadata listed
 * above. No DOM contents, no keystrokes. Surfaced to the student in
 * a future "what Atlas notices" preferences panel.
 */

const IDLE_THRESHOLD_MS = 60_000;
const FLUSH_INTERVAL_MS = 30_000;
const MAX_BUFFER = 50;

type FocusEvent = {
  eventType: "tab_blur" | "tab_focus" | "idle_start" | "idle_end";
  durationMs?: number;
  occurredAt: string;
};

export function FocusBeacon() {
  const bufferRef = useRef<FocusEvent[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const lastVisibleAtRef = { current: Date.now() };
    const lastHiddenAtRef = { current: 0 };
    const lastInputAtRef = { current: Date.now() };
    const idleStartedAtRef = { current: 0 };

    function push(event: FocusEvent) {
      const buf = bufferRef.current;
      buf.push(event);
      if (buf.length > MAX_BUFFER) {
        buf.splice(0, buf.length - MAX_BUFFER);
      }
    }

    function flush(viaBeacon: boolean) {
      const events = bufferRef.current;
      if (events.length === 0) return;
      const payload = JSON.stringify({ events });
      bufferRef.current = [];
      try {
        if (viaBeacon && navigator.sendBeacon) {
          const blob = new Blob([payload], { type: "application/json" });
          navigator.sendBeacon("/api/student/focus-event", blob);
          return;
        }
        void fetch("/api/student/focus-event", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {
          // Silent — focus events are nice-to-have.
        });
      } catch {
        // Silent — never break the page on a beacon failure.
      }
    }

    function onVisibility() {
      const now = Date.now();
      if (document.visibilityState === "hidden") {
        const visibleSpan = now - lastVisibleAtRef.current;
        lastHiddenAtRef.current = now;
        push({
          eventType: "tab_blur",
          durationMs: visibleSpan,
          occurredAt: new Date(now).toISOString(),
        });
        flush(true);
      } else {
        const hiddenSpan = lastHiddenAtRef.current
          ? now - lastHiddenAtRef.current
          : undefined;
        lastVisibleAtRef.current = now;
        push({
          eventType: "tab_focus",
          durationMs: hiddenSpan,
          occurredAt: new Date(now).toISOString(),
        });
      }
    }

    function onInput() {
      const now = Date.now();
      if (idleStartedAtRef.current > 0) {
        const idleSpan = now - idleStartedAtRef.current;
        idleStartedAtRef.current = 0;
        push({
          eventType: "idle_end",
          durationMs: idleSpan,
          occurredAt: new Date(now).toISOString(),
        });
      }
      lastInputAtRef.current = now;
    }

    const idleCheckTimer = window.setInterval(() => {
      const now = Date.now();
      if (
        idleStartedAtRef.current === 0 &&
        now - lastInputAtRef.current >= IDLE_THRESHOLD_MS &&
        document.visibilityState === "visible"
      ) {
        idleStartedAtRef.current = lastInputAtRef.current + IDLE_THRESHOLD_MS;
        push({
          eventType: "idle_start",
          occurredAt: new Date(idleStartedAtRef.current).toISOString(),
        });
      }
    }, 5_000);

    const flushTimer = window.setInterval(() => flush(false), FLUSH_INTERVAL_MS);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", () => flush(true));
    window.addEventListener("keydown", onInput, { passive: true });
    window.addEventListener("mousemove", onInput, { passive: true });
    window.addEventListener("touchstart", onInput, { passive: true });
    window.addEventListener("wheel", onInput, { passive: true });

    return () => {
      window.clearInterval(idleCheckTimer);
      window.clearInterval(flushTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onInput);
      window.removeEventListener("mousemove", onInput);
      window.removeEventListener("touchstart", onInput);
      window.removeEventListener("wheel", onInput);
      flush(true);
    };
  }, []);

  return null;
}
