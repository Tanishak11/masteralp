"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sparkles,
  Play,
  Coffee,
  Clock,
  ChevronDown,
  Flame,
  Scale,
  Leaf,
  Loader2,
  Pencil,
  Check,
} from "lucide-react";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useStartSession } from "@/hooks/use-session";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SmartMission, SmartPlan } from "@/lib/services/study-plan-intelligence";
import {
  buildScheduledMissions,
  groupByWeekday,
  currentWeekdayIndex,
  usePlanMode,
  setPlanModePreference,
  type PlanMode as AutoMode,
  type ScheduledMission,
} from "./auto-schedule";
import { useCourseFilter, ALL_COURSES } from "./course-filter";

// ─── localStorage-backed preference ──────────────────────────────────────

function usePreference<T>(key: string, initial: T): [T, (v: T) => void] {
  const eventName = `${key}:change`;
  const read = useCallback((): T => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      /* ignore */
    }
    return initial;
  }, [initial, key]);
  const subscribe = useCallback(
    (cb: () => void) => {
      if (typeof window === "undefined") return () => {};
      const handler = () => cb();
      window.addEventListener("storage", handler);
      window.addEventListener(eventName, handler);
      return () => {
        window.removeEventListener("storage", handler);
        window.removeEventListener(eventName, handler);
      };
    },
    [eventName]
  );
  const value = useSyncExternalStore(subscribe, read, () => initial);
  const update = useCallback(
    (v: T) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new Event(eventName));
    },
    [key, eventName]
  );
  return [value, update];
}

// ─── Plan modes ──────────────────────────────────────────────────────────

type PlanMode = AutoMode;

const PLAN_MODES: { id: PlanMode; label: string; icon: React.ElementType; desc: string }[] = [
  { id: "light", label: "Light", icon: Leaf, desc: "~1 hour a day — low pressure" },
  { id: "balanced", label: "Balanced", icon: Scale, desc: "~2 hours a day — steady growth" },
  { id: "intensive", label: "Intensive", icon: Flame, desc: "~3 hours a day — push ahead" },
];

// ─── Helpers ─────────────────────────────────────────────────────────────

const WEEKDAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function cleanTitle(title: string) {
  return title.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "");
}

