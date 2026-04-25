"use client";

import { motion } from "framer-motion";
import { ShieldAlert, ArrowLeftRight, Lightbulb, BookOpen } from "lucide-react";
import type { RescueContent } from "@/lib/types/session";

interface RescuePhaseProps {
  content: RescueContent;
  topicName: string;
}

export function RescuePhase({ content, topicName }: RescuePhaseProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Header */}
      <div className="rounded-xl border border-amber-500/20 bg-amber-50/30 dark:bg-amber-950/10 p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <h3 className="font-semibold">Rescue Mode</h3>
            <p className="text-sm text-muted-foreground">Let&apos;s fix this before moving on</p>
          </div>
        </div>
        {content.errorPattern && (
          <div className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 dark:bg-amber-900/30 px-3 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
            Pattern: {content.errorPattern}
          </div>
        )}
      </div>

      {/* Contrast example */}
      {content.contrastExample && (
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <ArrowLeftRight className="h-4 w-4 text-amber-500" />
            Side-by-side comparison
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
            {content.contrastExample}
          </p>
        </div>
      )}

      {/* Misconception explanation */}
      {content.misconceptionExplanation && (
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Lightbulb className="h-4 w-4 text-amber-500" />
            What went wrong
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
            {content.misconceptionExplanation}
          </p>
        </div>
      )}

      {/* Worked example */}
      {content.workedExample && (
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <BookOpen className="h-4 w-4 text-primary" />
            Worked example
          </div>
          <div className="rounded-lg bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-wrap">
            {content.workedExample}
          </div>
        </div>
      )}

      <p className="text-xs text-center text-muted-foreground pt-2">
        Now try a fresh question to lock in the correct approach
      </p>
    </motion.div>
  );
}
