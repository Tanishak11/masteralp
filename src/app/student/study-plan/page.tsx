"use client";

import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { useStartSession } from "@/hooks/use-session";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { NextStepHero } from "@/components/features/study-plan/next-step-hero";
import { ConceptPath } from "@/components/features/study-plan/concept-path";
import { cn } from "@/lib/utils";
import type {
  SmartMission,
  SmartPlan,
} from "@/lib/services/study-plan-intelligence";
import {
  BookMarked,
  ArrowRight,
  ChevronDown,
  Zap,
  RefreshCw,
  ClipboardList,
  Target,
  BookOpen,
  Flame,
  CheckCircle2,
  Sparkles,
  Loader2,
  TrendingUp,
  Play,
  Route,
} from "lucide-react";

// ───────────────────────────────────────────────────────────────────────────
//  Study plan — main page (guided learning loop).
//
//  DESIGN PRINCIPLE: one dominant next step, a few optional alternatives,
//  everything else progressive disclosure. The student should never have
//  to think "what do I click" — there's always exactly one obvious answer.
//
//  Previously this page tried to be a command-centre dashboard with 6+
//  equally-weighted panels (NextStepHero + WeeklyTrail + LearningPulse +
//  PatternInsights + QuickWinsPanel + RecentImprovements + FreshnessBanner).
//  That created option overload — students reported "too many choices".
//
//  The new layout, top to bottom:
//    1. Slim status strip (streak, readiness, today's minutes)
//    2. ONE hero next-step card — the most prominent thing on the page
//    3. Max 3 alternative chips — "Or try instead"
//    4. Stale-plan banner (only when regenerating)
//    5. Accordion: "Today's full path" — collapsed by default
//    6. Accordion: "Practice lab" — collapsed by default
//
//  Everything that used to be on the Today / Focus / Practice pages as
//  equally-weighted siblings is now either inside an accordion, behind a
//  link, or moved to the Progress tab.
// ───────────────────────────────────────────────────────────────────────────

