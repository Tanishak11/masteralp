import { useSyncExternalStore } from "react";
import type { SmartMission, SmartPlan } from "@/lib/services/study-plan-intelligence";

/**
 * Auto-schedule missions across the current week.
 *
 * When the server doesn't attach a `targetDate` to missions (which is the
 * common case right now), the Study Plan / Calendar / Tasks tabs collapse
 * into "Unscheduled" or "Anytime" which is useless. This helper deterministic-
 * ally assigns each incomplete mission a date within the current week
 * (Mon..Sun) so every tab has a real day-by-day structure to render.
 *
 *   - Missions are sorted by urgency (critical → important → recommended),
 *     then by priority (higher first).
 *   - Missions are placed into days starting from today, wrapping forward
 *     through Sun, skipping days that already exceed the daily cap.
 *   - Daily cap scales with mode: Light=60m, Balanced=120m, Intensive=180m.
 *   - A default evening start slot is used for the calendar grid.
 *   - If a mission already has a targetDate, we respect it — we never
 *     override the server's schedule.
 */

export type PlanMode = "light" | "balanced" | "intensive";

export interface ScheduledMission extends SmartMission {
  /** Either the original targetDate (if the server set one) or an auto-
   *  scheduled date derived from the current week. */
  scheduledAt: Date;
  /** True when `scheduledAt` came from the server (respect it). */
  hasServerDate: boolean;
  /** Course info pulled from the owning plan, so every tab can deep-link
   *  without re-joining. */
  courseId: string;
  courseCode: string;
  courseTitle: string;
}

const DAILY_CAP_MINUTES: Record<PlanMode, number> = {
  light: 60,
  balanced: 120,
  intensive: 180,
};

