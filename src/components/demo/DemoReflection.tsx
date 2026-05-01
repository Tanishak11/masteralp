"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { DEMO_REFLECTION_PROMPT } from "@/lib/demo/fixtures";

/**
 * UX Wave 8 — /demo teach-back / reflection phase.
 *
 * Asks the visitor to write 1–2 sentences in their own words. No
 * grading — the textarea is collected only to make the experience
 * feel real. Continue is enabled at any character count above 5
 * (we want some commitment, not a paragraph).
 */
export function DemoReflection({ onContinue }: { onContinue: () => void }) {
  const [text, setText] = useState("");
  const ready = text.trim().length >= 5;

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="flex items-start gap-4 mb-6">
        <AtlasMascot pose="thinking" size={64} animate />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            Teach-back
          </p>
          <h2 className="mt-1 text-xl font-bold text-ink-strong">
            <StreamingText text={DEMO_REFLECTION_PROMPT} />
          </h2>
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="A sentence or two is plenty. The Verifier checks for shape, not length."
        className="w-full min-h-[140px] rounded-pebble border border-border bg-surface-canvas p-4 text-sm text-ink leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-progress"
        autoFocus
      />
      <div className="mt-5 flex items-center justify-between">
        <p className="text-xs text-ink-muted">{text.length} characters</p>
        <Button
          onClick={onContinue}
          disabled={!ready}
          className="rounded-pill bg-progress text-white border-0 shadow-depth-2 hover:opacity-90 disabled:opacity-40"
        >
          See what changed <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
