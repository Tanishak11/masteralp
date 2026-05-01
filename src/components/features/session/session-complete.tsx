"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { SessionPDeltaBar, type ConceptDelta } from "@/components/features/session/SessionPDeltaBar";
import {
  Trophy,
  ArrowRight,
  Flame,
  Zap,
  Target,
  TrendingUp,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionResult } from "@/lib/types/session";
import { useRouter } from "next/navigation";

interface SessionCompleteProps {
  result: SessionResult;
  topicName: string;
}

export function SessionComplete({ result, topicName }: SessionCompleteProps) {
  const router = useRouter();
  const passed = result.masteryCheckPassed ?? result.accuracy >= 70;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="mx-auto max-w-lg px-4 py-8 sm:px-6"
    >
      {/* Hero result */}
      <div className="text-center mb-8 space-y-3">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", delay: 0.2, stiffness: 200 }}
          className={cn(
            "inline-flex h-16 w-16 items-center justify-center rounded-full mx-auto",
            passed
              ? "bg-emerald-50 dark:bg-emerald-950/20"
              : "bg-muted",
          )}
        >
          {passed ? (
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
          ) : (
            <TrendingUp className="h-8 w-8 text-primary" />
          )}
        </motion.div>

        <h2 className="text-xl font-semibold">
          {passed ? "Strong Understanding" : "Good Progress"}
        </h2>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto">
          {passed
            ? `You've demonstrated strong understanding of "${topicName}". This concept is now mastered.`
            : `You've made progress on "${topicName}". We'll revisit this to strengthen your understanding.`}
        </p>
      </div>

      {/* Mastery bar */}
      <div className="rounded-lg border border-border/40 bg-card p-5 mb-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Mastery</span>
          <span className="font-bold">
            <motion.span
              key="before"
              className="text-muted-foreground"
            >
              {result.masteryBefore}%
            </motion.span>
            <span className="mx-1.5 text-muted-foreground">→</span>
            <motion.span
              key="after"
              initial={{ scale: 1.5, color: "rgb(16, 185, 129)" }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.5 }}
              className={cn(passed ? "text-emerald-600 dark:text-emerald-400" : "text-sky-600 dark:text-sky-400")}
            >
              {result.masteryAfter}%
            </motion.span>
          </span>
        </div>
        <div className="h-3 rounded-full bg-muted overflow-hidden">
          <motion.div
            initial={{ width: `${result.masteryBefore}%` }}
            animate={{ width: `${result.masteryAfter}%` }}
            transition={{ delay: 0.3, duration: 1, ease: "easeOut" }}
            className={cn(
              "h-full rounded-full",
              passed
                ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
                : "bg-gradient-to-r from-sky-400 to-sky-500",
            )}
          />
        </div>
        {result.masteryDelta > 0 && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium text-center">
            +{result.masteryDelta}% improvement
          </p>
        )}
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="rounded-lg border border-border/40 bg-card p-4 text-center">
          <Target className="h-4 w-4 mx-auto mb-1 text-primary" />
          <p className="text-xl font-semibold">{result.accuracy}%</p>
          <p className="text-xs text-muted-foreground">Accuracy</p>
        </div>
        <div className="rounded-lg border border-border/40 bg-card p-4 text-center">
          <Zap className="h-4 w-4 mx-auto mb-1 text-amber-500" />
          <p className="text-xl font-semibold">{result.xpEarned}</p>
          <p className="text-xs text-muted-foreground">XP Earned</p>
        </div>
        <div className="rounded-lg border border-border/40 bg-card p-4 text-center">
          <Flame className="h-4 w-4 mx-auto mb-1 text-orange-500" />
          <p className="text-xl font-semibold">
            {Math.floor((result.timeSpentSeconds ?? 0) / 60)}m
          </p>
          <p className="text-xs text-muted-foreground">Time</p>
        </div>
      </div>

      {/* UX Wave 2 — pKnown delta. Single-row for now (the per-concept
          breakdown is a follow-up that needs a session-engine extension to
          publish per-concept BKT before/after on SessionResult). */}
      {(result.masteryBefore !== undefined || result.masteryAfter !== undefined) && (
        <div className="mb-6">
          <SessionPDeltaBar
            deltas={[
              {
                conceptId: "session-overall",
                conceptName: topicName,
                pKnownBefore: (result.masteryBefore ?? 0) / 100,
                pKnownAfter: (result.masteryAfter ?? 0) / 100,
              } satisfies ConceptDelta,
            ]}
          />
        </div>
      )}

      {/* Phase breakdown */}
      {result.phases.length > 0 && (
        <div className="rounded-xl border bg-card p-4 mb-6">
          <p className="text-xs font-semibold text-muted-foreground mb-3">Phase Breakdown</p>
          <div className="space-y-2">
            {result.phases.map((phase) => (
              <div key={phase.phase} className="flex items-center justify-between text-sm">
                <span className="capitalize text-muted-foreground">
                  {phase.phase.toLowerCase().replace("_", " ")}
                </span>
                <span className="font-medium">
                  {phase.correctCount}/{phase.questionsAsked} correct
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Repair note */}
      {(result.rescueTriggered || result.repairTriggered) && (
        <div className="flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-4 py-3 mb-6">
          <RotateCcw className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800 dark:text-amber-300">
            You identified gaps during this session — that&apos;s actually progress. We&apos;ll target those areas next.
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="space-y-2">
        <Button
          size="lg"
          onClick={() => router.push("/student/mastery-path")}
          className="w-full gap-2 rounded-xl font-semibold"
        >
          Back to Study Plan
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </motion.div>
  );
}