const URGENCY_RANK: Record<string, number> = {
  critical: 0,
  important: 1,
  recommended: 2,
};

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function mondayOfThisWeek(): Date {
  const d = startOfToday();
  const day = (d.getDay() + 6) % 7; // Mon=0..Sun=6
  d.setDate(d.getDate() - day);
  return d;
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

/** Default time-of-day (minutes since midnight) based on urgency.
 *  Used by the calendar grid so blocks don't pile up at the same hour. */
export function defaultStartMinutes(urgency: string): number {
  if (urgency === "critical") return 17 * 60; // 5 PM
  if (urgency === "important") return 18 * 60; // 6 PM
  return 19 * 60; // 7 PM
}

/**
 * Build the scheduled view of all missions across all plans.
 */
export function buildScheduledMissions(
  plans: SmartPlan[],
  mode: PlanMode = "balanced"
): ScheduledMission[] {
  const cap = DAILY_CAP_MINUTES[mode] ?? DAILY_CAP_MINUTES.balanced;

  // Flatten and attach course info, filter out completed.
  type WithCourse = SmartMission & {
    courseId: string;
    courseCode: string;
    courseTitle: string;
  };
  const all: WithCourse[] = [];
  for (const p of plans) {
    for (const m of p.missions ?? []) {
      if (m.status === "COMPLETED") continue;
      all.push({
        ...m,
        courseId: p.course.id,
        courseCode: p.course.code,
        courseTitle: p.course.title,
      });
    }
  }

  // Sort: server-dated first (so they claim their slots), then by urgency/priority.
  all.sort((a, b) => {
    const ha = a.targetDate ? 0 : 1;
    const hb = b.targetDate ? 0 : 1;
    if (ha !== hb) return ha - hb;
    const ua = URGENCY_RANK[a.urgency] ?? 9;
    const ub = URGENCY_RANK[b.urgency] ?? 9;
    if (ua !== ub) return ua - ub;
    return b.priority - a.priority;
  });

  // Track minutes already scheduled per day-of-week index (Mon=0..Sun=6)
  // within the current week only.
  const weekStart = mondayOfThisWeek();
  const today = startOfToday();
  const todayIdx = Math.min(
    6,
    Math.max(0, Math.floor((today.getTime() - weekStart.getTime()) / 86_400_000))
  );
  const dayMinutes = new Array<number>(7).fill(0);

  // First pass: consume server-dated missions so we can compute the
  // remaining work budget accurately.
  const serverDated: { m: SmartMission & { courseId: string; courseCode: string; courseTitle: string }; day: number }[] = [];
  const undated: (SmartMission & { courseId: string; courseCode: string; courseTitle: string })[] = [];
  for (const m of all) {
    if (m.targetDate) {
      const d = new Date(m.targetDate);
      const diff = Math.floor((d.getTime() - weekStart.getTime()) / 86_400_000);
      if (diff >= 0 && diff <= 6) {
        dayMinutes[diff] += Math.max(10, m.estimatedMinutes ?? 25);
      }
      serverDated.push({ m, day: Math.max(0, Math.min(6, diff)) });
    } else {
      undated.push(m);
    }
  }

  // Distribute undated missions evenly across remaining days (today..Sun)
  // using a round-robin that respects both per-day cap and a soft target
  // derived from total remaining work. This prevents the "all on today"
  // pile-up when one day's cap could absorb everything.
  const remainingDays: number[] = [];
  for (let i = todayIdx; i < 7; i++) remainingDays.push(i);
  if (remainingDays.length === 0) remainingDays.push(6);

  const undatedMinutesTotal = undated.reduce(
    (s, m) => s + Math.max(10, m.estimatedMinutes ?? 25),
    0
  );
  const softTarget = Math.ceil(undatedMinutesTotal / remainingDays.length);

  // Sort undated by urgency so critical items land on earlier days first.
  undated.sort((a, b) => {
    const ua = URGENCY_RANK[a.urgency] ?? 9;
    const ub = URGENCY_RANK[b.urgency] ?? 9;
    if (ua !== ub) return ua - ub;
    return b.priority - a.priority;
  });

  const out: ScheduledMission[] = [];

  // Re-insert server-dated missions (they keep their dates).
  for (const { m } of serverDated) {
    out.push({ ...m, scheduledAt: new Date(m.targetDate!), hasServerDate: true });
  }

  // Place missions by picking whichever remaining day has the lightest
  // current load. This spreads undated work evenly across remaining days
  // rather than packing it all onto today. Ties break toward the earlier
  // day so high-urgency missions (processed first) land sooner.
  void softTarget; // kept for potential future weighting
  for (const m of undated) {
    const mins = Math.max(10, m.estimatedMinutes ?? 25);

    const under = remainingDays.filter((i) => dayMinutes[i] + mins <= cap);
    const pool = under.length > 0 ? under : remainingDays;
    const chosen = pool.reduce(
      (best, i) => (dayMinutes[i] < dayMinutes[best] ? i : best),
      pool[0]
    );

    dayMinutes[chosen] += mins;
    const date = addDays(weekStart, chosen);
    const slot = defaultStartMinutes(m.urgency);
    date.setHours(Math.floor(slot / 60), slot % 60, 0, 0);
    out.push({ ...m, scheduledAt: date, hasServerDate: false });
  }

  // Sort within each day by urgency so today's list has the most important first.
  out.sort((a, b) => {
    const diff = a.scheduledAt.getTime() - b.scheduledAt.getTime();
    if (diff !== 0) return diff;
    return (URGENCY_RANK[a.urgency] ?? 9) - (URGENCY_RANK[b.urgency] ?? 9);
  });

  return out;
}

/** Group missions by weekday index (0=Mon..6=Sun). */
export function groupByWeekday(
  scheduled: ScheduledMission[]
): ScheduledMission[][] {
  const weekStart = mondayOfThisWeek();
  const buckets: ScheduledMission[][] = [[], [], [], [], [], [], []];
  for (const m of scheduled) {
    const diff = Math.floor(
      (m.scheduledAt.getTime() - weekStart.getTime()) / 86_400_000
    );
    if (diff >= 0 && diff <= 6) buckets[diff].push(m);
  }
  return buckets;
}

/** Index of current weekday (Mon=0..Sun=6). */
export function currentWeekdayIndex(): number {
  return (new Date().getDay() + 6) % 7;
}

// ─── Shared plan-mode preference ────────────────────────────────────────
//
// Single source of truth for the student's plan mode across every tab that
// consumes the auto-schedule (Overview, Study Plan, Calendar, Tasks).
// Backed by localStorage + a BroadcastChannel-style cross-instance subscribe
// so flipping Balanced→Intensive on the Study Plan tab immediately re-balances
// Calendar and Tasks without a reload.

const PLAN_MODE_KEY = "masteralp:plan-mode";
const PLAN_MODE_EVENT = "masteralp:plan-mode-change";

function readPlanModeSnapshot(): PlanMode {
  if (typeof window === "undefined") return "balanced";
  try {
    const raw = window.localStorage.getItem(PLAN_MODE_KEY);
    if (!raw) return "balanced";
    const v = JSON.parse(raw) as PlanMode;
    if (v === "light" || v === "balanced" || v === "intensive") return v;
  } catch {
    /* ignore */
  }
  return "balanced";
}

function subscribePlanMode(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener("storage", handler);
  window.addEventListener(PLAN_MODE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PLAN_MODE_EVENT, handler);
  };
}

/** Reactive reader — every tab subscribes via useSyncExternalStore. */
export function usePlanMode(): PlanMode {
  return useSyncExternalStore(
    subscribePlanMode,
    readPlanModeSnapshot,
    () => "balanced"
  );
}

/** Setter — writes localStorage and notifies all subscribers in this tab. */
export function setPlanModePreference(mode: PlanMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAN_MODE_KEY, JSON.stringify(mode));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(PLAN_MODE_EVENT));
}
