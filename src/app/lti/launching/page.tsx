"use client";

import { useEffect, useState } from "react";
import { Sparkles, Radio, ShieldCheck } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

export const dynamic = "force-dynamic";

/**
 * UX Wave 5 — LMS launch landing.
 *
 * Calm "Launching from your LMS…" state shown for the brief moment
 * the LTI 1.3 handoff completes. Three rotating reassurance lines + a
 * mascot-pose cycle so the screen feels alive even when the JWT
 * exchange is fast.
 *
 * Auto-redirects to /student/dashboard after 8s if no parent override
 * fires (the LTI handler usually navigates first).
 */
const LINES = [
  "Verifying your LMS handoff…",
  "Atlas is matching your course context…",
  "Almost there — preparing your today mission.",
];

const POSES = ["thinking", "encouraging", "celebrating"] as const;

export default function LtiLaunchingPage() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const handle = setInterval(
      () => setStep((s) => Math.min(LINES.length - 1, s + 1)),
      1800,
    );
    const redirect = setTimeout(() => {
      window.location.href = "/student/dashboard";
    }, 8000);
    return () => {
      clearInterval(handle);
      clearTimeout(redirect);
    };
  }, []);

  return (
    <div className="min-h-screen bg-surface-canvas flex items-center justify-center px-4">
      <section className="rounded-pebble border border-border bg-card p-10 shadow-depth-3 max-w-md w-full text-center space-y-5">
        <AtlasMascot
          pose={POSES[Math.min(step, POSES.length - 1)]}
          size={120}
          accessory="graduation-cap"
          animate
        />
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-thinking flex items-center justify-center gap-1.5">
          <Radio className="h-3 w-3 animate-pulse" />
          Launching from your LMS
        </p>
        <h1 className="page-title text-3xl">{LINES[step]}</h1>
        <div className="flex items-center justify-center gap-2 pt-2">
          {LINES.map((_, i) => (
            <span
              key={i}
              className={
                i <= step
                  ? "h-1.5 w-6 rounded-pill bg-progress transition-all"
                  : "h-1.5 w-6 rounded-pill bg-muted transition-all"
              }
            />
          ))}
        </div>
        <p className="pt-3 text-[11px] text-ink-subtle leading-relaxed flex items-center justify-center gap-1.5">
          <ShieldCheck className="h-3 w-3" />
          LTI 1.3 single-use JWT · Atlas never sees your LMS password
        </p>
        <p className="text-[11px] text-ink-subtle">
          <Sparkles className="inline h-3 w-3 mr-1" />
          If this takes more than 10 seconds, refresh the LMS launcher.
        </p>
      </section>
    </div>
  );
}
