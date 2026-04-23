"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Flame,
  AlertTriangle,
  Dumbbell,
  BookOpen,
  Brain,
  FileText,
  Play,
  Loader2,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useStartSession } from "@/hooks/use-session";
import type { QuickStudySuggestion, SmartMission } from "@/lib/services/study-plan-intelligence";
import { useCourseFilter, ALL_COURSES } from "./course-filter";

type PracticeSubtab = "quiz" | "flashcards" | "problems" | "past";

const SUBTABS: { id: PracticeSubtab; label: string; icon: React.ElementType }[] = [
  { id: "quiz", label: "Practice Quiz", icon: Dumbbell },
  { id: "flashcards", label: "Flashcards", icon: Brain },
  { id: "problems", label: "Problems", icon: Target },
  { id: "past", label: "Past Papers", icon: FileText },
];

function matchesSubtab(type: string | null, t: PracticeSubtab) {
  const typ = (type ?? "").toUpperCase();
  if (t === "quiz") return typ.includes("PRACTICE_DRILL") || typ.includes("BOSS_ROUND");
  if (t === "flashcards") return typ.includes("REVIEW") || typ.includes("MICRO_LESSON");
  if (t === "problems") return typ.includes("MISCONCEPTION") || typ.includes("GAP");
  if (t === "past") return typ.includes("RETAKE_PREP");
  return true;
}

function cleanTitle(s: string) {
  return s.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "");
}

export function PracticeTab() {
  const router = useRouter();
  const { data: smart, isLoading } = useStudyPlan();
  const startSession = useStartSession();

  const [subtab, setSubtab] = useState<PracticeSubtab>("quiz");
  const { courseId, filteredPlans } = useCourseFilter(smart?.plans ?? []);

  const weakest = useMemo(() => {
    const areas = smart?.weakAreas ?? [];
    if (courseId === ALL_COURSES) return areas[0];
    return areas.find((a) => a.courseId === courseId);
  }, [smart, courseId]);
  const nextQuiz = useMemo(() => {
    const missions: SmartMission[] = filteredPlans.flatMap((p) => p.missions ?? []);
    return missions
      .filter(
        (m) =>
          (m.type === "PRACTICE_DRILL" || m.type === "RETAKE_PREP") &&
          m.status !== "COMPLETED" &&
          m.targetDate
      )
      .sort(
        (a, b) =>
          new Date(a.targetDate ?? 0).getTime() - new Date(b.targetDate ?? 0).getTime()
      )[0];
  }, [filteredPlans]);
  const streakDays = smart?.metrics.streakDays ?? 0;

  const suggestions = (smart?.quickStudySuggestions ?? []) as QuickStudySuggestion[];
  const filtered = suggestions
    .filter((s) => matchesSubtab(s.type, subtab))
    .filter((s) => courseId === ALL_COURSES || s.courseId === courseId);

  async function start(s: QuickStudySuggestion) {
    if (!s.courseId) return;
    try {
      const res = await startSession.mutateAsync({
        topicName: s.topicName ?? cleanTitle(s.title),
        courseId: s.courseId,
        missionId: s.missionId ?? undefined,
      });
      router.push(`/student/study-plan/session/${res.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  async function startNextQuiz() {
    if (!nextQuiz) return;
    const plan = filteredPlans.find((p) => p.missions?.some((m) => m.id === nextQuiz.id))
      ?? smart?.plans.find((p) => p.missions?.some((m) => m.id === nextQuiz.id));
    if (!plan) return;
    try {
      const s = await startSession.mutateAsync({
        topicName: cleanTitle(nextQuiz.title),
        courseId: plan.course.id,
        missionId: nextQuiz.id,
      });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  async function practiceWeakest() {
    if (!weakest?.courseId) return;
    try {
      const s = await startSession.mutateAsync({
        topicName: weakest.name,
        courseId: weakest.courseId,
        missionId: weakest.missionId ?? undefined,
      });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  if (isLoading && !smart) return <PracticeSkeleton />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Recommended Practice</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Personalized for your weak areas.
        </p>
      </div>

      {/* Three pill cards */}
      <div className="grid gap-3 md:grid-cols-3">
        <RecommendationCard
          tone="destructive"
          icon={<AlertTriangle className="h-4 w-4" />}
          eyebrow="Weakest Topic"
          title={weakest?.name ?? "No weak areas yet"}
          subtitle={
            weakest
              ? `${Math.round((weakest.score ?? 0) * 100)}% accuracy`
              : "Keep going — you're balanced."
          }
          cta="Practice"
          disabled={!weakest?.courseId || startSession.isPending}
          onClick={practiceWeakest}
        />
        <RecommendationCard
          tone="info"
          icon={<Dumbbell className="h-4 w-4" />}
          eyebrow="Next Quiz"
          title={nextQuiz ? cleanTitle(nextQuiz.title) : "No quiz scheduled"}
          subtitle={
            nextQuiz?.targetDate
              ? `Due ${new Date(nextQuiz.targetDate).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}`
              : "Start any drill to warm up."
          }
          cta="Prepare"
          disabled={!nextQuiz || startSession.isPending}
          onClick={startNextQuiz}
        />
        <RecommendationCard
          tone="warning"
          icon={<Flame className="h-4 w-4" />}
          eyebrow="Study Streak"
          title={`${streakDays} ${streakDays === 1 ? "day" : "days"}`}
          subtitle={streakDays > 0 ? "Keep it going!" : "Start one today."}
          cta="Continue"
          disabled={startSession.isPending}
          onClick={() => router.push("/student/study-plan/focus")}
        />
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex rounded-lg border border-border/50 bg-card p-0.5">
        {SUBTABS.map((t) => {
          const Icon = t.icon;
          const active = subtab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubtab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/60 bg-card/60 p-10 text-center">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">No {SUBTABS.find((s) => s.id === subtab)?.label.toLowerCase()} yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Check another type or start a Focus Session to generate tailored practice.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/40 overflow-hidden rounded-xl border border-border/50 bg-card">
          {filtered.map((s, i) => (
            <li
              key={`${s.missionId ?? s.title}-${i}`}
              className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Dumbbell className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{cleanTitle(s.title)}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {s.topicName ? `${s.topicName} · ` : ""}{s.reason}
                </p>
              </div>
              <span className="hidden w-16 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground sm:block">
                {s.estimatedMinutes}m
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => start(s)}
                disabled={startSession.isPending || !s.courseId}
                className="h-7 shrink-0 px-2.5 text-[11px]"
              >
                {startSession.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <><Play className="h-3 w-3" /> Start</>}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RecommendationCard({
  tone,
  icon,
  eyebrow,
  title,
  subtitle,
  cta,
  disabled,
  onClick,
}: {
  tone: "destructive" | "info" | "warning";
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  cta: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const tint =
    tone === "destructive"
      ? "border-destructive/30 bg-destructive/[0.04]"
      : tone === "info"
        ? "border-info/30 bg-info/[0.04]"
        : "border-warning/30 bg-warning/[0.04]";
  const iconTint =
    tone === "destructive"
      ? "bg-destructive/15 text-destructive"
      : tone === "info"
        ? "bg-info/15 text-info"
        : "bg-warning/15 text-warning";
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border p-3", tint)}>
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", iconTint)}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          {eyebrow}
        </p>
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={onClick}
        className="h-7 shrink-0 px-2.5 text-[11px]"
      >
        {cta}
      </Button>
    </div>
  );
}

function PracticeSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-10 w-1/3 animate-pulse rounded-lg bg-muted" />
      <div className="grid gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/60" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-muted/60" />
    </div>
  );
}
