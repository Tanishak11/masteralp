"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Brain, MessageSquare, RotateCcw, ArrowRight, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReflectionData } from "@/lib/types/session";

interface ReflectionPhaseProps {
  topicName: string;
  prompts: string[];
  onSubmit: (data: ReflectionData) => Promise<void>;
  isSubmitting: boolean;
}

export function ReflectionPhase({ topicName, prompts, onSubmit, isSubmitting }: ReflectionPhaseProps) {
  const [hardest, setHardest] = useState("");
  const [nextAction, setNextAction] = useState<"repeat" | "move_on" | null>(null);
  const [teachBack, setTeachBack] = useState("");

  const canSubmit = hardest.trim().length > 0 && nextAction !== null && teachBack.trim().length > 0;

  const handleSubmit = () => {
    if (!canSubmit || !nextAction) return;
    onSubmit({ hardest, nextAction, teachBack });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      {/* Header */}
      <div className="rounded-xl border border-border/40 bg-card p-5 space-y-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10">
            <Brain className="h-5 w-5 text-violet-500" />
          </div>
          <div>
            <h3 className="font-semibold">Reflection</h3>
            <p className="text-sm text-muted-foreground">Solidify what you learned</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Research shows that reflecting on your learning significantly improves retention. Take 30 seconds.
        </p>
      </div>

      {/* Q1: What was hardest? */}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <MessageSquare className="h-4 w-4 text-amber-500" />
          {prompts[0] || "What was the hardest part of this session?"}
        </label>
        <textarea
          value={hardest}
          onChange={(e) => setHardest(e.target.value)}
          placeholder="e.g., I kept confusing the order of operations..."
          rows={2}
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none"
        />
      </div>

      {/* Q2: Repeat or move on? */}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <RotateCcw className="h-4 w-4 text-sky-500" />
          {prompts[1] || "Would you like to repeat this topic or move on?"}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setNextAction("repeat")}
            className={cn(
              "rounded-lg border p-3 text-sm font-medium transition-all text-left",
              nextAction === "repeat"
                ? "border-primary bg-primary/5 text-primary"
                : "border-border hover:border-primary/30 text-muted-foreground"
            )}
          >
            <RotateCcw className="h-4 w-4 mb-1" />
            Practice again
            <p className="text-xs font-normal opacity-70 mt-0.5">I need more reps</p>
          </button>
          <button
            onClick={() => setNextAction("move_on")}
            className={cn(
              "rounded-lg border p-3 text-sm font-medium transition-all text-left",
              nextAction === "move_on"
                ? "border-primary bg-primary/5 text-primary"
                : "border-border hover:border-primary/30 text-muted-foreground"
            )}
          >
            <ArrowRight className="h-4 w-4 mb-1" />
            Move on
            <p className="text-xs font-normal opacity-70 mt-0.5">I feel solid</p>
          </button>
        </div>
      </div>

      {/* Q3: Teach-back */}
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Sparkles className="h-4 w-4 text-emerald-500" />
          {prompts[2] || "How would you explain this concept to a classmate?"}
        </label>
        <textarea
          value={teachBack}
          onChange={(e) => setTeachBack(e.target.value)}
          placeholder={`Explain "${topicName}" in your own words...`}
          rows={3}
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none"
        />
        <p className="text-xs text-muted-foreground">
          Teaching is the best way to learn. MasterAlp will give you feedback on any gaps.
        </p>
      </div>

      {/* Submit */}
      <Button
        onClick={handleSubmit}
        disabled={!canSubmit || isSubmitting}
        className="w-full"
        size="lg"
      >
        {isSubmitting ? (
          <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Evaluating...</>
        ) : (
          <>Complete session <ArrowRight className="h-4 w-4 ml-2" /></>
        )}
      </Button>
    </motion.div>
  );
}
