"use client";

import { useState } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

const LEVELS = [
  { value: 1, label: "Guessing" },
  { value: 2, label: "Unsure" },
  { value: 3, label: "Maybe" },
  { value: 4, label: "Confident" },
  { value: 5, label: "Very sure" },
];

interface ConfidenceSliderProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export function ConfidenceSlider({ value, onChange, disabled }: ConfidenceSliderProps) {
  // 2026-05 audit P1-15: confidence ratings are MasterAlp's wedge but
  // students saw the slider with no explanation of why we ask. Added a
  // collapsible "why this matters" microcopy that defaults open on the
  // user's first ever question and stays closed afterwards. Persistence
  // is local-only; no backend hit.
  const [showWhy, setShowWhy] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("ma:confidence-why-seen") !== "1";
  });
  const dismissWhy = () => {
    setShowWhy(false);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("ma:confidence-why-seen", "1");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          How confident are you?
        </p>
        <button
          type="button"
          onClick={() => {
            setShowWhy((v) => !v);
            if (showWhy) dismissWhy();
          }}
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <Info className="h-3 w-3" />
          Why this matters
        </button>
      </div>

      {showWhy ? (
        <div className="rounded-md border border-border/60 bg-muted/40 p-2.5 text-[11px] leading-relaxed text-foreground/80">
          <p className="mb-1 font-semibold text-foreground">
            Confident-and-wrong ≠ unsure-and-wrong.
          </p>
          <p>
            Atlas uses your confidence rating to tell a real misconception
            (you were sure, you were wrong) from a careless slip (you
            knew you weren&apos;t sure). The first gets repaired; the
            second gets a quick re-test.
          </p>
          <button
            type="button"
            onClick={dismissWhy}
            className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-primary hover:underline"
          >
            Got it
          </button>
        </div>
      ) : null}

      <div className="flex rounded-lg border border-border/60 bg-muted/30 p-0.5">
        {LEVELS.map((level) => {
          const isSelected = value === level.value;
          return (
            <button
              key={level.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(level.value)}
              className={cn(
                "flex-1 rounded-md px-1.5 py-2 text-xs font-medium transition-all",
                isSelected
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
                disabled && "pointer-events-none opacity-50",
              )}
            >
              {level.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
