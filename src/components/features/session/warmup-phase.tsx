"use client";

import { motion } from "framer-motion";
import { Brain, Zap } from "lucide-react";

interface WarmupPhaseProps {
  summary: string;
}

export function WarmupPhase({ summary }: WarmupPhaseProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-border/40 bg-card p-5 space-y-4"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10">
          <Brain className="h-5 w-5 text-orange-500" />
        </div>
        <div>
          <h3 className="font-semibold text-lg">Warm-up</h3>
          <p className="text-sm text-muted-foreground">Retrieval before new learning</p>
        </div>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed">
        {summary || "Quick retrieval from older concepts to strengthen fading memories before diving into new material."}
      </p>

      <div className="flex items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
        <Zap className="h-3.5 w-3.5" />
        <span>Retrieval practice strengthens long-term memory</span>
      </div>
    </motion.div>
  );
}
