"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Brain,
  MessageSquare,
  RotateCcw,
  ArrowRight,
  Loader2,
  Sparkles,
  Wand2,
  Coffee,
  History,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReflectionData } from "@/lib/types/session";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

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

type PriorReflection = {
  teachBackPreview: string;
  overallScore: number;
  completedAt: string;
  daysAgo: number;
  matchedOn: "concept" | "topic";
};

/**
 * UX Wave 2 — reflection / teach-back redesigned to §19.7.
 *
 * Warmer surfaces, larger teach-back textarea, oversized mechanism /
 * transfer / terminology meters, mascot reveal in the score panel,
 * and a "Skip — I'm tired today" affordance ("a deliberate kindness"
 * per the master plan).
 */
export function ReflectionPhase({
  topicName,
  prompts,
  onSubmit,
  isSubmitting,
  sessionId,
}: ReflectionPhaseProps) {
  const [hardest, setHardest] = useState("");
  const [nextAction, setNextAction] = useState<"repeat" | "move_on" | null>(null);
  const [teachBack, setTeachBack] = useState("");
  const [score, setScore] = useState<TeachBackScore | null>(null);
  const [scoring, setScoring] = useState(false);
  const [followUpA, setFollowUpA] = useState("");
  const [followUpSaved, setFollowUpSaved] = useState(false);
  const [priorReflection, setPriorReflection] = useState<PriorReflection | null>(
    null,
  );

  useEffect(() => {
    if (!sessionId) return;
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/reflection-history?sessionId=${encodeURIComponent(sessionId)}`,
        );
        if (unmounted || !res.ok) return;
        const j = (await res.json()) as { prior: PriorReflection | null };
        if (unmounted) return;
        setPriorReflection(j.prior);
      } catch {
        // Silent — the memory chip is a nice-to-have.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [sessionId]);

  const canScoreTeachBack =
    !!sessionId && teachBack.trim().length >= 30 && !scoring;

  const handleScoreTeachBack = async () => {
    if (!sessionId || teachBack.trim().length < 30) return;
    setScoring(true);
    try {
      const res = await fetch("/api/mastery-path/teach-back", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, teachBackText: teachBack.trim() }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { score: TeachBackScore };
      setScore(j.score);
      setFollowUpSaved(false);
    } catch {
      /* silent — user can retry */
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
    } catch { /* swallow */ }
  };

  const skipTiredToday = () => {
    if (isSubmitting) return;
    onSubmit({
      hardest: hardest.trim() || "I'm a little tired today.",
      nextAction: "repeat",
      teachBack:
        teachBack.trim() ||
        "(Student opted to skip the teach-back today; come back tomorrow.)",
    });
  };

  const canSubmit =
    hardest.trim().length > 0 && nextAction !== null && teachBack.trim().length > 0;

  const handleSubmit = () => {
    if (!canSubmit || !nextAction) return;
    onSubmit({ hardest, nextAction, teachBack });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto w-full max-w-2xl space-y-5 px-4 py-6 sm:px-6"
    >
      {/* Header */}
      <header className="rounded-pebble border border-border bg-card p-6 sm:p-7 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="encouraging" size={64} accessory="pointer" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Teach it back
          </p>
          <h2 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-strong">
            Solidify what you just learned
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Imagine you're explaining{" "}
            <span className="font-semibold text-ink">{topicName}</span> to a
            friend who's never seen it. The teach-back is the highest-leverage
            30 seconds of your session.
          </p>
        </div>
      </header>

      {/* Q1 — hardest */}
      <Card icon={MessageSquare} tint="momentum" label={prompts[0] || "What was the hardest part?"}>
        <textarea
          value={hardest}
          onChange={(e) => setHardest(e.target.value)}
          placeholder="e.g., I kept confusing the order of operations…"
          rows={2}
          className="w-full resize-none rounded-tile border border-border bg-background px-3 py-2 text-sm placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-momentum/30"
        />
      </Card>

      {/* Q2 — repeat or move on */}
      <Card icon={RotateCcw} tint="thinking" label={prompts[1] || "Repeat or move on?"}>
        <div className="grid grid-cols-2 gap-2">
          <NextActionCard
            label="Practice again"
            sub="I need more reps"
            icon={RotateCcw}
            active={nextAction === "repeat"}
            onClick={() => setNextAction("repeat")}
          />
          <NextActionCard
            label="Move on"
            sub="I feel solid"
            icon={ArrowRight}
            active={nextAction === "move_on"}
            onClick={() => setNextAction("move_on")}
          />
        </div>
      </Card>

      {/* Memory chip — Pillar 8: "you've done this before" */}
      {priorReflection && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-3 rounded-card border border-thinking/30 bg-thinking-soft/40 px-4 py-3"
          data-testid="reflection-prior-memory"
        >
          <History className="mt-0.5 h-4 w-4 shrink-0 text-thinking" aria-hidden />
          <div className="flex-1 text-xs leading-relaxed text-ink">
            <p className="font-semibold">
              You wrote about this{" "}
              {priorReflection.daysAgo === 0
                ? "earlier today"
                : priorReflection.daysAgo === 1
                  ? "yesterday"
                  : `${priorReflection.daysAgo} days ago`}{" "}
              — scored{" "}
              <span className="tabular-nums">
                {Math.round(priorReflection.overallScore * 100)}%
              </span>
              .
            </p>
            <p className="mt-1 italic text-ink-muted">
              &ldquo;{priorReflection.teachBackPreview}&rdquo;
            </p>
            <p className="mt-1 text-[11px] text-ink-subtle">
              See if you can teach it more clearly this time.
            </p>
          </div>
        </motion.div>
      )}

      {/* Q3 — teach-back */}
      <Card icon={Sparkles} tint="progress" label={prompts[2] || "How would you explain this?"}>
        <textarea
          value={teachBack}
          onChange={(e) => setTeachBack(e.target.value)}
          placeholder={`Explain "${topicName}" in your own words…`}
          rows={6}
          className="w-full resize-none rounded-tile border border-border bg-background px-3 py-2 text-base leading-relaxed placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-progress/30"
        />
        <p className="text-[11px] text-ink-muted">
          Teaching is the best way to learn. Atlas will give you rubric
          feedback before you submit.
        </p>

        {sessionId && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-ink-muted">
              {teachBack.trim().length < 30
                ? `${30 - teachBack.trim().length} more chars to enable scoring`
                : "Get instant rubric feedback before submitting"}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canScoreTeachBack}
              onClick={handleScoreTeachBack}
              className="rounded-pill text-[12px] gap-1.5 border-border"
            >
              {scoring ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Scoring…
                </>
              ) : (
                <>
                  <Wand2 className="size-3.5" /> Score my teach-back
                </>
              )}
            </Button>
          </div>
        )}
      </Card>

      {/* Score reveal */}
      {score && (
        <motion.section
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.46, ease: [0.34, 1.56, 0.64, 1] }}
          data-testid="teachback-score-card"
          className="rounded-pebble border border-progress/30 bg-progress-soft p-6 shadow-depth-2 space-y-5"
        >
          <header className="flex items-center gap-3">
            <AtlasMascot
              pose={score.overallScore >= 0.75 ? "celebrating" : "encouraging"}
              size={56}
              animate
            />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-progress-deep">
                Teach-back rubric
              </p>
              <h3 className="text-xl font-bold tracking-tight text-progress-deep">
                {score.overallScore >= 0.85
                  ? "You taught it like a pro 🎉"
                  : score.overallScore >= 0.65
                    ? "You're nearly there"
                    : "Solid first pass — let's tune it"}
              </h3>
            </div>
            <span className="rounded-pill bg-white/70 dark:bg-card px-3 py-1 text-sm font-mono font-bold text-progress-deep shadow-depth-1">
              {Math.round(score.overallScore * 100)}%
            </span>
          </header>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ["Mechanism", score.mechanismScore],
                ["Transfer", score.transferScore],
                ["Terminology", score.terminologyScore],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-card bg-card border border-border p-4 text-center">
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                  {label}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-ink-strong">
                  {Math.round(value * 100)}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-pill bg-muted">
                  <div
                    className="h-full bg-progress"
                    style={{ width: `${Math.round(value * 100)}%` }}
                    aria-hidden
                  />
                </div>
              </div>
            ))}
          </div>

          <p className="text-sm leading-relaxed text-progress-deep/90">
            {score.rationale}
          </p>

          <div className="rounded-card border border-border bg-card p-4 space-y-3">
            <p className="text-sm font-semibold text-ink-strong">
              {score.followUpQ}
            </p>
            <textarea
              value={followUpA}
              onChange={(e) => setFollowUpA(e.target.value)}
              placeholder="Optional — answer in a sentence or two."
              rows={2}
              className="w-full resize-none rounded-tile border border-border bg-background px-3 py-2 text-sm placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-progress/30"
            />
            <div className="flex items-center justify-end gap-2">
              {followUpSaved && (
                <span className="text-xs text-progress-deep font-semibold">
                  ✓ Saved
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!followUpA.trim() || followUpSaved}
                onClick={handleSubmitFollowUp}
                className="rounded-pill"
              >
                {followUpSaved ? "Saved" : "Save reply"}
              </Button>
            </div>
          </div>
        </motion.section>
      )}

      {/* Submit + skip-tired */}
      <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
        <button
          type="button"
          onClick={skipTiredToday}
          disabled={isSubmitting}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted hover:text-momentum-deep transition-colors"
          title="Atlas will note you were tired today (no penalty)."
        >
          <Coffee className="h-3 w-3" />
          Skip — I'm tired today
        </button>

        <Button
          onClick={handleSubmit}
          disabled={!canSubmit || isSubmitting}
          size="lg"
          className="rounded-pill brand-gradient text-white border-0 shadow-depth-2 px-6 gap-2"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Evaluating…
            </>
          ) : (
            <>
              Complete session <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </div>

      <p className="pt-3 text-[11px] text-ink-subtle leading-relaxed flex items-start gap-2">
        <Brain className="h-3 w-3 mt-0.5 shrink-0" />
        Atlas's Coach watches how often you skip the teach-back. Skipping
        once is fine — patterns inform tomorrow's mood + mission. No
        judgment, just signal.
      </p>
    </motion.div>
  );
}

function Card({
  icon: Icon,
  tint,
  label,
  children,
}: {
  icon: typeof MessageSquare;
  tint: "momentum" | "thinking" | "progress" | "summit";
  label: string;
  children: React.ReactNode;
}) {
  const tintCls =
    tint === "momentum"
      ? "bg-momentum-soft text-momentum-deep"
      : tint === "thinking"
        ? "bg-thinking-soft text-thinking"
        : tint === "summit"
          ? "bg-summit-soft text-summit"
          : "bg-progress-soft text-progress-deep";
  return (
    <div className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
      <div className="flex items-center gap-2">
        <span className={cn("flex h-7 w-7 items-center justify-center rounded-pill", tintCls)}>
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
        <p className="text-sm font-semibold text-ink-strong">{label}</p>
      </div>
      {children}
    </div>
  );
}

function NextActionCard({
  label,
  sub,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  sub: string;
  icon: typeof RotateCcw;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-card border p-4 text-left transition-all duration-150 ease-snap",
        active
          ? "border-progress/40 bg-progress-soft text-progress-deep shadow-depth-1"
          : "border-border hover:border-progress/30 hover:bg-progress-soft/40 text-ink",
      )}
    >
      <Icon
        className={cn(
          "h-4 w-4 mb-1.5",
          active ? "text-progress-deep" : "text-ink-muted",
        )}
        strokeWidth={2}
      />
      <p className="text-sm font-semibold">{label}</p>
      <p className="text-xs opacity-70 mt-0.5">{sub}</p>
    </button>
  );
}
