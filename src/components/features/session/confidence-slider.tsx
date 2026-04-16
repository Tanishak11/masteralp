"use client";

import { cn } from "@/lib/utils";

const LEVELS = [
  { value: 1, label: "Guessing", emoji: "🎲" },
  { value: 2, label: "Unsure", emoji: "😕" },
  { value: 3, label: "Maybe", emoji: "🤔" },
  { value: 4, label: "Confident", emoji: "😊" },
  { value: 5, label: "Very Sure", emoji: "🤓" },
];

interface ConfidenceSliderProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export function ConfidenceSlider({ value, onChange, disabled }: ConfidenceSliderProps) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">How confident are you?</p>
      <div className="flex gap-1.5">
        {LEVELS.map((level) => {
          const isSelected = value === level.value;
          return (
            <button
              key={level.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(level.value)}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-[10px] transition-all",
                isSelected
                  ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/40 shadow-sm scale-105"
                  : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:bg-muted/50 opacity-60",
                disabled && "pointer-events-none opacity-50",
              )}
            >
              <span className={cn(isSelected ? "text-lg" : "text-sm")}>{level.emoji}</span>
              <span className="font-medium">{level.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
