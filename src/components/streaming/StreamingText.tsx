"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * StreamingText — UX Wave 1 primitive.
 *
 * Renders a string token-by-token with a soft caret cursor, mimicking the
 * Director's reasoning streaming in. Two modes:
 *  - `text` (default): the consumer passes the final string and we
 *    animate the reveal locally on a configurable cadence. Use this when
 *    the data is already loaded but you want the UX of streaming.
 *  - `iterator`: the consumer passes an `AsyncIterable<string>` of token
 *    chunks (e.g. from an SSE source) and we render as they arrive.
 *
 * Honors `prefers-reduced-motion`: under reduced motion we render the
 * full text instantly and skip the caret.
 */

export type StreamingTextProps =
  | {
      mode?: "text";
      text: string;
      /** Milliseconds between characters. Default 14. */
      cps?: number;
      /** Optional onComplete callback. */
      onDone?: () => void;
      className?: string;
      /** Auto-start. Default true. */
      autoStart?: boolean;
      /** Show the caret cursor while streaming. Default true. */
      caret?: boolean;
    }
  | {
      mode: "iterator";
      stream: () => AsyncIterable<string>;
      onDone?: () => void;
      className?: string;
      caret?: boolean;
    };

export function StreamingText(props: StreamingTextProps) {
  const className = cn(
    "whitespace-pre-wrap leading-relaxed text-ink",
    props.className,
  );
  if (props.mode === "iterator") {
    return <IteratorStream {...props} className={className} />;
  }
  return <TextStream {...props} className={className} />;
}

function TextStream({
  text,
  cps = 14,
  onDone,
  className,
  autoStart = true,
  caret = true,
}: Extract<StreamingTextProps, { mode?: "text" }> & { className: string }) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(reduced || !autoStart ? text : "");
  const doneRef = useRef(false);

  useEffect(() => {
    if (reduced) {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone?.();
      }
      return;
    }
    if (!autoStart) return;
    let cancelled = false;
    let i = 0;
    setShown("");
    function step() {
      if (cancelled) return;
      i = Math.min(text.length, i + 1);
      setShown(text.slice(0, i));
      if (i < text.length) {
        const delay = nextDelay(text.charAt(i - 1), cps);
        setTimeout(step, delay);
      } else if (!doneRef.current) {
        doneRef.current = true;
        onDone?.();
      }
    }
    setTimeout(step, cps);
    return () => {
      cancelled = true;
    };
  }, [text, cps, autoStart, reduced, onDone]);

  const isComplete = shown === text;
  return (
    <span className={className}>
      {shown}
      {caret && !isComplete && !reduced && <Caret />}
    </span>
  );
}

function IteratorStream({
  stream,
  onDone,
  className,
  caret = true,
}: Extract<StreamingTextProps, { mode: "iterator" }> & { className: string }) {
  const reduced = usePrefersReducedMotion();
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        for await (const chunk of stream()) {
          if (cancelled) return;
          setText((prev) => prev + chunk);
        }
      } finally {
        if (!cancelled) {
          setDone(true);
          onDone?.();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stream, onDone]);

  return (
    <span className={className}>
      {text}
      {caret && !done && !reduced && <Caret />}
    </span>
  );
}

function Caret() {
  return (
    <span
      aria-hidden
      className="inline-block w-[2px] h-[1em] -mb-[0.15em] ml-[1px] align-middle bg-current opacity-70 animate-caret"
      style={{ borderRadius: 1 }}
    >
      <style>{`
        @keyframes caret-blink { 0%, 60% { opacity: 0.7 } 61%, 100% { opacity: 0 } }
        .animate-caret { animation: caret-blink 1s steps(2, end) infinite; }
      `}</style>
    </span>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const listener = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.("change", listener);
    return () => mq.removeEventListener?.("change", listener);
  }, []);
  return reduced;
}

/**
 * Per-character delay. Slightly longer pause after sentence-ending
 * punctuation to mimic natural cadence; shorter for whitespace.
 */
function nextDelay(char: string, baseCps: number): number {
  const base = 1000 / Math.max(1, baseCps);
  if (/[.!?]/.test(char)) return base * 6;
  if (/[,;:]/.test(char)) return base * 3;
  if (char === " " || char === "\n") return base * 0.6;
  return base;
}
