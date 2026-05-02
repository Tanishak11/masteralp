"use client";

import { useEffect, useRef } from "react";

import { useHaptic } from "@/hooks/use-haptic";

/**
 * AtlasComposer — the chat input row.
 *
 * Single-line `<textarea>` that auto-grows up to 6 lines. Enter sends;
 * Shift+Enter inserts newline (Slack convention). The submit button
 * is hidden visually below 12 chars to keep the empty state calm.
 *
 * Haptic on send. Disabled while a request is in flight.
 */
export function AtlasComposer({
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const haptic = useHaptic();

  // Auto-grow up to ~6 lines.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const max = 6 * 24; // ~6 line-heights
    el.style.height = `${Math.min(max, el.scrollHeight)}px`;
  }, [value]);

  function send() {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    haptic("tap");
    onSend();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const showSend = value.trim().length >= 1;

  return (
    <div
      className="
        flex items-end gap-2 rounded-2xl border border-border
        bg-[var(--surface-elevated,white)] px-3 py-2
        focus-within:border-foreground/30
      "
    >
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? "Ask Atlas anything about this class…"}
        disabled={disabled}
        aria-label="Ask Atlas"
        className="
          flex-1 resize-none bg-transparent text-sm leading-relaxed
          text-foreground placeholder:text-muted-foreground/60
          focus:outline-none disabled:opacity-50
        "
      />
      {showSend ? (
        <button
          type="button"
          onClick={send}
          disabled={disabled}
          aria-label="Send"
          className="
            inline-flex h-8 w-8 shrink-0 items-center justify-center
            rounded-full bg-[var(--accent-momentum,#FF9600)]
            text-stone-900 disabled:opacity-50
          "
        >
          ↑
        </button>
      ) : null}
    </div>
  );
}
