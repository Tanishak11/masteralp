"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Zap,
  Target,
  BookOpen,
  ArrowRight,
  Clock,
  Trophy,
  AlertTriangle,
} from "lucide-react";

interface NextActionHeroProps {
  type: "misconception" | "gap" | "practice" | "retake_prep" | "micro_lesson" | "review";
  title: string;
  reason: string;
  estimatedMinutes: number;
  courseName: string;
  urgency: "critical" | "important" | "recommended";
  masteryScore: number | null;
  onStart: () => void;
}

const TYPE_CONFIG = {
  misconception: {
    icon: Zap,
    label: "Fix Misconception",
    gradient: "from-red-500/10 via-red-500/5 to-transparent",
    iconBg: "bg-red-100 dark:bg-red-900/50",
    iconColor: "text-red-600 dark:text-red-400",
    border: "border-red-200/50 dark:border-red-800/50",
  },
  gap: {
    icon: Target,
    label: "Fill Knowledge Gap",
    gradient: "from-amber-500/10 via-amber-500/5 to-transparent",
    iconBg: "bg-amber-100 dark:bg-amber-900/50",
    iconColor: "text-amber-600 dark:text-amber-400",
    border: "border-amber-200/50 dark:border-amber-800/50",
  },
  practice: {
    icon: BookOpen,
    label: "Practice & Strengthen",
    gradient: "from-blue-500/10 via-blue-500/5 to-transparent",
    iconBg: "bg-blue-100 dark:bg-blue-900/50",
    iconColor: "text-blue-600 dark:text-blue-400",
    border: "border-blue-200/50 dark:border-blue-800/50",
  },
  retake_prep: {
    icon: Trophy,
    label: "Retake Preparation",
    gradient: "from-violet-500/10 via-violet-500/5 to-transparent",
    iconBg: "bg-violet-100 dark:bg-violet-900/50",
    iconColor: "text-violet-600 dark:text-violet-400",
    border: "border-violet-200/50 dark:border-violet-800/50",
  },
  micro_lesson: {
    icon: Zap,
    label: "Quick Learn",
    gradient: "from-amber-500/10 via-amber-500/5 to-transparent",
    iconBg: "bg-amber-100 dark:bg-amber-900/50",
    iconColor: "text-amber-600 dark:text-amber-400",
    border: "border-amber-200/50 dark:border-amber-800/50",
  },
  review: {
    icon: BookOpen,
    label: "Review",
    gradient: "from-blue-500/10 via-blue-500/5 to-transparent",
    iconBg: "bg-blue-100 dark:bg-blue-900/50",
    iconColor: "text-blue-600 dark:text-blue-400",
    border: "border-blue-200/50 dark:border-blue-800/50",
  },
};

const URGENCY_CONFIG = {
  critical: { label: "Needs attention now", color: "text-red-600 dark:text-red-400", icon: AlertTriangle },
  important: { label: "Important", color: "text-amber-600 dark:text-amber-400", icon: AlertTriangle },
  recommended: { label: "Recommended", color: "text-blue-600 dark:text-blue-400", icon: Target },
};

export function NextActionHero({
  type,
  title,
  reason,
  estimatedMinutes,
  courseName,
  urgency,
  masteryScore,
  onStart,
}: NextActionHeroProps) {
  const config = TYPE_CONFIG[type];
  const urgencyConfig = URGENCY_CONFIG[urgency];
  const Icon = config.icon;

  return (
    <Card className={cn("overflow-hidden", config.border)}>
      <CardContent className={cn("p-0")}>
        <div className={cn("bg-gradient-to-br p-6", config.gradient)}>
          <div className="flex items-start gap-4">
            <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", config.iconBg)}>
              <Icon className={cn("h-6 w-6", config.iconColor)} />
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Start here
                  </span>
                  <span className={cn("flex items-center gap-1 text-xs font-medium", urgencyConfig.color)}>
                    <urgencyConfig.icon className="h-3 w-3" />
                    {urgencyConfig.label}
                  </span>
                </div>
                <h2 className="text-lg font-semibold leading-snug">{title}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{courseName}</p>
              </div>

              <p className="text-sm text-muted-foreground leading-relaxed">{reason}</p>

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    ~{estimatedMinutes} min
                  </span>
                  {masteryScore != null && (
                    <span className="flex items-center gap-1">
                      <Target className="h-3.5 w-3.5" />
                      {Math.round(masteryScore)}% mastery
                    </span>
                  )}
                </div>
                <Button size="sm" onClick={onStart} className="gap-1.5 shrink-0">
                  Start now
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
