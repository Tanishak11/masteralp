"use client";

import { useMemo } from "react";
import {
  Clock,
  Zap,
  PieChart,
  TrendingUp,
  TrendingDown,
  Minus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useCourseFilter, ALL_COURSES } from "./course-filter";
import { StatCard, TrendChip } from "./primitives/stat-card";
import { LineSparkline } from "./primitives/sparkline";
import { DonutChart, DonutLegend, type DonutSlice } from "./primitives/donut-chart";
import { RingProgress } from "./primitives/ring-progress";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";

function gradeFromScore(score: number | null | undefined): { letter: string; className: string } {
  const s = Math.max(0, Math.min(1, score ?? 0));
  if (s >= 0.93) return { letter: "A", className: "text-success" };
  if (s >= 0.9) return { letter: "A-", className: "text-success" };
  if (s >= 0.87) return { letter: "B+", className: "text-info" };
  if (s >= 0.83) return { letter: "B", className: "text-info" };
  if (s >= 0.8) return { letter: "B-", className: "text-info" };
  if (s >= 0.77) return { letter: "C+", className: "text-warning" };
  if (s >= 0.73) return { letter: "C", className: "text-warning" };
  if (s >= 0.7) return { letter: "C-", className: "text-warning" };
  if (s >= 0.6) return { letter: "D", className: "text-destructive" };
  return { letter: "—", className: "text-muted-foreground" };
}

function fmtHours(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.max(0, min - h * 60);
  return { h, m };
}

