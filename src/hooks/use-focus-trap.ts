"use client";

import { useEffect, useRef } from "react";

/**
 * UX Wave 6 — Focus trap hook for modals, sheets, and coach marks.
 *
 * When `active` is true, Tab cycles within the container's focusable
 * descendants and Shift-Tab cycles backward. Escape calls onEscape if
 * provided. On activation, focuses the first focusable child (or the
 * container itself if none).
 *
 * On deactivation, returns focus to whatever was focused before the
 * trap engaged. Honors the user's `prefers-reduced-motion` system
 * setting only insofar as we don't animate the focus jump — focus
 * itself is instantaneous regardless.
 */

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  onEscape?: () => void,
) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;

    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;

    function getFocusable(): HTMLElement[] {
      if (!container) return [];
      return Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => !el.hasAttribute("aria-hidden"));
    }

    const focusable = getFocusable();
    if (focusable[0]) {
      focusable[0].focus();
    } else if (container.tabIndex >= 0) {
      container.focus();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (onEscape) {
          e.preventDefault();
          onEscape();
        }
        return;
      }
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement as HTMLElement | null;
      if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [active, onEscape]);

  return ref;
}
