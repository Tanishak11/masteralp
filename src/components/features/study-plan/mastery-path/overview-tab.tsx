"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Flame,
  Target,
  ArrowRight,
  CalendarDays,
  Trophy,
  TrendingUp,
  BookOpen,
  Play,
  Loader2,
  Sparkles,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useStartSession } from "@/hooks/use-session";
import { buildScheduledMissions, usePlanMode } from "./auto-schedule";
import { useCourseFilter, ALL_COURSES } from "./course-filter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { StatCard, TrendChip } from "./primitives/stat-card";
import { RingProgress } from "./primitives/ring-progress";
import { SparklineBars } from "./primitives/sparkline";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";

// ─── Helpers ─────────────────────────────────────────────────────────────

function greetingForNow(firstName?: string) {
  const h = new Date().getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return firstName ? `${part}, ${firstName}!` : `${part}!`;
}

function readinessToGpa(score: number | null | undefined): { letter: string; gpa: number } {
  const s = Math.max(0, Math.min(1, score ?? 0));
  const map: { min: number; letter: string; gpa: number }[] = [
    { min: 0.93, letter: "A", gpa: 4.0 },
    { min: 0.9, letter: "A-", gpa: 3.7 },
    { min: 0.87, letter: "B+", gpa: 3.3 },
    { min: 0.83, letter: "B", gpa: 3.0 },
    { min: 0.8, letter: "B-", gpa: 2.7 },
    { min: 0.77, letter: "C+", gpa: 2.3 },
    { min: 0.73, letter: "C", gpa: 2.0 },
    { min: 0.7, letter: "C-", gpa: 1.7 },
    { min: 0.6, letter: "D", gpa: 1.0 },
    { min: 0, letter: "F", gpa: 0.0 },
  ];
  for (const row of map) if (s >= row.min) return { letter: row.letter, gpa: row.gpa };
  return { letter: "—", gpa: 0 };
}

function cleanMissionTitle(title: string) {
  return title.replace(
    /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
    ""
  );
}

// ─── Component ───────────────────────────────────────────────────────────

