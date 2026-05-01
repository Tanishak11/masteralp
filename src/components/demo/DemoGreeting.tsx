"use client";

import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { DEMO_COURSE } from "@/lib/demo/fixtures";

/**
 * UX Wave 8 — /demo greeting screen.
 *
 * Sets context (CS 47 fake course), introduces the council, and shows
 * a "Begin" button. Mascot waves; one streamed sentence; tells the
 * user the demo is ~3 minutes.
 */
export function DemoGreeting({ onBegin }: { onBegin: () => void }) {
  return (
    <div className="max-w-2xl mx-auto text-center px-4 py-12">
      <AtlasMascot pose="waving" size={120} animate />
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        {DEMO_COURSE.code} · {DEMO_COURSE.professor}
      </p>
      <h1 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight text-ink-strong">
        {DEMO_COURSE.title}
      </h1>
      <div className="mt-4 text-base text-ink leading-relaxed max-w-xl mx-auto">
        <StreamingText
          text={`Hi! I'm Atlas. We're going to play through one short question on ${DEMO_COURSE.topic}, and you'll see how my council picks, checks, and explains the answer. About three minutes.`}
        />
      </div>
      <Button
        onClick={onBegin}
        className="mt-8 rounded-pill bg-progress text-white border-0 shadow-depth-2 px-6 py-3 hover:opacity-90"
      >
        Begin <ArrowRight className="ml-1.5 h-4 w-4" />
      </Button>
      <p className="mt-4 text-xs text-ink-muted">
        Fixture-driven · no login · no real LLM calls
      </p>
    </div>
  );
}
