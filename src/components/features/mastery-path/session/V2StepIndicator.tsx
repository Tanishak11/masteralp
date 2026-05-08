"use client";

import { Check } from "lucide-react";
import { useSession } from "@/hooks/use-session";

const STEPS = ["Learn", "Practice", "Repair", "Master Check", "Complete"] as const;
type V2Step = (typeof STEPS)[number];

const PHASE_TO_STEP: Record<string, V2Step> = {
  WARMUP: "Learn",
  TEACH: "Learn",
  LEARN: "Learn",
  GUIDED_PRACTICE: "Practice",
  MIXED_CHALLENGE: "Practice",
  PRACTICE: "Practice",
  QUICK_CHECK: "Practice",
  RESCUE: "Repair",
  REPAIR: "Repair",
  BOSS_CHECK: "Master Check",
  MASTERY_CHECK: "Master Check",
  REFLECTION: "Complete",
  COMPLETE: "Complete",
};

export function V2StepIndicator({ sessionId }: { sessionId: string }) {
  const { data } = useSession(sessionId);
  const currentPhase = data?.currentPhase ?? "WARMUP";
  const activeStep = PHASE_TO_STEP[currentPhase] ?? "Learn";
  const activeIdx = STEPS.indexOf(activeStep);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card/60 px-4 py-3 text-xs">
      {STEPS.map((step, i) => {
        const done = i < activeIdx;
        const active = i === activeIdx;
        return (
          <div key={step} className="flex items-center gap-2">
            <div
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ${
                done
                  ? "bg-emerald-500 text-white"
                  : active
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {done ? <Check className="h-3 w-3" /> : i + 1}
            </div>
            <span
              className={
                active
                  ? "font-medium text-foreground"
                  : done
                    ? "text-muted-foreground"
                    : "text-muted-foreground/60"
              }
            >
              {step}
            </span>
            {i < STEPS.length - 1 && (
              <div className="h-px w-4 bg-border sm:w-6" aria-hidden />
            )}
          </div>
        );
      })}
    </div>
  );
}
