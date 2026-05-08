"use client";

import { cn } from "@/lib/utils";
import { BookOpen, HelpCircle, Target, Wrench, Trophy , type LucideIcon } from "lucide-react";
import type { SessionPhase } from "@/lib/types/session";

const PHASES: { key: SessionPhase; label: string; icon: LucideIcon }[] = [
  { key: "LEARN", label: "Learn", icon: BookOpen },
  { key: "QUICK_CHECK", label: "Check", icon: HelpCircle },
  { key: "PRACTICE", label: "Practice", icon: Target },
  { key: "REPAIR", label: "Repair", icon: Wrench },
  { key: "MASTERY_CHECK", label: "Master", icon: Trophy },
];

interface PhaseProgressProps {
  phaseProgress: Record<string, "pending" | "active" | "completed" | "skipped">;
}

export function PhaseProgress({ phaseProgress }: PhaseProgressProps) {
  return (
    <div className="flex items-center gap-1">
      {PHASES.map((phase, i) => {
        const status = phaseProgress[phase.key] ?? "pending";
        const Icon = phase.icon;
        return (
          <div key={phase.key} className="flex items-center">
            <div
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold transition-all",
                status === "completed" && "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
                status === "active" && "bg-primary/10 text-primary ring-1 ring-primary/20",
                status === "pending" && "bg-muted text-muted-foreground/50",
                status === "skipped" && "bg-muted text-muted-foreground/30 line-through",
              )}
            >
              <Icon className="h-3 w-3" />
              <span className="hidden sm:inline">{phase.label}</span>
            </div>
            {i < PHASES.length - 1 && (
              <div
                className={cn(
                  "mx-0.5 h-px w-3 sm:w-5",
                  status === "completed" ? "bg-emerald-400" : "bg-border",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
