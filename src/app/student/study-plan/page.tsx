"use client";

import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { useWeeklyStudyPlan } from "@/hooks/use-weekly-study-plan";
import { useStartSession } from "@/hooks/use-session";


import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { SmartMission, SmartPlan } from "@/lib/services/study-plan-intelligence";
import { MasteryPathWeekRibbon } from "@/components/features/study-plan/mastery-path-week-ribbon";
import {
  WeeklyMissionBucket,
  PreviewConceptsList,
  buildWeekBadges,
} from "@/components/features/study-plan/weekly-mission-bucket";
import {
  Flame,
  Target,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Loader2,
  Play,
  BookOpen,
  TrendingUp,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

// ─── Page ─────────────────────────────────────────────────────────────────

export default function MasteryPathPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: smartView, isLoading } = useStudyPlan();
  const startSession = useStartSession();


  const urlCourseId = searchParams.get("course");

  // Weekly partition — loads when courseId is known. React-query is disabled
  // until we have one, so this is safe to call unconditionally every render.
  const weeklyCourseId =
    urlCourseId ??
    smartView?.nextAction?.courseId ??
    smartView?.plans?.[0]?.course.id ??
    undefined;
  const { data: weeklyView } = useWeeklyStudyPlan(weeklyCourseId);

  async function startMission(topicName: string, courseId: string, missionId?: string) {
    try {
      const state = await startSession.mutateAsync({ topicName, courseId, missionId });
      router.push(`/student/study-plan/session/${state.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  function selectCourse(courseId: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("course", courseId);
    router.replace(`/student/study-plan?${params.toString()}`, { scroll: false });
  }

  // Loading
  if (isLoading) return <PageSkeleton />;

  // Cold-start
  if (!smartView || smartView.plans.length === 0) {
    if (smartView?.isBuildingPlan) return <BuildingState />;
    return <EmptyState />;
  }

  const { metrics, nextAction, plans, freshness } = smartView;

  // Course selection
  const selectedCourseId =
    (urlCourseId && plans.find((p) => p.course.id === urlCourseId)?.course.id) ||
    nextAction?.courseId ||
    plans[0]?.course.id;
  const plan: SmartPlan | undefined =
    plans.find((p) => p.course.id === selectedCourseId) ?? plans[0];
  if (!plan) return null;

  const missions = plan.missions;
  const incomplete = missions
    .filter((m) => m.status !== "COMPLETED")
    .sort((a, b) => {
      const rank: Record<string, number> = { critical: 0, important: 1, recommended: 2 };
      return (rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3) || b.priority - a.priority;
    });
  // (not used downstream, kept for potential future "show recently finished" rail)
  void missions.filter((m) => m.status === "COMPLETED");
  const topMission = incomplete[0];

  // Hero action
  const hero =
    nextAction && nextAction.courseId === plan.course.id
      ? nextAction
      : topMission
        ? {
            type: missionTypeToHero(topMission.type),
            title: topMission.title,
            reason:
              smartView.dailyComposition?.missions[0]?.whyToday ??
              topMission.whyShown ??
              "",
            estimatedMinutes: topMission.estimatedMinutes ?? 10,
            missionId: topMission.id,
            courseId: plan.course.id,
            urgency: topMission.urgency,
            masteryScore: topMission.masteryScore,
          }
        : null;

  return (
    <div className="space-y-6 pb-16">
      {/* ── Course selector (only if multi-course) ── */}
      {plans.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {plans.map((p) => (
            <button
              key={p.course.id}
              onClick={() => selectCourse(p.course.id)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                p.course.id === plan.course.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80",
              )}
            >
              {p.course.code}
            </button>
          ))}
        </div>
      )}

      {/* ── Freshness banner ── */}
      {freshness?.isStale && <FreshnessBanner />}

      {/* ── Resume active session ── */}
      {smartView.activeSession &&
        smartView.activeSession.courseId === plan.course.id && (
          <ResumeCard
            topicName={smartView.activeSession.topicName}
            phase={smartView.activeSession.phase}
            onResume={() =>
              router.push(
                `/student/study-plan/session/${smartView.activeSession!.sessionId}`,
              )
            }
          />
        )}

      {/* ── Weekly layout (when the syllabus is active) vs classic fallback ── */}
      {weeklyView?.weeklyActive && weeklyView.currentWeek
        ? renderWeeklyLayout({
            weeklyView,
            missions: incomplete,
            onStartMission: (m) => {
              const topic = m.title.replace(
                /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
                "",
              );
              startMission(topic, plan.course.id, m.id);
            },
            isStarting: startSession.isPending,
            courseCode: plan.course.code,
          })
        : hero
          ? (
              <>
                <HeroMission
                  title={hero.title}
                  reason={hero.reason}
                  urgency={hero.urgency}
                  estimatedMinutes={hero.estimatedMinutes}
                  masteryScore={hero.masteryScore}
                  isStarting={startSession.isPending}
                  onStart={() => {
                    const topic = hero.title.replace(
                      /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
                      "",
                    );
                    startMission(topic, hero.courseId, hero.missionId ?? undefined);
                  }}
                />
                {incomplete.length > 1 && (
                  <MissionQueue
                    missions={incomplete.slice(1, 3)}
                    onStart={(m) => {
                      const topic = m.title.replace(
                        /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
                        "",
                      );
                      startMission(topic, plan.course.id, m.id);
                    }}
                  />
                )}
              </>
            )
          : <AllCaughtUp courseCode={plan.course.code} />}
    </div>
  );
}

// ─── Weekly layout (syllabus-driven) ──────────────────────────────────────

function renderWeeklyLayout(args: {
  weeklyView: NonNullable<ReturnType<typeof useWeeklyStudyPlan>["data"]>;
  missions: SmartMission[];
  onStartMission: (m: SmartMission) => void;
  isStarting: boolean;
  courseCode: string;
}) {
  const { weeklyView, missions, onStartMission, isStarting, courseCode } = args;
  const current = weeklyView.currentWeek;
  if (!current) return null;

  const byId = new Map(missions.map((m) => [m.id, m] as const));
  const pick = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((m): m is SmartMission => Boolean(m));

  const onDeck = pick(weeklyView.partition.onDeck);
  const catchingUp = pick(weeklyView.partition.catchingUp);
  const lookingAhead = pick(weeklyView.partition.lookingAhead);

  const badges = buildWeekBadges(
    weeklyView.partition,
    current.number,
    Object.fromEntries(weeklyView.ribbon.map((r) => [r.weekNumber, r.title])),
  );

  const weekTitleCopy = current.title
    ? `Week ${current.number} · ${current.title}`
    : `Week ${current.number}`;

  // Total anything? If buckets are empty (e.g. student is fresh / all-
  // mastered) show the existing AllCaughtUp card with a friendly week hint.
  const totalMissions = onDeck.length + catchingUp.length + lookingAhead.length;

  return (
    <div className="space-y-6">
      <MasteryPathWeekRibbon
        weeks={weeklyView.ribbon}
        currentWeekNumber={current.number}
        onWeekClick={(n) => {
          const target =
            n === current.number
              ? "weekly-on-deck"
              : n > current.number
                ? "weekly-looking-ahead"
                : "weekly-catching-up";
          document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />

      {totalMissions === 0 ? (
        <AllCaughtUp courseCode={courseCode} />
      ) : (
        <>
          <WeeklyMissionBucket
            id="weekly-on-deck"
            tone="onDeck"
            title={`On deck — ${weekTitleCopy}`}
            subtitle={current.theme ?? "This week's focus"}
            emptyState="Nothing targeting this week's concepts yet — move on to Catching up below."
            missions={onDeck}
            missionBadges={badges}
            onStartMission={onStartMission}
            isStarting={isStarting}
          />

          {catchingUp.length > 0 && (
            <WeeklyMissionBucket
              id="weekly-catching-up"
              tone="catchingUp"
              title="Catching up"
              subtitle="Weak spots from earlier weeks that are worth revisiting"
              missions={catchingUp}
              missionBadges={badges}
              onStartMission={onStartMission}
              isStarting={isStarting}
            />
          )}

          {(lookingAhead.length > 0 || (weeklyView.nextWeek?.previewConcepts.length ?? 0) > 0) && (
            <div>
              <WeeklyMissionBucket
                id="weekly-looking-ahead"
                tone="lookingAhead"
                title={
                  weeklyView.nextWeek
                    ? `Looking ahead — Week ${weeklyView.nextWeek.number}${
                        weeklyView.nextWeek.title ? ` · ${weeklyView.nextWeek.title}` : ""
                      }`
                    : "Looking ahead"
                }
                subtitle={weeklyView.nextWeek?.theme ?? "Warm-up for what's coming"}
                missions={lookingAhead}
                missionBadges={badges}
                onStartMission={onStartMission}
                isStarting={isStarting}
              />
              {weeklyView.nextWeek && (
                <PreviewConceptsList concepts={weeklyView.nextWeek.previewConcepts} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Hero Mission ─────────────────────────────────────────────────────────

function HeroMission({
  title,
  reason,
  urgency,
  estimatedMinutes,
  masteryScore,
  isStarting,
  onStart,
}: {
  title: string;
  reason: string;
  urgency: string;
  estimatedMinutes: number;
  masteryScore: number | null;
  isStarting: boolean;
  onStart: () => void;
}) {
  const cleanTitle = title.replace(
    /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
    "",
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Calm context line */}
      <div className="flex items-center gap-2 px-1">
        <Sparkles className="h-4 w-4 text-primary/60" />
        <p className="text-sm text-muted-foreground">Your next step</p>
      </div>

      {/* Card */}
      <div className="rounded-xl border border-border/40 bg-card p-6 space-y-4">
        {/* Topic + urgency badge */}
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-semibold leading-snug">{cleanTitle}</h2>
            {reason && (
              <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed line-clamp-2">
                {reason}
              </p>
            )}
          </div>
          {urgency === "critical" && (
            <span className="shrink-0 rounded-md bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              Priority
            </span>
          )}
        </div>

        {/* Meta row */}
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-1">
            <Target className="h-3 w-3" />
            {estimatedMinutes} min
          </span>
          {masteryScore !== null && masteryScore !== undefined && (
            <span className="flex items-center gap-1">
              <TrendingUp className="h-3 w-3" />
              {Math.round(masteryScore)}% mastery
            </span>
          )}
        </div>

        {/* CTA */}
        <Button
          onClick={onStart}
          disabled={isStarting}
          size="lg"
          className="w-full font-semibold text-sm rounded-lg h-12"
        >
          {isStarting ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <>
              Continue
              <ArrowRight className="ml-2 h-4 w-4" />
            </>
          )}
        </Button>
      </div>
    </motion.div>
  );
}

// ─── Mission Queue ────────────────────────────────────────────────────────

function MissionQueue({
  missions,
  onStart,
}: {
  missions: SmartMission[];
  onStart: (m: SmartMission) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground px-1">
        Up next
      </p>
      {missions.map((m, i) => {
        const clean = m.title.replace(
          /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
          "",
        );
        return (
          <button
            key={m.id}
            onClick={() => onStart(m)}
            className="flex w-full items-center gap-3 rounded-lg border border-border/40 bg-card px-4 py-3.5 text-left hover:bg-muted/30 transition-colors group"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-md shrink-0 text-xs font-medium bg-muted/60 text-muted-foreground">
              {i + 2}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{clean}</p>
              {m.whyShown && (
                <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                  {m.whyShown}
                </p>
              )}
            </div>
            {m.estimatedMinutes && (
              <span className="text-xs text-muted-foreground shrink-0">
                {m.estimatedMinutes}m
              </span>
            )}
            <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground shrink-0 transition-colors" />
          </button>
        );
      })}
    </div>
  );
}

// ─── Resume Card ──────────────────────────────────────────────────────────

function ResumeCard({
  topicName,
  phase,
  onResume,
}: {
  topicName: string;
  phase: string;
  onResume: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 rounded-xl border-2 border-primary/30 bg-primary/5 px-4 py-3"
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 shrink-0">
        <Play className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate">{topicName}</p>
        <p className="text-[11px] text-muted-foreground">
          {phase.replace(/_/g, " ").toLowerCase()} phase
        </p>
      </div>
      <Button size="sm" onClick={onResume}>
        Resume <ArrowRight className="ml-1 h-3.5 w-3.5" />
      </Button>
    </motion.div>
  );
}

// ─── Stats Grid ───────────────────────────────────────────────────────────


// ─── All caught up ────────────────────────────────────────────────────────

function AllCaughtUp({ courseCode }: { courseCode: string }) {
  return (
    <div className="rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/10 p-8 text-center space-y-2">
      <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
      <h3 className="font-semibold text-foreground">
        All caught up in {courseCode}
      </h3>
      <p className="text-sm text-muted-foreground">
        Play a game or take a practice test to stay sharp.
      </p>
    </div>
  );
}

// ─── Freshness Banner ─────────────────────────────────────────────────────

function FreshnessBanner() {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-primary/5 border border-primary/15 px-3 py-2 text-xs text-muted-foreground">
      <RefreshCw className="h-3.5 w-3.5 text-primary animate-spin" />
      <span>Your plan is refreshing based on recent activity...</span>
    </div>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center space-y-4">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
        <BookOpen className="h-8 w-8 text-primary" />
      </div>
      <h2 className="text-xl font-bold">Upload course materials</h2>
      <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
        MasterAlp builds your Mastery Path from your course materials — syllabi,
        slides, notes. Upload at least one to get started.
      </p>
      <Button asChild>
        <Link href="/student/materials">
          Upload materials <ArrowRight className="ml-1.5 h-4 w-4" />
        </Link>
      </Button>
    </div>
  );
}

// ─── Building State ───────────────────────────────────────────────────────

function BuildingState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center space-y-6">
      <div className="relative">
        <div className="absolute inset-0 animate-ping rounded-2xl bg-primary/20" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
          <Sparkles className="h-8 w-8" />
        </div>
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-bold">Building your Mastery Path...</h2>
        <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
          MasterAlp is reading your materials, finding key concepts, and creating
          practice questions. This takes about a minute.
        </p>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        You can leave — it'll be ready when you come back.
      </div>
    </div>
  );
}

// ─── Loading Skeleton ─────────────────────────────────────────────────────

function PageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Skeleton className="h-5 w-12" />
        <Skeleton className="h-5 w-16" />
        <div className="flex-1" />
        <Skeleton className="h-5 w-20" />
      </div>
      <Skeleton className="h-48 rounded-2xl" />
      <div className="space-y-2">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function missionTypeToHero(type: string) {
  switch (type) {
    case "MISCONCEPTION_CORRECTION":
      return "misconception";
    case "GAP_FILL":
      return "gap";
    case "PRACTICE_DRILL":
      return "practice";
    default:
      return "review";
  }
}

