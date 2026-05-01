"use client";

import { useState } from "react";
import { DemoGreeting } from "./DemoGreeting";
import { DemoQuestion } from "./DemoQuestion";
import { DemoReflection } from "./DemoReflection";
import { DemoComplete } from "./DemoComplete";
import { DemoAtlasMindOverlay } from "./DemoAtlasMindOverlay";
import { SaveProgressCTA } from "./SaveProgressCTA";

/**
 * UX Wave 8 — /demo state machine.
 *
 * Four phases (greeting → question → reflection → complete). Visitor
 * advances by clicking; no auth, no DB writes. Atlas Mind overlay
 * runs throughout showing fake council deliberation.
 */

type Phase = "greeting" | "question" | "reflection" | "complete";

export function DemoSession() {
  const [phase, setPhase] = useState<Phase>("greeting");

  return (
    <div className="min-h-screen bg-surface-canvas">
      <header className="border-b border-border bg-surface-elevated">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-ink-strong flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-progress animate-pulse" />
            Atlas demo
          </p>
          <div className="flex items-center gap-3 text-xs">
            <PhaseDots phase={phase} />
            <SaveProgressCTA />
          </div>
        </div>
      </header>
      {phase === "greeting" && <DemoGreeting onBegin={() => setPhase("question")} />}
      {phase === "question" && <DemoQuestion onContinue={() => setPhase("reflection")} />}
      {phase === "reflection" && <DemoReflection onContinue={() => setPhase("complete")} />}
      {phase === "complete" && <DemoComplete />}
      <DemoAtlasMindOverlay />
    </div>
  );
}

function PhaseDots({ phase }: { phase: Phase }) {
  const order: Phase[] = ["greeting", "question", "reflection", "complete"];
  const idx = order.indexOf(phase);
  return (
    <ol className="flex items-center gap-1">
      {order.map((p, i) => (
        <li
          key={p}
          className={`h-1.5 rounded-pill transition-all ${
            i <= idx ? "w-6 bg-progress" : "w-1.5 bg-ink-subtle/30"
          }`}
        />
      ))}
    </ol>
  );
}