export function OverviewTab({ firstName }: { firstName?: string }) {
  const router = useRouter();
  const { data: smart, isLoading } = useStudyPlan();
  const startSession = useStartSession();

  const [timeChip, setTimeChip] = useState<"15" | "30" | "60" | "all">("all");

  const { courseId, filteredPlans, selectedPlan } = useCourseFilter(smart?.plans ?? []);
  const planMode = usePlanMode();
  const scheduled = useMemo(
    () => buildScheduledMissions(filteredPlans, planMode),
    [filteredPlans, planMode]
  );

  type MissionWithCourse = SmartMission & { courseId: string; courseCode: string };

  /** Build a lookup of missionId → course so we can tag today's focus missions. */
  const missionCourseMap = useMemo(() => {
    const map = new Map<string, { courseId: string; courseCode: string }>();
    for (const p of smart?.plans ?? []) {
      for (const m of p.missions ?? []) {
        map.set(m.id, { courseId: p.course.id, courseCode: p.course.code });
      }
    }
    return map;
  }, [smart]);

  // Today's focus missions, incomplete only — tagged with course, filtered to the selected course.
  const todaysMissions: MissionWithCourse[] = useMemo(() => {
    const raw = smart?.todayFocus?.missions ?? [];
    const fallback = {
      courseId: smart?.plans?.[0]?.course.id ?? "",
      courseCode: smart?.plans?.[0]?.course.code ?? "",
    };
    return raw
      .filter((m) => m.status !== "COMPLETED")
      .map((m) => ({ ...m, ...(missionCourseMap.get(m.id) ?? fallback) }))
      .filter((m) => courseId === ALL_COURSES || m.courseId === courseId)
      .sort((a, b) => {
        const rank: Record<string, number> = { critical: 0, important: 1, recommended: 2 };
        return (rank[a.urgency] ?? 3) - (rank[b.urgency] ?? 3) || b.priority - a.priority;
      });
  }, [smart, missionCourseMap, courseId]);

  const filteredMissions = useMemo(() => {
    if (timeChip === "all") return todaysMissions;
    const cap = parseInt(timeChip, 10);
    const out: MissionWithCourse[] = [];
    let acc = 0;
    for (const m of todaysMissions) {
      const mins = m.estimatedMinutes ?? 20;
      if (acc + mins > cap && out.length > 0) break;
      out.push(m);
      acc += mins;
    }
    return out;
  }, [todaysMissions, timeChip]);

  // When "All courses", use the aggregated server metrics. When a single
  // course is selected, derive locally — the smart view's metrics are
  // cross-course and would misrepresent per-course progress.
  const { totalToday, doneToday } = useMemo(() => {
    if (courseId === ALL_COURSES) {
      return {
        totalToday: smart?.metrics.totalToday ?? todaysMissions.length,
        doneToday: smart?.metrics.completedToday ?? 0,
      };
    }
    const scoped = smart?.todayFocus?.missions
      ?.map((m) => missionCourseMap.get(m.id))
      ?.filter((c): c is { courseId: string; courseCode: string } => Boolean(c))
      ?.filter((c) => c.courseId === courseId);
    const total = scoped?.length ?? todaysMissions.length;
    return { totalToday: total, doneToday: 0 };
  }, [courseId, smart, todaysMissions, missionCourseMap]);
  const completionPct = totalToday === 0 ? 0 : Math.round((doneToday / Math.max(totalToday, 1)) * 100);

  const weekData = useMemo(() => {
    const days = smart?.progressData?.weeklyActivity ?? [];
    const todayIndex = days.findIndex((d) => d.isToday);
    return days.map((d) => ({
      label: d.label,
      value: d.total > 0 ? d.completed / d.total : 0,
      isToday: d.isToday,
    })).length > 0
      ? days.map((d) => ({
          label: d.label,
          value: d.total > 0 ? d.completed / d.total : 0,
          isToday: d.isToday,
        }))
      : Array.from({ length: 7 }).map((_, i) => ({
          label: ["M", "T", "W", "T", "F", "S", "S"][i],
          value: 0,
          isToday: i === (todayIndex >= 0 ? todayIndex : new Date().getDay() - 1),
        }));
  }, [smart]);

  // This-week snapshot numbers (scoped to filtered plans)
  const weekInfo = useMemo(() => {
    const missionsThisWeek = filteredPlans.flatMap((p) => p.missions ?? []);
    const exams = missionsThisWeek.filter(
      (m) => m.type === "RETAKE_PREP" || m.type === "PRACTICE_DRILL"
    ).length;
    const totalMin = missionsThisWeek.reduce((s, m) => s + (m.estimatedMinutes ?? 0), 0);
    return {
      courses: filteredPlans.length,
      exams,
      estStudyMinutes: totalMin,
    };
  }, [filteredPlans]);

  // Upcoming: next three scheduled (incomplete) missions, nearest first.
  // Uses the shared auto-scheduler so it matches Calendar / Study Plan / Tasks.
  const upcoming = useMemo(() => {
    return scheduled
      .slice()
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())
      .slice(0, 3);
  }, [scheduled]);

  // When a specific course is selected, use its readiness directly.
  // Otherwise pick the highest-scoring plan so the ring shows the student's
  // best signal across classes.
  const bestPlan = useMemo(() => {
    if (selectedPlan) return selectedPlan;
    const plans = smart?.plans ?? [];
    if (plans.length === 0) return null;
    return plans.reduce(
      (best, p) => ((p.readinessScore ?? 0) > (best.readinessScore ?? 0) ? p : best),
      plans[0]
    );
  }, [selectedPlan, smart]);

  const gpa = readinessToGpa(bestPlan?.readinessScore ?? null);

  async function start(mission: SmartMission, planCourseId: string) {
    if (!planCourseId) return;
    const topic = cleanMissionTitle(mission.title);
    try {
      const s = await startSession.mutateAsync({
        topicName: topic,
        courseId: planCourseId,
        missionId: mission.id,
      });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  if (isLoading && !smart) return <OverviewSkeleton />;

  return (
    <div className="space-y-5">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            {greetingForNow(firstName)}{" "}
            <span className="inline-block">👋</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {smart?.statusMessage ?? "Here's your academic snapshot for today."}
          </p>
        </div>
        {smart && (
          <Badge variant="outline" className="h-7 gap-1.5 border-primary/30 bg-primary/5 px-2.5 text-xs text-primary">
            <Flame className="h-3.5 w-3.5" />
            <span className="font-semibold tabular-nums">
              {smart.metrics.streakDays}-day
            </span>{" "}
            streak
          </Badge>
        )}
      </div>

      {/* Grid: 2×2 on md+, stacked on mobile */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Today's Focus */}
        <StatCard
          tone="primary"
          eyebrow="Today's Focus"
          icon={<Target className="h-4 w-4" />}
          trend={
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
              {completionPct}%
            </span>
          }
          className="xl:col-span-2"
          delay={0.02}
        >
          <div className="flex items-start gap-4">
            <RingProgress
              value={completionPct}
              size={92}
              stroke={9}
              label={`${doneToday}/${totalToday || "—"}`}
              caption="done"
            />
            <div className="min-w-0 flex-1 space-y-2.5">
              {/* Time chips */}
              <div className="flex flex-wrap gap-1.5">
                {(["15", "30", "60", "all"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setTimeChip(c)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      timeChip === c
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-muted/70"
                    )}
                  >
                    {c === "all" ? "All" : `${c}m`}
                  </button>
                ))}
              </div>

              {filteredMissions.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-xs text-success">
                  <CheckCircle2 className="h-4 w-4" />
                  Nothing due right now — enjoy the lull.
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {filteredMissions.slice(0, 3).map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => start(m, m.courseId ?? bestPlan?.course.id ?? "")}
                        disabled={startSession.isPending}
                        className="flex w-full items-center gap-2.5 rounded-lg border border-border/50 bg-background/60 px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-60"
                      >
                        <span
                          className={cn(
                            "inline-block h-2 w-2 shrink-0 rounded-full",
                            m.urgency === "critical"
                              ? "bg-destructive"
                              : m.urgency === "important"
                                ? "bg-warning"
                                : "bg-primary"
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                          {cleanMissionTitle(m.title)}
                        </span>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                          {m.estimatedMinutes ?? 20}m
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <Button
                size="sm"
                className="w-full font-semibold"
                disabled={startSession.isPending || filteredMissions.length === 0}
                onClick={() =>
                  filteredMissions[0] &&
                  start(filteredMissions[0], filteredMissions[0].courseId ?? bestPlan?.course.id ?? "")
                }
              >
                {startSession.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Start Focus Session
                  </>
                )}
              </Button>
            </div>
          </div>
        </StatCard>

        {/* This Week */}
        <StatCard
          eyebrow="This Week"
          icon={<CalendarDays className="h-4 w-4" />}
          value={
            <span>
              {Math.floor((weekInfo.estStudyMinutes || 0) / 60)}h{" "}
              <span className="text-lg font-semibold text-muted-foreground">
                {(weekInfo.estStudyMinutes || 0) % 60}m
              </span>
            </span>
          }
          caption="est. study"
          delay={0.05}
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Courses</span>
              <span className="font-semibold tabular-nums">{weekInfo.courses}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Quizzes</span>
              <span className="font-semibold tabular-nums">{weekInfo.exams}</span>
            </div>
          </div>
          <SparklineBars data={weekData} height={44} />
        </StatCard>

        {/* Upcoming */}
        <StatCard
          eyebrow="Upcoming"
          icon={<Clock className="h-4 w-4" />}
          delay={0.08}
          className="xl:col-span-2"
        >
          {upcoming.length === 0 ? (
            <EmptyMessage
              icon={<Sparkles className="h-4 w-4" />}
              title="Nothing scheduled"
              subtitle="Missions without dates will show up in your Study Plan tab."
            />
          ) : (
            <ul className="space-y-2">
              {upcoming.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <BookOpen className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{cleanMissionTitle(m.title)}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {m.courseCode} · {formatScheduledDate(m.scheduledAt, m.hasServerDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => start(m, m.courseId)}
                    disabled={startSession.isPending}
                    className="text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                  >
                    Start <ArrowRight className="ml-0.5 inline h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </StatCard>

        {/* Progress Snapshot */}
        <StatCard
          eyebrow="Progress Snapshot"
          icon={<Trophy className="h-4 w-4" />}
          tone="success"
          delay={0.11}
          trend={
            smart?.progressData?.overallTrend && (
              <TrendChip
                direction={
                  smart.progressData.overallTrend === "improving"
                    ? "up"
                    : smart.progressData.overallTrend === "declining"
                      ? "down"
                      : "flat"
                }
                label={`${Math.abs(Math.round((smart.progressData.improvementVelocity ?? 0) * 100))}%`}
              />
            )
          }
        >
          <div className="flex items-center gap-4">
            <RingProgress
              value={(bestPlan?.readinessScore ?? 0) * 100}
              size={88}
              stroke={9}
              trackClassName="text-success"
              label={gpa.letter}
              caption="Grade"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-semibold">
                {gpa.gpa.toFixed(2)}{" "}
                <span className="text-xs font-medium text-muted-foreground">
                  est. GPA
                </span>
              </p>
              {bestPlan && (
                <p className="text-[11px] font-medium text-muted-foreground">
                  {courseId === ALL_COURSES ? "Best course: " : ""}
                  <span className="text-foreground">{bestPlan.course.code}</span>
                </p>
              )}
              <p className="text-[11px] font-medium text-success">
                <TrendingUp className="mr-1 inline h-3 w-3" />
                On track for{" "}
                <span className="font-semibold">{gpa.letter}</span>
              </p>
            </div>
          </div>
        </StatCard>
      </div>
    </div>
  );
}

// ─── Subcomponents ───────────────────────────────────────────────────────

function EmptyMessage({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed border-border/60 bg-muted/30 px-3 py-2.5 text-xs">
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-muted text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="font-medium text-foreground">{title}</p>
        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

function formatScheduledDate(d: Date, hasServerDate: boolean): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  const prefix = hasServerDate ? "" : "~ ";
  if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays === 0) return `${prefix}Today`;
  if (diffDays === 1) return `${prefix}Tomorrow`;
  if (diffDays < 7) return `${prefix}${d.toLocaleDateString(undefined, { weekday: "short" })}`;
  return `${prefix}${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-64 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className={cn(
              "h-48 animate-pulse rounded-xl bg-muted/60",
              i === 0 && "xl:col-span-2",
              i === 2 && "xl:col-span-2"
            )}
          />
        ))}
      </div>
    </div>
  );
}
