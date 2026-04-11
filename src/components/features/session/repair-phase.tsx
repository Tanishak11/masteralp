"use client";

import { motion } from "framer-motion";
import { Wrench } from "lucide-react";

interface RepairPhaseProps {
  repairExplanation?: string;
  topicName: string;
}

/**
 * Displays a warm, encouraging preamble before repair questions.
 * The actual repair questions are rendered by QuestionPhase with phase="REPAIR".
 */
export function RepairPreamble({ repairExplanation, topicName }: RepairPhaseProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-2xl px-4 py-6 sm:px-6"
    >
      <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/20 px-6 py-6 text-center space-y-3">
        <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-900/40 mx-auto">
          <Wrench className="h-6 w-6 text-amber-600 dark:text-amber-400" />
        </div>
        <h3 className="text-lg font-bold text-amber-800 dark:text-amber-300">
          Let&apos;s rebuild this
        </h3>
        <p className="text-sm text-amber-700 dark:text-amber-400/90 max-w-md mx-auto">
          {repairExplanation ||
            `Most students find "${topicName}" tricky. Let's slow down and approach it differently.`}
        </p>
        <p className="text-xs text-amber-600/70 dark:text-amber-500/60">
          You&apos;ll get a few simpler questions to rebuild your understanding.
        </p>
      </div>
    </motion.div>
  );
}
