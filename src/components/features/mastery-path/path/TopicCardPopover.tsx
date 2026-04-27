"use client";

import {
  ArrowRight,
  Clock,
  Loader2,
  Minus,
  Plus,
  ScrollText,
  SkipForward,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { sendTopicFeedback, type TopicFeedbackAction } from "@/lib/api/topic-actions";
import type { JourneyNodeVM } from "@/lib/services/path-view-model";

interface Props {
  node: JourneyNodeVM;
  courseId: string;
  onExplainWhy: () => void;
}

const NEXT_LABEL: Record<JourneyNodeVM["nextBestAction"], string> = {
  study: "Learn it",
  review: "Quick review",
  practice: "Drill problems",
  unblock_prereq: "Unblock prereq first",
  skip: "Skip for now",
};

/**
 * Renders inside `<Popover>` next to a journey-trail dot. Shows the full
 * topic metadata the agent emitted (mastery, confidence, time, grade impact,
 * exam relevance) plus the structured `reasonRecommended` and the planner's
 * `nextBestAction` for that concept.
 *
 * Five action buttons let the student act directly on the recommendation
 * (Start, Explain Why, Make Easier, Make Harder, Skip). Easier/Harder/Skip
 * write a BEHAVIOR memory entry the planner reads on its next run.
 */
export function TopicCardPopover({ node, courseId, onExplainWhy }: Props) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<TopicFeedbackAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acked, setAcked] = useState<TopicFeedbackAction | null>(null);

  async function run(action: TopicFeedbackAction) {
    if (pendingAction) return;
    setPendingAction(action);
    setError(null);
    setAcked(null);
    const res = await sendTopicFeedback(node.id, node.name, action, courseId);
    if (!res.ok) {
      setError(res.error);
      setPendingAction(null);
      return;
    }
    if (action === "start" && "sessionId" in res) {
      router.push(`/student/courses/${courseId}/mastery-path/session/${res.sessionId}`);
      return;
    }
    setAcked(action);
    setPendingAction(null);
  }

  const grade = Math.round(node.gradeImpactPct);
  const gradeSign = grade > 0 ? "+" : "";
  const gradeTone =
    grade >= 8
      ? "bg-emerald-500/15 text-emerald-300 ring-emerald-300/30"
      : grade >= 3
        ? "bg-amber-500/15 text-amber-300 ring-amber-300/30"
        : grade <= -3
          ? "bg-rose-500/15 text-rose-300 ring-rose-300/30"
          : "bg-foreground/5 text-foreground/70 ring-foreground/15";

  return (
    <PopoverContent
      side="top"
      sideOffset={12}
      className="w-[300px] gap-2.5 p-3"
    >
      <div>
        <h3 className="text-[14px] font-semibold leading-tight text-foreground">
          {node.name}
        </h3>
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
            <div
              className="h-full rounded-full bg-emerald-400/80 transition-all"
              style={{ width: `${Math.max(2, Math.round(node.mastery))}%` }}
            />
          </div>
          <span className="tabular-nums text-[11px] font-semibold text-foreground/80">
            {Math.round(node.mastery)}%
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        <Stat
          icon={<Sparkles className="h-3 w-3" />}
          label="Confidence"
          value={`${Math.round(node.confidencePct)}%`}
        />
        <Stat
          icon={<Clock className="h-3 w-3" />}
          label="Time to master"
          value={`${node.timeToMasterMin.estimated ? "≈" : ""}${node.timeToMasterMin.value} min`}
        />
        <div
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2 py-1.5 ring-1",
            gradeTone,
          )}
        >
          <TrendingUp className="h-3 w-3" />
          <div className="flex flex-col leading-tight">
            <span className="text-[9px] uppercase tracking-[0.12em] opacity-80">
              AlpScore lift
            </span>
            <span className="font-semibold tabular-nums">
              {gradeSign}
              {grade}%
            </span>
          </div>
        </div>
        <Stat
          icon={<ScrollText className="h-3 w-3" />}
          label="Exam relevance"
          value={`${node.examRelevancePct.estimated ? "≈" : ""}${node.examRelevancePct.value}%`}
        />
      </div>

      <p className="text-[12px] leading-snug text-muted-foreground">
        {node.reasonRecommended}
      </p>

      <div className="flex items-center gap-1.5 rounded-md bg-foreground/5 px-2 py-1.5 text-[11px]">
        <span className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
          Next:
        </span>
        <span className="font-medium text-foreground/90">
          {NEXT_LABEL[node.nextBestAction]}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex gap-1.5">
          <Button
            size="sm"
            className="flex-1 gap-1"
            onClick={() => run("start")}
            disabled={!!pendingAction}
          >
            {pendingAction === "start" ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Starting…
              </>
            ) : (
              <>
                Start
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="flex-1 gap-1"
            onClick={onExplainWhy}
            disabled={!!pendingAction}
          >
            <ScrollText className="h-3.5 w-3.5" />
            Explain why
          </Button>
        </div>
        <div className="flex gap-1.5">
          <ActionPill
            icon={<Minus className="h-3 w-3" />}
            label="Easier"
            active={acked === "easier"}
            pending={pendingAction === "easier"}
            disabled={!!pendingAction}
            onClick={() => run("easier")}
          />
          <ActionPill
            icon={<Plus className="h-3 w-3" />}
            label="Harder"
            active={acked === "harder"}
            pending={pendingAction === "harder"}
            disabled={!!pendingAction}
            onClick={() => run("harder")}
          />
          <ActionPill
            icon={<SkipForward className="h-3 w-3" />}
            label="Skip"
            active={acked === "skip"}
            pending={pendingAction === "skip"}
            disabled={!!pendingAction}
            onClick={() => run("skip")}
          />
        </div>
        {acked && (
          <p className="text-[10px] text-emerald-400/90">
            Saved — Atlas will use this on your next plan.
          </p>
        )}
        {error && <p className="text-[10px] text-rose-400">{error}</p>}
      </div>
    </PopoverContent>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-md bg-foreground/5 px-2 py-1.5">
      <span className="text-muted-foreground">{icon}</span>
      <div className="flex flex-col leading-tight">
        <span className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </span>
        <span className="font-semibold tabular-nums text-foreground/90">
          {value}
        </span>
      </div>
    </div>
  );
}

function ActionPill({
  icon,
  label,
  active,
  pending,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  pending: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ring-1 transition-colors",
        active
          ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
          : "bg-foreground/5 text-foreground/80 ring-foreground/10 hover:bg-foreground/10",
        disabled && "opacity-50",
      )}
    >
      {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : icon}
      {label}
    </button>
  );
}
