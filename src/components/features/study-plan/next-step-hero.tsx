"use client";

import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Clock,
  Flame,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
  ArrowRight,
  Play,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type NextStepType = "misconception" | "gap" | "practice" | "retake_prep" | "micro_lesson" | "review";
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
  isStarting?: boolean;
}

const TYPE_META: Record<NextStepType, { icon: LucideIcon; label: string; gradient: string }> = {
  misconception: { icon: AlertTriangle, label: "Fix misconception", gradient: "from-red-500 to-rose-600" },
  gap: { icon: Target, label: "Fill knowledge gap", gradient: "from-amber-500 to-orange-600" },
  practice: { icon: BookOpen, label: "Practice drill", gradient: "from-blue-500 to-indigo-600" },
  retake_prep: { icon: TrendingUp, label: "Retake prep", gradient: "from-violet-500 to-purple-600" },
  micro_lesson: { icon: Sparkles, label: "Quick lesson", gradient: "from-emerald-500 to-teal-600" },
  review: { icon: Brain, label: "Review", gradient: "from-sky-500 to-blue-600" },
};

export function NextStepHero({ type, title, reason, estimatedMinutes, courseName, urgency, masteryScore, onStart, onSkip, isStarting }: Props) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;

  return (
    <div className={cn("animate-in-up relative overflow-hidden rounded-2xl bg-gradient-to-br", meta.gradient)}>
      {/* Decorative */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden>
        <div className="absolute top-0 right-0 w-72 h-72 bg-white/[0.06] rounded-full -translate-y-1/2 translate-x-1/4" />
        <div className="absolute bottom-0 left-0 w-56 h-56 bg-black/[0.06] rounded-full translate-y-1/3 -translate-x-1/4" />
        <div className="absolute top-1/2 right-1/4 w-32 h-32 bg-white/[0.04] rounded-full" />
      </div>

      <div className="relative px-7 py-8 sm:px-9 sm:py-9">
        {/* Top bar */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm shadow-sm ring-1 ring-white/10">
            <Icon className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/80">
                Your next step · {meta.label}
              </span>
              {urgency === "critical" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 backdrop-blur-sm px-2 py-0.5 text-[10px] font-bold text-white">
                  <Flame className="h-3 w-3" /> Urgent
                </span>
              )}
              {urgency === "important" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white/80">
                  Important
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/40 mt-0.5">{courseName}</p>
          </div>
          {masteryScore !== null && (
            <div className="text-right hidden sm:block">
              <p className="text-3xl font-black text-white leading-none tabular-nums">{Math.round(masteryScore)}%</p>
              <p className="text-[10px] text-white/40 mt-1 font-medium">current mastery</p>
            </div>
          )}
        </div>

        {/* Title */}
        <h2 className="text-2xl sm:text-[28px] font-bold text-white leading-tight mb-3">
          {title}
        </h2>

        {/* Reason */}
        <p className="text-[15px] text-white/70 leading-relaxed max-w-2xl mb-3">
          {reason}
        </p>

        {/* What you'll do — concrete learning outcomes so the student
            knows what's inside before clicking */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mb-7">
          {type === "misconception" && (
            <>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> See where you went wrong</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Practice the correct approach</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Prove mastery with a check</span>
            </>
          )}
          {type === "gap" && (
            <>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Learn the core concept</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Practice with guided questions</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Confirm understanding</span>
            </>
          )}
          {type === "practice" && (
            <>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Mixed practice questions</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Instant feedback + explanations</span>
            </>
          )}
          {type === "retake_prep" && (
            <>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Review weak areas</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Practice retake-style questions</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Check readiness</span>
            </>
          )}
          {(type === "micro_lesson" || type === "review") && (
            <>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Quick concept refresher</span>
              <span className="text-xs text-white/50 flex items-center gap-1"><ArrowRight className="h-3 w-3" /> Knowledge check</span>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            onClick={onStart}
            disabled={isStarting}
            className="bg-white text-gray-900 hover:bg-white/90 font-bold shadow-lg shadow-black/10 rounded-xl gap-2 h-12 px-7 disabled:opacity-80 animate-pulse-subtle"
          >
            {isStarting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Preparing your session…
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Start now
              </>
            )}
          </Button>

          <span className="inline-flex items-center gap-1.5 text-sm text-white/50 font-medium">
            <Clock className="h-3.5 w-3.5" />
            ~{estimatedMinutes} min
          </span>

          {onSkip && (
            <button
              onClick={onSkip}
              className="text-sm text-white/30 hover:text-white/60 transition-colors ml-auto font-medium"
            >
              Skip for now
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