function fmtDuration(minutes: number) {
  if (!minutes) return "0m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ─── Component ───────────────────────────────────────────────────────────

export function StudyPlanTab() {
  const router = useRouter();

  const { data: smart, isLoading } = useStudyPlan();
  const startSession = useStartSession();

  const planMode = usePlanMode();
  const setPlanMode = setPlanModePreference;
  const [weeklyGoal, setWeeklyGoal] = usePreference<number>("masteralp:weekly-goal-hours", 15);
  const [editingGoal, setEditingGoal] = useState(false);
  const [draftGoal, setDraftGoal] = useState<string>("");

  const { courseId, filteredPlans, selectedPlan } = useCourseFilter(smart?.plans ?? []);
  const plans = useMemo(() => smart?.plans ?? [], [smart]);
  // When "All", schedule across every enrolled course so each day shows
  // the combined load. When a specific course is selected, schedule just
  // that course — same behavior as before.
  const schedulingPlans: SmartPlan[] = useMemo(
    () => (courseId === ALL_COURSES ? plans : filteredPlans),
    [courseId, filteredPlans, plans]
  );

  // Auto-schedule missions across the current week so the day-by-day
  // accordion actually populates.
  const scheduled = useMemo(
    () => buildScheduledMissions(schedulingPlans, planMode),
    [schedulingPlans, planMode]
  );
  const missionsByDay = useMemo(() => groupByWeekday(scheduled), [scheduled]);

  // Sum estimated weekly study minutes for the weekly goal bar
  const weeklyPlannedMinutes = useMemo(
    () => scheduled.reduce((s, m) => s + (m.estimatedMinutes ?? 0), 0),
    [scheduled]
  );

  const weeklyCompletedMinutes = useMemo(() => {
    const days = smart?.progressData.weeklyActivity ?? [];
    const total = scheduled.length;
    const avgMinutes =
      total > 0 ? Math.min(45, Math.max(15, weeklyPlannedMinutes / total)) : 25;
    return days.reduce((s, d) => s + d.completed * avgMinutes, 0);
  }, [smart, weeklyPlannedMinutes, scheduled]);

  const todayIdx = currentWeekdayIndex();

  // Look up the owning course for a mission so Start works in "All" mode too.
  const missionCourseMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of plans) for (const m of p.missions ?? []) map.set(m.id, p.course.id);
    return map;
  }, [plans]);

  // ── Handlers ──
  async function start(m: SmartMission) {
    const cid = missionCourseMap.get(m.id) ?? selectedPlan?.course.id ?? plans[0]?.course.id;
    if (!cid) return;
    const topic = cleanTitle(m.title);
    try {
      const s = await startSession.mutateAsync({
        topicName: topic,
        courseId: cid,
        missionId: m.id,
      });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  function commitGoal() {
    const n = parseInt(draftGoal, 10);
    if (!Number.isNaN(n) && n > 0 && n <= 80) setWeeklyGoal(n);
    setEditingGoal(false);
  }

  if (isLoading && !smart) return <PlanSkeleton />;

  if (plans.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-card/50 p-10 text-center">
        <Sparkles className="mx-auto mb-3 h-8 w-8 text-primary/60" />
        <h3 className="font-semibold">Your personalized plan is warming up</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Once your professor uploads materials, MasterAlp will build your day-by-day mastery plan
          and it will show up here.
        </p>
      </div>
    );
  }

  const scopeLabel =
    courseId === ALL_COURSES
      ? `Balanced across your ${plans.length} ${plans.length === 1 ? "course" : "courses"}`
      : `Scoped to ${selectedPlan?.course.code ?? "your course"}`;

  return (
    <div className="space-y-5">
      {/* Heading */}
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Your Personalized Plan</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          AI-optimized for your goals and schedule. {scopeLabel}.
        </p>
      </div>

      {/* Plan-mode + weekly goal */}
      <div className="grid gap-3 md:grid-cols-[1fr_340px]">
        {/* Mode picker */}
        <div className="rounded-xl border border-border/50 bg-card p-2">
          <div className="flex items-center gap-2">
            {PLAN_MODES.map((m) => {
              const Icon = m.icon;
              const active = planMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPlanMode(m.id)}
                  className={cn(
                    "group relative flex-1 rounded-lg px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted/40 text-foreground hover:bg-muted/60"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={cn("h-4 w-4", active ? "text-primary-foreground" : "text-muted-foreground")} />
                    <span className="text-sm font-semibold">{m.label}</span>
                  </div>
                  <p
                    className={cn(
                      "mt-0.5 text-[11px]",
                      active ? "text-primary-foreground/80" : "text-muted-foreground"
                    )}
                  >
                    {m.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Weekly goal */}
        <div className="rounded-xl border border-border/50 bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Weekly Goal
            </span>
            <button
              type="button"
              onClick={() => {
                setDraftGoal(String(weeklyGoal));
                setEditingGoal((v) => !v);
              }}
              className="text-xs font-semibold text-primary hover:underline"
            >
              {editingGoal ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1">
            {editingGoal ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={draftGoal}
                  onChange={(e) => setDraftGoal(e.target.value)}
                  onBlur={commitGoal}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitGoal();
                    if (e.key === "Escape") setEditingGoal(false);
                  }}
                  autoFocus
                  className="w-16 rounded-md border border-border bg-background px-2 py-1 text-lg font-semibold tabular-nums"
                />
                <span className="text-sm text-muted-foreground">hours</span>
              </div>
            ) : (
              <>
                <span className="text-2xl font-semibold tabular-nums">{weeklyGoal}</span>
                <span className="text-sm text-muted-foreground">hours</span>
              </>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-500"
              style={{
                width: `${Math.min(100, (weeklyCompletedMinutes / (weeklyGoal * 60)) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {fmtDuration(Math.round(weeklyCompletedMinutes))} done · estimated from completed missions
          </p>
        </div>
      </div>

      {/* Daily breakdown */}
      <div className="space-y-2">
        {missionsByDay.map((list, i) => {
          const dayMinutes = list.reduce((s, m) => s + (m.estimatedMinutes ?? 0), 0);
          const isToday = i === todayIdx;
          return (
            <DaySection
              key={i}
              dayIndex={i}
              isToday={isToday}
              missions={list}
              totalMinutes={dayMinutes}
              isStarting={startSession.isPending}
              onStart={start}
            />
          );
        })}
      </div>

      {/* Info footer — be honest that we derived the schedule */}
      <div className="flex items-start gap-2 rounded-lg border border-border/40 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <p>
          Days without server-set deadlines are auto-scheduled across the week based on
          urgency and your plan mode. Switch modes above to re-balance the load.
        </p>
      </div>

      {/* Freshness */}
      {smart?.freshness?.isStale && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          Refreshing your plan based on recent activity…
        </div>
      )}
    </div>
  );
}

// ─── Day section ─────────────────────────────────────────────────────────

interface DaySectionProps {
  dayIndex: number;
  isToday: boolean;
  missions: ScheduledMission[];
  totalMinutes: number;
  isStarting: boolean;
  onStart: (m: SmartMission) => void;
}

function DaySection({
  dayIndex,
  isToday,
  missions,
  totalMinutes,
  isStarting,
  onStart,
}: DaySectionProps) {
  const [open, setOpen] = useState(isToday);
  const label = WEEKDAY_LABELS[dayIndex];
  const shortLabel = WEEKDAY_SHORT[dayIndex];

  // insert synthetic break rows between long stretches
  const withBreaks: (SmartMission | { __break: true; id: string })[] = [];
  let acc = 0;
  for (const m of missions) {
    if (acc > 0 && acc > 90) {
      withBreaks.push({ __break: true, id: `break-${dayIndex}-${withBreaks.length}` });
      acc = 0;
    }
    withBreaks.push(m);
    acc += m.estimatedMinutes ?? 0;
  }

  return (
    <motion.section
      layout
      className={cn(
        "overflow-hidden rounded-xl border transition-colors",
        isToday
          ? "border-primary/40 bg-gradient-to-br from-primary/[0.06] to-card shadow-sm"
          : "border-border/50 bg-card"
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
      >
        <div
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
            isToday ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          {shortLabel}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">{label}</h3>
            {isToday && (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
            )}
            {isToday && (
              <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
                Today
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {missions.length} {missions.length === 1 ? "task" : "tasks"}
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
          {fmtDuration(totalMinutes)}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-1 border-t border-border/40 px-2 py-2">
              {withBreaks.length === 0 && (
                <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                  No tasks — free day.
                </p>
              )}
              {withBreaks.map((item) => {
                if ("__break" in item) {
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 px-3 py-2 text-[11px] font-medium text-muted-foreground/80"
                    >
                      <Coffee className="h-3.5 w-3.5" />
                      <span>Break</span>
                      <span className="ml-auto tabular-nums">15m</span>
                    </div>
                  );
                }
                const m = item;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onStart(m)}
                    disabled={isStarting}
                    className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/50 disabled:opacity-60 focus-visible:outline-none focus-visible:bg-muted/60"
                  >
                    <span
                      className={cn(
                        "mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full",
                        m.urgency === "critical"
                          ? "bg-destructive"
                          : m.urgency === "important"
                            ? "bg-warning"
                            : "bg-primary"
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium">{cleanTitle(m.title)}</p>
                        {"courseCode" in m && typeof (m as { courseCode?: string }).courseCode === "string" && (
                          <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px] font-normal">
                            {(m as { courseCode: string }).courseCode}
                          </Badge>
                        )}
                      </div>
                      {m.whyShown && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {m.whyShown}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      <span className="tabular-nums">
                        {m.estimatedMinutes ?? 20}m
                      </span>
                    </div>
                    <Play className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

// ─── Skeleton ───────────────────────────────────────────────────────────

function PlanSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-10 w-1/3 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-3 md:grid-cols-[1fr_340px]">
        <div className="h-16 animate-pulse rounded-xl bg-muted/60" />
        <div className="h-16 animate-pulse rounded-xl bg-muted/60" />
      </div>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />
      ))}
    </div>
  );
}

