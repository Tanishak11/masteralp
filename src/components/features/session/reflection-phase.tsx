"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Brain, MessageSquare, RotateCcw, ArrowRight, Loader2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReflectionData } from "@/lib/types/session";

interface ReflectionPhaseProps {
  topicName: string;
  prompts: string[];
  onSubmit: (data: ReflectionData) => Promise<void>;
  isSubmitting: boolean;
  /** Phase 7 — when provided, the "Score my teach-back" button is enabled. */
  sessionId?: string;
}

type TeachBackScore = {
  mechanismScore: number;
  transferScore: number;
  terminologyScore: number;
  overallScore: number;
  followUpQ: string;
  rationale: string;
  scoredBy: string;
};

export function ReflectionPhase({ topicName, prompts, onSubmit, isSubmitting, sessionId }: ReflectionPhaseProps) {
  const [hardest, setHardest] = useState("");
  const [nextAction, setNextAction] = useState<"repeat" | "move_on" | null>(null);
  const [teachBack, setTeachBack] = useState("");
  const [score, setScore] = useState<TeachBackScore | null>(null);
  const [scoring, setScoring] = useState(false);
  const [followUpA, setFollowUpA] = useState("");
  const [followUpSaved, setFollowUpSaved] = useState(false);

  const canScoreTeachBack =
    !!sessionId && teachBack.trim().length >= 30 && !scoring;

  const handleScoreTeachBack = async () => {
    if (!sessionId || teachBack.trim().length < 30) return;
    setScoring(true);
    try {
      const res = await fetch("/api/mastery-path/teach-back", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId,
          teachBackText: teachBack.trim(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { score: TeachBackScore };
      setScore(j.score);
      setFollowUpSaved(false);
    } catch {
      // Silent fail — user can retry. The existing onSubmit flow still works.
    } finally {
      setScoring(false);
    }
  };

  const handleSubmitFollowUp = async () => {
    if (!sessionId || !score || followUpA.trim().length === 0) return;
    try {
      const res = await fetch("/api/mastery-path/teach-back", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, followUpA: followUpA.trim() }),
      });
      if (res.ok) setFollowUpSaved(true);
    } catch {
      /* swallow */
    }
  };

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

        {/* Phase 7 — score-my-teach-back action */}
        {sessionId && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground">
              {teachBack.trim().length < 30
                ? `${30 - teachBack.trim().length} more chars to enable scoring`
                : "Get instant rubric feedback before submitting"}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!canScoreTeachBack}
              onClick={handleScoreTeachBack}
            >
              {scoring ? (
                <><Loader2 className="size-3.5 animate-spin mr-1.5" /> Scoring…</>
              ) : (
                <><Wand2 className="size-3.5 mr-1.5" /> Score my teach-back</>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Phase 7 — score card + Socratic follow-up */}
      {score && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          data-testid="teachback-score-card"
          className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30"
        >
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-100">
              <Sparkles className="size-4" /> Teach-back rubric
            </h4>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
              {Math.round(score.overallScore * 100)}%
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {([
              ["Mechanism", score.mechanismScore],
              ["Transfer", score.transferScore],
              ["Terminology", score.terminologyScore],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-background/70 p-2 text-center">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {label}
                </div>
                <div className="text-lg font-semibold">
                  {Math.round(value * 100)}
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${Math.round(value * 100)}%` }}
                    aria-hidden
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-emerald-900/80 dark:text-emerald-100/80">
            {score.rationale}
          </p>

          <div className="rounded-lg border border-emerald-200/60 bg-background p-3 dark:border-emerald-900/60">
            <p className="text-sm font-medium">{score.followUpQ}</p>
            <textarea
              value={followUpA}
              onChange={(e) => setFollowUpA(e.target.value)}
              placeholder="Optional — answer in a sentence or two."
              rows={2}
              className="mt-2 w-full resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              {followUpSaved && (
                <span className="text-xs text-emerald-600">Saved.</span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!followUpA.trim() || followUpSaved}
                onClick={handleSubmitFollowUp}
              >
                {followUpSaved ? "Saved" : "Save reply"}
              </Button>
            </div>
          </div>
        </motion.div>
      )}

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
