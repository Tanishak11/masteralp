"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Clock,
  Sparkles,
  Target,
  TrendingUp,
  ArrowRight,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NextStepType =
  | "misconception"
  | "gap"
  | "practice"
  | "retake_prep"
  | "micro_lesson"
  | "review";

type Urgency = "critical" | "important" | "recommended";

interface Props {
  type: NextStepType;
  title: string;
  reason: string;
  estimatedMinutes: number;
  courseName: string;
  urgency: Urgency;
  masteryScore: number | null;
  onStart: () => void;
  onSkip?: () => void;
}

const TYPE_META: Record<
  NextStepType,
  { icon: LucideIcon; label: string }
> = {
  misconception: { icon: AlertTriangle, label: "Correct a misconception" },
  gap: { icon: Target, label: "Close a knowledge gap" },
  practice: { icon: BookOpen, label: "Practice and reinforce" },
  retake_prep: { icon: TrendingUp, label: "Prepare for retake" },
  micro_lesson: { icon: Sparkles, label: "Mini lesson" },
  review: { icon: Brain, label: "Review and consolidate" },
};

export function NextStepHero({
  type,
  title,
  reason,
  estimatedMinutes,
  courseName,
  urgency,
  masteryScore,
  onStart,
  onSkip,
}: Props) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;

  return (
    <Card className="relative overflow-hidden py-0">
      {/* subtle accent strip — only signals urgency, not decoration */}
      <div
        className={
          urgency === "critical"
            ? "h-0.5 bg-destructive"
            : urgency === "important"
            ? "h-0.5 bg-warning"
            : "h-0.5 bg-primary/40"
        }
      />

      <div className="px-7 pt-7 pb-6 sm:px-9 sm:pt-9 sm:pb-7">
        {/* eyebrow */}
        <div className="flex items-center gap-2 mb-5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-muted">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Your next step · {meta.label}
          </span>
        </div>

        {/* title — bigger, calmer */}
        <h2 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-balance leading-tight mb-4">
          {title}
        </h2>

        {/* WHY paragraph — the most important text on the page */}
        <p className="text-[15px] leading-relaxed text-foreground/80 max-w-2xl mb-6">
          {reason}
        </p>

        {/* meta row */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-7 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            About {estimatedMinutes} min
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5" />
            {courseName}
          </span>
          {masteryScore !== null && (
            <span className="inline-flex items-center gap-1.5">
              <Target className="h-3.5 w-3.5" />
              Current mastery {Math.round(masteryScore)}%
            </span>
          )}
        </div>

        {/* actions */}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onStart} size="lg" className="gap-2">
            Start now
            <ArrowRight className="h-4 w-4" />
          </Button>
          {onSkip && (
            <Button
              onClick={onSkip}
              variant="ghost"
              size="lg"
              className="text-muted-foreground"
            >
              Save for later
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
