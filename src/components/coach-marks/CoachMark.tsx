"use client";

import { useEffect, useState } from "react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import type { CoachMarkDef } from "./registry";

/**
 * UX Wave 6 — Single coach-mark bubble.
 *
 * Linear-style anchored tooltip. Mascot pose on the left, streamed
 * body, two CTAs ("Got it" / "Don't show again"). When the anchor is
 * absent (or the mark is welcome-class), renders a centered card.
 *
 * The provider handles dismissal persistence; this component is pure
 * UI plus the two callback wiring points.
 */

export function CoachMark({
  mark,
  onDismiss,
  onDismissForever,
}: {
  mark: CoachMarkDef;
  onDismiss: () => void;
  onDismissForever: () => void;
}) {
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    placement: "top" | "bottom" | "left" | "right";
  } | null>(null);
  const [centered, setCentered] = useState(!mark.anchor);

  // Reads the DOM anchor's bounding rect — measurement happens after
  // render, the resulting position is intrinsic effect-driven state.
  // This is one of the documented "sync with external system" cases
  // the `set-state-in-effect` rule explicitly allows.
  useEffect(() => {
    if (!mark.anchor) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCentered(true);
      return;
    }
    const anchor = document.querySelector<HTMLElement>(mark.anchor);
    if (!anchor) {
      setCentered(true);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const side = mark.side ?? "bottom";
    let top = 0;
    let left = 0;
    if (side === "bottom") {
      top = rect.bottom + window.scrollY + 12;
      left = rect.left + rect.width / 2 + window.scrollX;
    } else if (side === "top") {
      top = rect.top + window.scrollY - 12;
      left = rect.left + rect.width / 2 + window.scrollX;
    } else if (side === "right") {
      top = rect.top + window.scrollY + rect.height / 2;
      left = rect.right + window.scrollX + 12;
    } else {
      top = rect.top + window.scrollY + rect.height / 2;
      left = rect.left + window.scrollX - 12;
    }
    setPosition({ top, left, placement: side });
    // Soft highlight on the anchor element
    anchor.classList.add("coach-mark-target");
    return () => {
      anchor.classList.remove("coach-mark-target");
    };
  }, [mark.anchor, mark.side]);

  if (centered) {
    return (
      <div className="fixed inset-0 z-[58] flex items-center justify-center bg-ink-strong/20 backdrop-blur-[2px] p-4 animate-in-fade">
        <Body mark={mark} onDismiss={onDismiss} onDismissForever={onDismissForever} />
      </div>
    );
  }
  if (!position) return null;

  // Translate to anchor-relative coordinates with a transform so the
  // bubble centers on its target axis.
  const transform =
    position.placement === "bottom"
      ? "translate(-50%, 0)"
      : position.placement === "top"
        ? "translate(-50%, -100%)"
        : position.placement === "right"
          ? "translate(0, -50%)"
          : "translate(-100%, -50%)";

  return (
    <div
      className="absolute z-[58] animate-in-spring"
      style={{ top: position.top, left: position.left, transform }}
    >
      <Body
        mark={mark}
        onDismiss={onDismiss}
        onDismissForever={onDismissForever}
        anchored
        placement={position.placement}
      />
      <style>{`
        .coach-mark-target {
          outline: 2px solid var(--accent-momentum);
          outline-offset: 4px;
          border-radius: 12px;
          animation: coach-target-pulse 1.6s ease-out infinite;
        }
        @keyframes coach-target-pulse {
          0%, 100% { outline-color: var(--accent-momentum); }
          50%      { outline-color: color-mix(in oklab, var(--accent-momentum) 50%, transparent); }
        }
        @media (prefers-reduced-motion: reduce) {
          .coach-mark-target { animation: none; }
        }
      `}</style>
    </div>
  );
}

function Body({
  mark,
  onDismiss,
  onDismissForever,
  anchored,
  placement,
}: {
  mark: CoachMarkDef;
  onDismiss: () => void;
  onDismissForever: () => void;
  anchored?: boolean;
  placement?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <div
      role="dialog"
      aria-label={mark.title}
      className="relative max-w-sm rounded-pebble bg-surface-elevated shadow-depth-floating border border-border p-5"
    >
      {anchored && placement && <Tail placement={placement} />}
      <div className="flex items-start gap-3">
        <AtlasMascot pose={mark.mascot} size={60} animate />
        <div className="min-w-0">
          <p className="text-base font-bold text-ink-strong mb-1">{mark.title}</p>
          <div className="text-sm text-ink leading-relaxed">
            <StreamingText text={mark.body} />
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-pill bg-progress text-white px-4 py-1.5 text-xs font-semibold shadow-depth-1 hover:opacity-90 transition-opacity"
            >
              Got it
            </button>
            <button
              type="button"
              onClick={onDismissForever}
              className="text-xs text-ink-muted hover:text-ink-strong transition-colors"
            >
              Don&apos;t show again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Tail({ placement }: { placement: "top" | "bottom" | "left" | "right" }) {
  const base =
    "absolute h-3 w-3 rotate-45 bg-surface-elevated border border-border";
  const positionClass =
    placement === "bottom"
      ? "-top-1.5 left-1/2 -translate-x-1/2 border-l border-t border-r-0 border-b-0"
      : placement === "top"
        ? "-bottom-1.5 left-1/2 -translate-x-1/2 border-r border-b border-l-0 border-t-0"
        : placement === "right"
          ? "-left-1.5 top-1/2 -translate-y-1/2 border-l border-b border-r-0 border-t-0"
          : "-right-1.5 top-1/2 -translate-y-1/2 border-r border-t border-l-0 border-b-0";
  return <span className={`${base} ${positionClass}`} aria-hidden />;
}