export default function StudyPlanPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: smartView, isLoading } = useStudyPlan();
  const startSession = useStartSession();
  const [showFullPath, setShowFullPath] = useState(false);
  const [showPracticeLab, setShowPracticeLab] = useState(false);

  // ── Course scope ──
  //
  // The Study page is now scoped to ONE course at a time so students
  // don't see a merged view across all courses. The user asked: "make
  // my study plan accessible by course — not all courses combined."
  //
  // Selection is synced to `?course=<id>` so it's shareable/bookmarkable.
  // Default: the course that owns the most urgent next action (so
  // landing on the page with no query param picks the right course
  // automatically). If only 1 course, the picker is hidden entirely.
  const urlCourseId = searchParams.get("course");

  function openMission(missionId?: string | null) {
    const url = missionId
      ? `/student/study-plan/focus?highlight=${missionId}`
      : "/student/study-plan/focus";
    router.push(url);
  }

  async function startSessionForTopic(topicName: string, courseId: string, missionId?: string) {
    try {
      const state = await startSession.mutateAsync({ topicName, courseId, missionId });
      router.push(`/student/study-plan/session/${state.id}`);
    } catch {
      // Fallback to focus page if session start fails
      openMission(missionId);
    }
  }

  function selectCourse(courseId: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("course", courseId);
    router.replace(`/student/study-plan?${params.toString()}`, {
      scroll: false,
    });
  }

  if (isLoading) {
    return <StudyPlanSkeleton />;
  }

  // ── Cold-start "we're building your plan" state ──
  //
  // The smart endpoint kicks off a background cold-start generation when
  // a student has no plans yet but DOES have READY course materials. It
  // sets `isBuildingPlan: true` on the first response, and the
  // useStudyPlan hook polls every 6s until the new plan appears.
  //
  // We render a friendly, on-brand "Atlas is reading your materials right
  // now" state instead of the old assessment-blocking empty state. The
  // animated sparkles + step list give the student something to look at
  // for the ~30-60 seconds it takes the LLM to finish.
  if (!smartView || smartView.plans.length === 0) {
    if (smartView?.isBuildingPlan) {
      return <BuildingPlanState />;
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title="Study plan"
          description="Your guided path to mastery"
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={BookMarked}
              title="Upload course materials to get started"
              description="Atlas builds your study plan from your course materials — syllabi, slides, notes, readings. Upload at least one and we'll have a personalized starter plan ready in under a minute."
              action={{
                label: "Upload materials",
                href: "/student/materials",
              }}
              bordered
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const {
    metrics,
    nextAction,
    quickStudySuggestions,
    plans,
    freshness,
  } = smartView;

  // Resolve the selected course. Priority order:
  //   1. `?course=<id>` query param if valid
  //   2. the course that owns the global nextAction (most urgent)
  //   3. the first plan as a final fallback
  const selectedCourseId =
    (urlCourseId && plans.find((p) => p.course.id === urlCourseId)?.course.id) ||
    nextAction?.courseId ||
    plans[0]?.course.id;

  const selectedPlan: SmartPlan | undefined =
    plans.find((p) => p.course.id === selectedCourseId) ?? plans[0];

  // Per-course derivations. Everything below this line is scoped to
  // the currently selected plan only — no more merged "all courses"
  // view. Computed inline (not memoised) because the data is small —
  // handful of missions per course — and memoising would require
  // moving the call above the early returns above, which would violate
  // rules-of-hooks.
  const planDerivation = selectedPlan
    ? (() => {
        const missions = selectedPlan.missions;
        const incomplete = missions.filter((m) => m.status !== "COMPLETED");
        const urgencyRank: Record<string, number> = {
          critical: 0,
          important: 1,
          recommended: 2,
        };
        const sorted = [...incomplete].sort((a, b) => {
          const au = urgencyRank[a.urgency] ?? 3;
          const bu = urgencyRank[b.urgency] ?? 3;
          if (au !== bu) return au - bu;
          return b.priority - a.priority;
        });
        const completedCount = missions.length - incomplete.length;
        const estimatedMinutes = sorted.reduce(
          (s, m) => s + (m.estimatedMinutes ?? 0),
          0
        );
        return {
          plan: selectedPlan,
          orderedMissions: sorted,
          totalMissions: missions.length,
          completedCount,
          estimatedMinutes,
        };
      })()
    : null;

  if (!planDerivation) return null;

  // Compute THIS course's hero from its own missions. If the global
  // nextAction happens to belong to the selected course, reuse it
  // (it's already the right one and was computed with richer context).
  // Otherwise, derive one from the selected plan's top mission.
  const topMission: SmartMission | undefined = planDerivation.orderedMissions[0];
  const heroAction =
    nextAction && nextAction.courseId === selectedPlan?.course.id
      ? nextAction
      : topMission
        ? {
            type: mapMissionTypeToActionType(topMission.type),
            title: topMission.title,
            reason: topMission.whyShown || topMission.rationale || "",
            estimatedMinutes: topMission.estimatedMinutes ?? 0,
            missionId: topMission.id,
            courseId: selectedPlan?.course.id ?? "",
            courseName: selectedPlan?.course.title ?? "",
            urgency: topMission.urgency,
            masteryScore: topMission.masteryScore,
          }
        : null;

  // ── Build the alternative secondary actions (max 3) ──
  // ALL sourced from the selected course. No cross-course leakage.
  const alternatives: Array<{
    id: string;
    label: string;
    reason: string;
    minutes?: number;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [];

  const secondMission = planDerivation.orderedMissions.find(
    (m) => m.id !== heroAction?.missionId
  );
  if (secondMission) {
    alternatives.push({
      id: secondMission.id,
      label: secondMission.title.replace(/^(Fix|Learn|Practice):\s*/i, ""),
      reason: secondMission.whyShown,
      minutes: secondMission.estimatedMinutes ?? undefined,
      icon: <Target className="h-4 w-4" />,
      onClick: () => openMission(secondMission.id),
    });
  }

  const quickDrill = quickStudySuggestions.find(
    (s) =>
      (s.type === "practice_drill" || s.type === "micro_lesson") &&
      s.courseId === selectedPlan?.course.id
  );
  if (quickDrill && alternatives.length < 3) {
    alternatives.push({
      id: `drill-${quickDrill.topicName ?? "any"}`,
      label: quickDrill.title,
      reason: quickDrill.reason,
      minutes: quickDrill.estimatedMinutes,
      icon: <Zap className="h-4 w-4" />,
      onClick: () =>
        quickDrill.missionId
          ? openMission(quickDrill.missionId)
          : router.push(
              `/student/study-plan/practice?course=${selectedPlan?.course.id ?? ""}`
            ),
    });
  }

  // Add a micro-lesson suggestion if there's a second quick-study option
  const microLesson = quickStudySuggestions.find(
    (s) =>
      s.type === "micro_lesson" &&
      s.courseId === selectedPlan?.course.id &&
      s.topicName !== quickDrill?.topicName
  );
  if (microLesson && alternatives.length < 3) {
    alternatives.push({
      id: `lesson-${microLesson.topicName ?? "any"}`,
      label: `Quick lesson: ${microLesson.topicName ?? "weak topic"}`,
      reason: microLesson.reason || "A 2-minute refresher on a concept you're shaky on",
      minutes: microLesson.estimatedMinutes ?? 3,
      icon: <Sparkles className="h-4 w-4" />,
      onClick: () =>
        router.push(
          `/student/study-plan/practice?course=${selectedPlan?.course.id ?? ""}`
        ),
    });
  }

  if (alternatives.length < 3) {
    alternatives.push({
      id: "practice-lab",
      label: "Take a practice test",
      reason: `Mixed questions from ${selectedPlan?.course.code ?? "this course"}'s weak topics`,
      icon: <BookOpen className="h-4 w-4" />,
      onClick: () => setShowPracticeLab(true),
    });
  }

  const subtitle = selectedPlan
    ? `${selectedPlan.course.code} · ${selectedPlan.course.title}`
    : "Personalized for your weak areas.";

  return (
    <div className="space-y-6">
      <PageHeader title="Study plan" description={subtitle} />

      {/* Course picker — only shown when the student is in > 1 course. */}
      {plans.length > 1 && (
        <CoursePicker
          plans={plans}
          selectedCourseId={selectedPlan?.course.id ?? null}
          onSelect={selectCourse}
        />
      )}

      {/* Freshness banner — only when plan is regenerating */}
      {freshness?.isStale && (
        <FreshnessBanner reason={freshness.reason} />
      )}

      {/* Resume session banner — shown when an active session exists */}
      {smartView.activeSession && smartView.activeSession.courseId === selectedPlan?.course.id && (
        <Card className="border-2 border-primary/40 bg-primary/5 animate-in-up">
          <CardContent className="py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
                <Play className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">Resume your session</p>
                <p className="text-xs text-muted-foreground">
                  {smartView.activeSession.topicName} · {smartView.activeSession.phase.toLowerCase().replace("_", " ")} phase
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => router.push(`/student/study-plan/session/${smartView.activeSession!.sessionId}`)}
              >
                Resume
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── THE HERO — first actionable element on the page ──
          This is what the student should see and click. Stats come after. */}
      {heroAction ? (
        <div className="animate-in-up">
          <NextStepHero
            type={heroAction.type}
            title={heroAction.title}
            reason={heroAction.reason}
            estimatedMinutes={heroAction.estimatedMinutes}
            courseName={heroAction.courseName}
            urgency={heroAction.urgency}
            masteryScore={heroAction.masteryScore}
            isStarting={startSession.isPending}
            onStart={() => {
              const topicName = heroAction.title.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "");
              startSessionForTopic(topicName, heroAction.courseId, heroAction.missionId ?? undefined);
            }}
          />
        </div>
      ) : (
        <Card className="border-2 border-success/40 bg-success/5 animate-in-up">
          <CardContent className="py-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/15">
                <CheckCircle2 className="h-5 w-5 text-success" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-success">
                  You&rsquo;re all caught up in {selectedPlan?.course.code}
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Nothing critical waiting for you right now. Take a practice
                  test to lock in what you know, or switch courses above.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Progress momentum — connects stats to emotional context */}
      <ProgressMomentum
        streakDays={metrics.streakDays}
        completedCount={planDerivation.completedCount}
        totalMissions={planDerivation.totalMissions}
      />

      {/* "Or try instead" — max 3 subtle alternatives */}
      {alternatives.length > 0 && (
        <AlternativesRow alternatives={alternatives} />
      )}

      {/* "From your latest assessment" banner */}
      {selectedPlan?.lastAttempt && (
        <LastAttemptBanner
          attempt={selectedPlan.lastAttempt}
          highlight={
            searchParams.get("fromAttempt") === selectedPlan.lastAttempt.attemptId
          }
        />
      )}

      {/* Stats strip — now below the action area so numbers don't
          block the student from seeing what to DO first. */}
      <StatusStrip
        streakDays={metrics.streakDays}
        readinessScore={Math.round(selectedPlan?.readinessScore ?? metrics.readinessScore)}
        completedMissions={planDerivation.completedCount}
        totalMissions={planDerivation.totalMissions}
      />

      {/* Your roadmap — merged concept graph + mission list */}
      {(selectedPlan?.course.id || planDerivation.orderedMissions.length > 0) && (
        <Accordion
          open={showFullPath}
          onToggle={() => setShowFullPath((v) => !v)}
          title="Your roadmap"
          subtitle={`${planDerivation.completedCount} of ${planDerivation.totalMissions} complete · ${planDerivation.estimatedMinutes} min remaining`}
          icon={<Route className="h-4 w-4" />}
        >
          <div className="space-y-4 pt-2">
            {/* Visual concept graph */}
            {selectedPlan?.course.id && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Concept mastery map</p>
                <ConceptPath courseId={selectedPlan.course.id} maxNodes={12} />
              </div>
            )}

            {/* Mission list */}
            {planDerivation.orderedMissions.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Focus areas</p>
                {planDerivation.orderedMissions.slice(0, 6).map((m) => {
                  const isComplete = m.status === "COMPLETED";
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => openMission(m.id)}
                      className={cn(
                        "mission-card flex w-full items-center gap-3 text-left",
                        isComplete && "opacity-60",
                        !isComplete && m.urgency === "critical" && "mission-card-critical",
                        !isComplete && m.urgency === "important" && "mission-card-important",
                        !isComplete && m.urgency !== "critical" && m.urgency !== "important" && "mission-card-normal"
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-8 w-8 items-center justify-center rounded-xl shrink-0",
                          isComplete
                            ? "bg-success/10 text-success"
                            : m.urgency === "critical"
                              ? "bg-destructive/10 text-destructive"
                              : m.urgency === "important"
                                ? "bg-warning/10 text-warning"
                                : "bg-info/10 text-info"
                        )}
                      >
                        {isComplete ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <Target className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-sm font-semibold truncate",
                            isComplete && "text-muted-foreground line-through"
                          )}
                        >
                          {m.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {m.whyShown}
                        </p>
                      </div>
                      {m.estimatedMinutes && (
                        <span className="atlas-chip bg-muted/50 text-muted-foreground px-2 py-0.5 text-[10px] shrink-0">
                          {m.estimatedMinutes}m
                        </span>
                      )}
                      <ArrowRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                    </button>
                  );
                })}
                {planDerivation.orderedMissions.length > 6 && (
                  <Button variant="ghost" className="w-full justify-center text-xs" asChild>
                    <Link
                      href={`/student/study-plan/focus?course=${selectedPlan?.course.id ?? ""}`}
                    >
                      View all {planDerivation.totalMissions} focus areas
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </div>
        </Accordion>
      )}

      {/* Quick practice — renamed from "Practice lab" */}
      <Accordion
        open={showPracticeLab}
        onToggle={() => setShowPracticeLab((v) => !v)}
        title="Quick practice"
        subtitle={`Practice tests, mini-lessons, and challenges for ${selectedPlan?.course.code ?? "this course"}`}
        icon={<Zap className="h-4 w-4" />}
      >
        <div className="space-y-3 pt-2">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Take a practice test, generate a quick lesson for a weak topic,
            or run a retake challenge.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link
                href={`/student/study-plan/practice?course=${selectedPlan?.course.id ?? ""}`}
              >
                <Zap className="mr-1.5 h-3.5 w-3.5" />
                Open practice
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link
                href={`/student/study-plan/focus?course=${selectedPlan?.course.id ?? ""}`}
              >
                <Target className="mr-1.5 h-3.5 w-3.5" />
                See all focus areas
              </Link>
            </Button>
          </div>
        </div>
      </Accordion>
    </div>
  );
}

// ── Course picker ─────────────────────────────────────────────────────────
//
// Horizontal chip row. One tap switches scope. Syncs via the parent's
// `?course=<id>` query param handler, so the selection is shareable and
// survives a refresh. Only rendered when there's more than one course —
// single-course students never see it.

function CoursePicker({
  plans,
  selectedCourseId,
  onSelect,
}: {
  plans: SmartPlan[];
  selectedCourseId: string | null;
  onSelect: (courseId: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Course
      </span>
      {plans.map((plan) => {
        const active = plan.course.id === selectedCourseId;
        return (
          <button
            key={plan.course.id}
            type="button"
            onClick={() => onSelect(plan.course.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              active
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-background text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            )}
          >
            {plan.course.code}
            {active && plan.readinessScore != null && (
              <span className="rounded-full bg-primary-foreground/15 px-1.5 py-0 text-[10px] tabular-nums">
                {Math.round(plan.readinessScore)}%
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ── Map a study-plan MissionType to the NextStepHero action type ──────────
//
// NextStepHero was originally designed for the global `NextAction`
// type, which has its own type taxonomy (misconception / gap / practice
// / retake_prep / micro_lesson / review). Mission types are MissionType
// (MISCONCEPTION_CORRECTION / GAP_FILL / PRACTICE_DRILL). This helper
// normalises so we can feed a per-course derived mission into the hero
// without invalid unions.

function mapMissionTypeToActionType(
  missionType: string
): "misconception" | "gap" | "practice" | "retake_prep" | "micro_lesson" | "review" {
  switch (missionType) {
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

// ── Slim status strip ─────────────────────────────────────────────────────

function StatusStrip({
  streakDays,
  readinessScore,
  completedMissions,
  totalMissions,
}: {
  streakDays: number;
  readinessScore: number;
  completedMissions: number;
  totalMissions: number;
}) {
  const completionPct = totalMissions > 0 ? Math.round((completedMissions / totalMissions) * 100) : 0;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <StatusCard
        icon={<Flame className="h-4 w-4" />}
        iconBg="bg-warning/10 text-warning"
        value={streakDays > 0 ? `${streakDays}` : "0"}
        label="Day streak"
      />
      <StatusCard
        icon={<Target className="h-4 w-4" />}
        iconBg="bg-primary/10 text-primary"
        value={`${readinessScore}%`}
        label="Ready"
      />
      <StatusCard
        icon={<CheckCircle2 className="h-4 w-4" />}
        iconBg="bg-success/10 text-success"
        value={`${completedMissions}/${totalMissions}`}
        label="Missions done"
      />
      <Link
        href="/student/study-plan/progress"
        className="atlas-stat flex items-center gap-3 group hover:border-primary/20"
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
          <TrendingUp className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-primary">View progress</p>
          <p className="text-[10px] text-muted-foreground">{completionPct}% complete</p>
        </div>
        <ArrowRight className="h-3.5 w-3.5 text-primary/50 group-hover:text-primary transition-colors shrink-0" />
      </Link>
    </div>
  );
}

function StatusCard({ icon, iconBg, value, label }: { icon: React.ReactNode; iconBg: string; value: string; label: string }) {
  return (
    <div className="atlas-stat flex items-center gap-3">
      <div className={cn("flex h-9 w-9 items-center justify-center rounded-xl shrink-0", iconBg)}>
        {icon}
      </div>
      <div>
        <p className="text-lg font-bold leading-none tabular-nums">{value}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5">{label}</p>
      </div>
    </div>
  );
}

// ── Progress momentum ────────────────────────────────────────────────────
//
// A short motivational line that connects raw stats to emotional context.
// Displayed right below the hero so the student feels momentum, not just
// "here are numbers." Streak fires + completion progress in one line.

function ProgressMomentum({
  streakDays,
  completedCount,
  totalMissions,
}: {
  streakDays: number;
  completedCount: number;
  totalMissions: number;
}) {
  const remaining = totalMissions - completedCount;

  let message: string;
  if (streakDays >= 7) {
    message = `${streakDays}-day streak! You're on fire.`;
  } else if (streakDays >= 3) {
    message = `${streakDays}-day streak — keep it going!`;
  } else if (completedCount > 0 && remaining > 0) {
    message = `${completedCount} mission${completedCount !== 1 ? "s" : ""} done — ${remaining} to go.`;
  } else if (completedCount > 0 && remaining === 0) {
    message = `All ${completedCount} missions complete! Try a practice test.`;
  } else {
    message = "Start your first mission to build momentum.";
  }

  return (
    <div className="flex items-center gap-2 px-1">
      {streakDays >= 3 ? (
        <Flame className="h-4 w-4 text-warning shrink-0" />
      ) : (
        <Sparkles className="h-4 w-4 text-primary/60 shrink-0" />
      )}
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

// ── Alternatives row ──────────────────────────────────────────────────────

function AlternativesRow({
  alternatives,
}: {
  alternatives: Array<{
    id: string;
    label: string;
    reason: string;
    minutes?: number;
    icon: React.ReactNode;
    onClick: () => void;
  }>;
}) {
  return (
    <div>
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60">
        Or try instead
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {alternatives.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={a.onClick}
            className="group atlas-card p-4 text-left"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/5 text-primary/60 group-hover:bg-primary/10 group-hover:text-primary transition-all shrink-0">
                {a.icon}
              </div>
              <span className="text-sm font-semibold line-clamp-1 flex-1">
                {a.label}
              </span>
              {a.minutes && (
                <span className="atlas-chip bg-muted/50 text-muted-foreground px-2 py-0.5 text-[10px]">
                  {a.minutes}m
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed pl-11">
              {a.reason}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Accordion ─────────────────────────────────────────────────────────────

function Accordion({
  open,
  onToggle,
  title,
  subtitle,
  icon,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="atlas-card overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-muted/20 transition-colors"
      >
        {icon && (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/5 text-primary/60 shrink-0">
            {icon}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">{title}</p>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground transition-transform duration-300 shrink-0",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="border-t border-border/50 px-5 pb-5 pt-4">
          {children}
        </div>
      )}
    </div>
  );
}

// ── "From your latest assessment" banner ──────────────────────────────────
//
// Surfaces the attempt that drove the current plan, with a deep-link
// back to the assessment results. This is the bridge that makes the
// dedicated study plan tab feel CONTINUOUS with the assessment flow —
// the student can clearly see "this plan was built from this exact
// attempt → 67% on Midterm 1" and click straight back to the results.
//
// When `highlight=true` (the user just arrived from a `?fromAttempt=`
// deep link, e.g. the redirected per-attempt remediation page), the
// banner gets a soft pulsing border so it's the first thing they see.

import type { LastAttemptContext } from "@/lib/services/study-plan-intelligence";

function LastAttemptBanner({
  attempt,
  highlight,
}: {
  attempt: LastAttemptContext;
  highlight: boolean;
}) {
  const score = Math.round(attempt.percentage);
  const tone =
    score >= 80
      ? { label: "Strong", color: "text-success", bg: "bg-success/10", border: "border-success/40" }
      : score >= 60
        ? { label: "Solid", color: "text-info", bg: "bg-info/10", border: "border-info/40" }
        : score >= 40
          ? { label: "Improving", color: "text-warning", bg: "bg-warning/10", border: "border-warning/40" }
          : { label: "Needs work", color: "text-destructive", bg: "bg-destructive/10", border: "border-destructive/40" };

  const submittedDate = attempt.submittedAt
    ? new Date(attempt.submittedAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <Card
      className={cn(
        "overflow-hidden transition-all",
        highlight ? "ring-2 ring-primary/30 shadow-md" : ""
      )}
    >
      <CardContent className="py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                tone.bg,
                tone.color
              )}
            >
              <TrendingUp className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Plan refreshed by your latest attempt
              </p>
              <p className="mt-0.5 text-sm font-semibold leading-snug truncate">
                {attempt.assessmentTitle}
              </p>
              {attempt.weakTopicNames.length > 0 && (
                <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">
                  Focusing on:{" "}
                  <span className="font-medium text-foreground">
                    {attempt.weakTopicNames.slice(0, 3).join(", ")}
                    {attempt.weakTopicNames.length > 3
                      ? ` +${attempt.weakTopicNames.length - 3} more`
                      : ""}
                  </span>
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 sm:flex-col sm:items-end">
            <div className="text-right">
              <p
                className={cn(
                  "text-2xl font-bold tabular-nums leading-none",
                  tone.color
                )}
              >
                {score}%
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {tone.label}
                {submittedDate ? ` · ${submittedDate}` : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link
                href={`/student/assessments/${attempt.assessmentId}/results/${attempt.attemptId}`}
              >
                View results
                <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Freshness banner ──────────────────────────────────────────────────────

const REASON_COPY: Record<string, string> = {
  assessment_submitted: "your latest assessment results",
  mission_completed: "missions you just completed",
  mastery_shifted: "shifts in your topic mastery",
  calibration_drifted: "changes in your confidence calibration",
  misconception_detected: "a misconception we just detected",
  manual: "your latest activity",
};

function FreshnessBanner({ reason }: { reason: string | null }) {
  const reasonCopy = REASON_COPY[reason ?? "manual"] ?? "your latest activity";
  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 flex items-center gap-3">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 shrink-0">
        <RefreshCw className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-snug">
          Your plan is refreshing based on {reasonCopy}.
        </p>
        <p className="text-xs text-muted-foreground leading-snug mt-0.5">
          New recommendations will appear on your next visit.
        </p>
      </div>
    </div>
  );
}

// ── "Building your starter plan" state ────────────────────────────────────
//
// Shown when the student has materials but no study plan yet — the smart
// endpoint kicked off a cold-start generation in the background and the
// hook is polling every 6s for the result. We give the student a warm,
// on-brand "Atlas is reading your materials right now" state with a
// step list and a soft pulse so the wait feels intentional, not broken.

function BuildingPlanState() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Study plan"
        description="Atlas is building your starter plan"
      />
      <Card className="overflow-hidden">
        <div className="relative px-7 py-10 sm:px-12 sm:py-14">
          {/* Soft animated gradient background — gives the wait some
              motion without being noisy. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-primary/10"
          />
          <div className="relative flex flex-col items-center text-center max-w-xl mx-auto">
            <div className="relative mb-6">
              <div className="absolute inset-0 animate-ping rounded-2xl bg-primary/20" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
                <Sparkles className="h-8 w-8" />
              </div>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Reading your course materials...
            </h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Atlas is finding the most important topics, grounding them in
              your uploads, and writing a starter plan with practice
              questions. This usually takes under a minute.
            </p>

            <div className="mt-8 w-full space-y-3 text-left">
              <BuildStep
                done
                label="Found your course materials"
              />
              <BuildStep
                done
                label="Discovering foundation topics"
              />
              <BuildStep
                inProgress
                label="Writing explanations and practice questions"
              />
              <BuildStep label="Saving your plan" />
            </div>

            <p className="mt-8 text-xs text-muted-foreground">
              You can leave this page — your plan will be ready when you come back.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

function BuildStep({
  label,
  done,
  inProgress,
}: {
  label: string;
  done?: boolean;
  inProgress?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
          done
            ? "border-success/40 bg-success/10 text-success"
            : inProgress
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-muted/40 text-muted-foreground"
        )}
      >
        {done ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : inProgress ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <div className="h-1.5 w-1.5 rounded-full bg-current" />
        )}
      </div>
      <span
        className={cn(
          "text-sm",
          done
            ? "text-foreground"
            : inProgress
              ? "text-foreground font-medium"
              : "text-muted-foreground"
        )}
      >
        {label}
      </span>
    </div>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────

function StudyPlanSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 mb-4">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Skeleton className="h-12 w-full rounded-lg" />
      <Card className="py-0">
        <div className="h-0.5 bg-muted" />
        <div className="px-7 py-7 sm:px-9 sm:py-9">
          <Skeleton className="h-3 w-48 mb-5" />
          <Skeleton className="h-9 w-3/4 mb-4" />
          <Skeleton className="h-4 w-full mb-2" />
          <Skeleton className="h-4 w-5/6 mb-7" />
          <div className="flex gap-3">
            <Skeleton className="h-11 w-32" />
          </div>
        </div>
      </Card>
      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-14 w-full rounded-lg" />
      <Skeleton className="h-14 w-full rounded-lg" />
    </div>
  );
}