export function AnalyticsTab() {
  const { data: smart, isLoading } = useStudyPlan();
  const { courseId, filteredPlans } = useCourseFilter(smart?.plans ?? []);

  // ── Study time estimate ──
  const weeklyActivity = useMemo(
    () => smart?.progressData.weeklyActivity ?? [],
    [smart]
  );
  const studyMinutes = useMemo(() => {
    const completed = weeklyActivity.reduce((s, d) => s + d.completed, 0);
    // Average minutes per mission — use avg of todayFocus or sensible default
    const avgMin =
      (smart?.todayFocus && smart.todayFocus.totalCount > 0
        ? Math.round(smart.todayFocus.estimatedMinutes / Math.max(1, smart.todayFocus.totalCount))
        : 25);
    return completed * avgMin;
  }, [weeklyActivity, smart]);

  const studyTrendValues = useMemo(() => {
    const avgMin =
      (smart?.todayFocus && smart.todayFocus.totalCount > 0
        ? Math.round(smart.todayFocus.estimatedMinutes / Math.max(1, smart.todayFocus.totalCount))
        : 25);
    return weeklyActivity.map((d) => d.completed * avgMin);
  }, [weeklyActivity, smart]);

  const trendDir: "up" | "down" | "flat" = (() => {
    const v = smart?.progressData.improvementVelocity ?? 0;
    if (v > 0.02) return "up";
    if (v < -0.02) return "down";
    return "flat";
  })();

  // ── Productivity Score ──
  const productivity = useMemo(() => {
    const calibration = Math.max(0, Math.min(1, smart?.metrics.calibrationScore ?? 0.5));
    const completion =
      (smart?.metrics.completedToday ?? 0) / Math.max(1, smart?.metrics.totalToday ?? 1);
    const streakBoost = 1 + Math.min(0.25, (smart?.metrics.streakDays ?? 0) / 14);
    const raw = calibration * 0.5 + completion * 0.5;
    return Math.round(Math.min(100, raw * 100 * streakBoost));
  }, [smart]);

  // ── Time distribution (by mission type) ──
  const distribution = useMemo((): DonutSlice[] => {
    const all: SmartMission[] = filteredPlans.flatMap((p) => p.missions ?? []);
    const counts = {
      study: 0,
      practice: 0,
      review: 0,
      fill: 0,
    };
    for (const m of all) {
      const t = (m.type ?? "").toUpperCase();
      if (t.includes("MICRO_LESSON")) counts.study += 1;
      else if (t.includes("PRACTICE_DRILL") || t.includes("BOSS_ROUND")) counts.practice += 1;
      else if (t.includes("REVIEW") || t.includes("RETAKE")) counts.review += 1;
      else counts.fill += 1;
    }
    return [
      { label: "Study", value: counts.study, colorClass: "text-primary" },
      { label: "Practice", value: counts.practice, colorClass: "text-info" },
      { label: "Review", value: counts.review, colorClass: "text-warning" },
      { label: "Gap-fill", value: counts.fill, colorClass: "text-success" },
    ];
  }, [filteredPlans]);

  const distributionTotal = distribution.reduce((s, x) => s + x.value, 0);

  // ── Course performance (always show every course so the student sees
  // how each class compares, even when a filter is applied elsewhere) ──
  const coursePerf = useMemo(() => {
    return (smart?.plans ?? []).map((p) => {
      const topics = (smart?.topicMastery ?? []).filter((t) => t.courseId === p.course.id);
      const trend =
        topics.length === 0
          ? 0
          : topics.reduce((s, t) => s + t.improvementTrend, 0) / topics.length;
      return {
        courseId: p.course.id,
        code: p.course.code,
        title: p.course.title,
        readiness: p.readinessScore ?? 0,
        trend,
        highlighted: courseId !== ALL_COURSES && p.course.id === courseId,
      };
    });
  }, [smart, courseId]);

  const { h, m } = fmtHours(studyMinutes);

  if (isLoading && !smart) return <AnalyticsSkeleton />;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        {/* Study time */}
        <StatCard
          tone="primary"
          eyebrow="Study Time"
          icon={<Clock className="h-4 w-4" />}
          trend={
            <TrendChip
              direction={trendDir}
              label={`${Math.abs(Math.round((smart?.progressData.improvementVelocity ?? 0) * 100))}%`}
            />
          }
          value={
            <span>
              {h}
              <span className="text-2xl font-semibold text-muted-foreground">h </span>
              {m}
              <span className="text-2xl font-semibold text-muted-foreground">m</span>
            </span>
          }
          caption="est. this week"
        >
          <div className="-mx-1">
            <LineSparkline data={studyTrendValues.length > 0 ? studyTrendValues : [0, 0, 0, 0, 0, 0, 0]} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Estimated from completed missions × avg minutes.
          </p>
        </StatCard>

        {/* Productivity */}
        <StatCard
          tone="success"
          eyebrow="Productivity Score"
          icon={<Zap className="h-4 w-4" />}
        >
          <div className="flex items-center gap-4">
            <RingProgress
              value={productivity}
              size={96}
              stroke={10}
              trackClassName="text-success"
              label={`${productivity}`}
              caption="score"
            />
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="font-semibold text-success">
                {productivity >= 80 ? "Great work!" : productivity >= 60 ? "Solid rhythm." : "Build momentum."}
              </p>
              <p className="text-muted-foreground">
                Calibration × completion × streak — stays high when you finish what you plan
                and call your confidence honestly.
              </p>
            </div>
          </div>
        </StatCard>

        {/* Time distribution */}
        <StatCard eyebrow="Time Distribution" icon={<PieChart className="h-4 w-4" />}>
          {distributionTotal === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              No missions yet.
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <DonutChart
                slices={distribution}
                size={128}
                stroke={14}
                centerLabel={distributionTotal}
                centerCaption="missions"
              />
              <div className="min-w-0 flex-1">
                <DonutLegend slices={distribution} />
              </div>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            Share of your plan by mission type.
          </p>
        </StatCard>

        {/* Course performance */}
        <StatCard eyebrow="Course Performance" icon={<TrendingUp className="h-4 w-4" />}>
          {coursePerf.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              Courses will appear here once you enroll.
            </div>
          ) : (
            <ul className="-mx-1 divide-y divide-border/40">
              {coursePerf.map((c) => {
                const g = gradeFromScore(c.readiness);
                const trendDir: "up" | "down" | "flat" =
                  c.trend > 0.02 ? "up" : c.trend < -0.02 ? "down" : "flat";
                const TrendIcon =
                  trendDir === "up" ? TrendingUp : trendDir === "down" ? TrendingDown : Minus;
                return (
                  <li
                    key={c.courseId}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-1 py-2.5 text-sm",
                      c.highlighted && "bg-primary/5 ring-1 ring-primary/30"
                    )}
                  >
                    <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-base font-bold", g.className)}>
                      {g.letter}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.code}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{c.title}</p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {Math.round(c.readiness * 100)}%
                    </span>
                    <TrendIcon
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        trendDir === "up" && "text-success",
                        trendDir === "down" && "text-destructive",
                        trendDir === "flat" && "text-muted-foreground"
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </StatCard>
      </div>
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-56 animate-pulse rounded-xl bg-muted/60" />
      ))}
    </div>
  );
}
