"use client";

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
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">How confident are you?</p>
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
