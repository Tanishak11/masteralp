"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  CheckCircle2,
  TrendingUp,
  Minus,
  Layers,
  Play,
  Loader2,
  AlertTriangle,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useStartSession } from "@/hooks/use-session";
import {
  useStudentMastery,
  type ConceptMasteryRow,
  type TopicMasteryRow,
} from "@/hooks/use-student-mastery";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";
import { useCourseFilter, ALL_COURSES } from "./course-filter";

type ViewMode = "bar" | "ring";

// ─── Unified item type ──────────────────────────────────────────────────

interface TopicItem {
  /** Stable id: `conceptId` or `topicId` or a synthetic `mission:{id}`. */
  id: string;
  name: string;
  /** 0..1 readiness/mastery score. */
  score: number;
  /** Display level (Proficient / Developing / etc.) */
  level: string;
  levelKey: string; // lowercased for color map
  hasMisconceptions: boolean;
  isUnstable: boolean;
  practiceCount: number;
  lastAssessedAt: string | null;
  source: "concept" | "topic" | "mission";
}

interface CourseGroup {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  items: TopicItem[];
}

// ─── Color maps ─────────────────────────────────────────────────────────

const BAR_COLOR: Record<string, string> = {
  mastered: "bg-success",
  proficient: "bg-info",
  developing: "bg-warning",
  beginning: "bg-warning/80",
  misconception: "bg-destructive",
  not_started: "bg-muted-foreground/30",
  unstable: "bg-warning/80",
  learning: "bg-primary",
  strong: "bg-success/80",
};

const RING_COLOR: Record<string, string> = {
  mastered: "bg-success text-success-foreground",
  proficient: "bg-info text-info-foreground",
  developing: "bg-warning text-warning-foreground",
  beginning: "bg-warning/80 text-warning-foreground",
  misconception: "bg-destructive text-destructive-foreground",
  not_started: "bg-muted text-muted-foreground",
  unstable: "bg-warning/80 text-warning-foreground",
  learning: "bg-primary text-primary-foreground",
  strong: "bg-success/80 text-success-foreground",
};

function prettyLevel(level: string) {
  return level
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

function levelKey(level: string): string {
  return level.toLowerCase().replace(/\s+/g, "_");
}

function cleanTopicName(s: string) {
  return s.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "").trim();
}

// ─── Transforms ─────────────────────────────────────────────────────────

function conceptToItem(c: ConceptMasteryRow): TopicItem {
  return {
    id: c.id,
    name: c.concept?.name ?? "Untitled concept",
    score: Math.max(0, Math.min(1, (c.score ?? 0) / 100)), // DB score is 0..100
    level: prettyLevel(c.level),
    levelKey: levelKey(c.level),
    hasMisconceptions: c.hasMisconceptions,
    isUnstable: c.isUnstable,
    practiceCount: c.responseCount ?? 0,
    lastAssessedAt: c.lastAssessedAt,
    source: "concept",
  };
}

function topicToItem(t: TopicMasteryRow): TopicItem {
  return {
    id: t.id,
    name: t.topic?.name ?? "Untitled topic",
    score: Math.max(0, Math.min(1, (t.score ?? 0) / 100)),
    level: prettyLevel(t.level),
    levelKey: levelKey(t.level),
    hasMisconceptions: t.hasMisconceptions,
    isUnstable: t.isUnstable,
    practiceCount: t.responseCount ?? 0,
    lastAssessedAt: t.lastAssessedAt,
    source: "topic",
  };
}

/** Synthesize items from missions when the server has no mastery rows yet.
 *  Gives the tab something useful on day 1. */
function missionsToItems(
  missions: SmartMission[]
): TopicItem[] {
  const seen = new Map<string, TopicItem>();
  for (const m of missions) {
    const name = cleanTopicName(m.title);
    if (!name) continue;
    if (seen.has(name)) continue;
    const rawScore = typeof m.masteryScore === "number" ? m.masteryScore : 0;
    const score = Math.max(0, Math.min(1, rawScore > 1 ? rawScore / 100 : rawScore));
    const level =
      score >= 0.85 ? "Mastered" : score >= 0.7 ? "Proficient" : score >= 0.4 ? "Developing" : "Not started";
    seen.set(name, {
      id: `mission:${m.id}`,
      name,
      score,
      level,
      levelKey: levelKey(level),
      hasMisconceptions: m.type === "MISCONCEPTION_CORRECTION",
      isUnstable: false,
      practiceCount: 0,
      lastAssessedAt: null,
      source: "mission",
    });
  }
  return Array.from(seen.values());
}

// ─── Component ──────────────────────────────────────────────────────────

export function TopicsTab() {
  const router = useRouter();
  const { data: smart, isLoading: loadingPlan } = useStudyPlan();
  const { courseId: filterCourseId, filteredPlans } = useCourseFilter(smart?.plans ?? []);
  const { data: mastery, isLoading: loadingMastery } = useStudentMastery(
    filterCourseId === ALL_COURSES ? undefined : filterCourseId
  );
  const startSession = useStartSession();

  const [viewMode, setViewMode] = useState<ViewMode>("bar");
  const [openCourses, setOpenCourses] = useState<Set<string>>(new Set());

  const courses: CourseGroup[] = useMemo(() => {
    const plans = filteredPlans;
    const concepts = mastery?.concepts ?? [];
    const topics = mastery?.topics ?? [];

    const byCourse = new Map<string, CourseGroup>();
    for (const p of plans) {
      byCourse.set(p.course.id, {
        courseId: p.course.id,
        courseCode: p.course.code,
        courseTitle: p.course.title,
        items: [],
      });
    }

    // Prefer concept-level rows (more granular than topic-level).
    for (const c of concepts) {
      const g = byCourse.get(c.courseId);
      if (!g) continue;
      g.items.push(conceptToItem(c));
    }
    // Fall back to topic-level rows when no concepts exist for that course.
    for (const t of topics) {
      const g = byCourse.get(t.courseId);
      if (!g || g.items.length > 0) continue;
      g.items.push(topicToItem(t));
    }
    // Final fallback: synthesize from missions so the tab isn't empty
    // before the student has completed any responses.
    for (const p of plans) {
      const g = byCourse.get(p.course.id);
      if (!g || g.items.length > 0) continue;
      g.items = missionsToItems(p.missions ?? []);
    }

    // Stable sort: weakest first, then name
    for (const g of byCourse.values()) {
      g.items.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
    }
    return Array.from(byCourse.values()).filter((g) => g.items.length > 0);
  }, [filteredPlans, mastery]);

  const filtered = courses;

  function toggleCourse(id: string) {
    setOpenCourses((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function practiceTopic(courseId: string, name: string) {
    try {
      const s = await startSession.mutateAsync({ topicName: name, courseId });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  const isLoading = loadingPlan || loadingMastery;

  if (isLoading && !smart) return <TopicsSkeleton />;

  if (courses.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-card/60 p-10 text-center">
        <Layers className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
        <h3 className="font-semibold">Topic mastery will show up here</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          As you complete assessments and sessions, each topic&rsquo;s mastery score will build up
          in this tab.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-muted-foreground">
          {filterCourseId === ALL_COURSES
            ? "All your topics"
            : `Topics in ${courses[0]?.courseCode ?? "selected course"}`}
        </h2>
        <div className="ml-auto inline-flex rounded-lg border border-border/50 bg-card p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setViewMode("bar")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              viewMode === "bar" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            Bars
          </button>
          <button
            type="button"
            onClick={() => setViewMode("ring")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              viewMode === "ring" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            Compact
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <SummaryStrip courses={filtered} />

      {/* Course groups */}
      <div className="space-y-3">
        {filtered.map((c) => {
          // Auto-expand when a single course is in scope.
          const isOpen = openCourses.has(c.courseId) || filtered.length === 1;
          const avg =
            c.items.reduce((s, t) => s + t.score, 0) / Math.max(1, c.items.length);
          const mastered = c.items.filter((t) => t.score >= 0.85).length;
          const misconceptions = c.items.filter((t) => t.hasMisconceptions).length;
          return (
            <section
              key={c.courseId}
              className="overflow-hidden rounded-xl border border-border/50 bg-card"
            >
              <button
                type="button"
                onClick={() => toggleCourse(c.courseId)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-expanded={isOpen}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold">{c.courseTitle}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {c.items.length} {c.items.length === 1 ? "topic" : "topics"} · {mastered} mastered
                    {misconceptions > 0 && ` · ${misconceptions} misconception${misconceptions === 1 ? "" : "s"}`}
                  </p>
                </div>
                <div className="w-40 shrink-0">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
                    <span>Mastery</span>
                    <span className="tabular-nums text-foreground">{Math.round(avg * 100)}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all duration-500"
                      style={{ width: `${Math.round(avg * 100)}%` }}
                    />
                  </div>
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    isOpen && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <ul className="divide-y divide-border/40 border-t border-border/40">
                      {c.items.map((t) => (
                        <TopicRow
                          key={t.id}
                          item={t}
                          viewMode={viewMode}
                          isStarting={startSession.isPending}
                          onPractice={() => practiceTopic(c.courseId, t.name)}
                        />
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
      </div>

      {/* Data source note */}
      {!mastery?.concepts?.length && !mastery?.topics?.length && (
        <div className="flex items-start gap-2 rounded-lg border border-border/40 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <p>
            Showing topics derived from your study plan. Real mastery scores populate as you
            complete assessments and practice sessions.
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Summary strip ──────────────────────────────────────────────────────

function SummaryStrip({ courses }: { courses: CourseGroup[] }) {
  const all = courses.flatMap((c) => c.items);
  const total = all.length;
  const mastered = all.filter((t) => t.score >= 0.85).length;
  const developing = all.filter((t) => t.score >= 0.4 && t.score < 0.85).length;
  const notStarted = all.filter((t) => t.score < 0.4).length;
  const misconceptions = all.filter((t) => t.hasMisconceptions).length;
  if (total === 0) return null;
  return (
    <div className="grid gap-2 rounded-xl border border-border/50 bg-card p-3 text-xs sm:grid-cols-4">
      <SummaryCell label="Total" value={total} tone="primary" />
      <SummaryCell label="Mastered" value={mastered} tone="success" />
      <SummaryCell label="Developing" value={developing} tone="warning" />
      <SummaryCell
        label={misconceptions > 0 ? "Misconceptions" : "Not started"}
        value={misconceptions > 0 ? misconceptions : notStarted}
        tone={misconceptions > 0 ? "destructive" : "muted"}
      />
    </div>
  );
}

function SummaryCell({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "primary" | "success" | "warning" | "destructive" | "muted";
}) {
  const toneClasses: Record<typeof tone, string> = {
    primary: "text-primary",
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
    muted: "text-muted-foreground",
  };
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2">
      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </span>
      <span className={cn("text-lg font-semibold tabular-nums", toneClasses[tone])}>
        {value}
      </span>
    </div>
  );
}

// ─── Row ────────────────────────────────────────────────────────────────

function TopicRow({
  item,
  viewMode,
  isStarting,
  onPractice,
}: {
  item: TopicItem;
  viewMode: ViewMode;
  isStarting: boolean;
  onPractice: () => void;
}) {
  const pct = Math.round(item.score * 100);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40">
      <div className="flex h-6 w-6 shrink-0 items-center justify-center">
        {pct >= 85 ? (
          <CheckCircle2 className="h-4 w-4 text-success" />
        ) : item.hasMisconceptions ? (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        ) : item.isUnstable ? (
          <span className="h-2 w-2 rounded-full bg-warning" />
        ) : (
          <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-foreground">{item.name}</p>
        <p className="truncate text-[11px] text-muted-foreground">
          {item.level}
          {item.practiceCount > 0 ? ` · ${item.practiceCount}× practiced` : " · not yet practiced"}
          {item.hasMisconceptions && " · has misconceptions"}
          {item.isUnstable && " · unstable"}
        </p>
      </div>
      {viewMode === "bar" ? (
        <div className="w-40 shrink-0">
          <div className="flex items-center justify-end gap-1.5 text-[10px]">
            {item.score >= 0.85 ? (
              <TrendingUp className="h-3 w-3 text-success" />
            ) : (
              <Minus className="h-3 w-3 text-muted-foreground" />
            )}
            <span className="font-semibold tabular-nums text-foreground">{pct}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full transition-all duration-500",
                BAR_COLOR[item.levelKey] ?? "bg-primary"
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : (
        <span
          className={cn(
            "inline-flex h-7 min-w-14 items-center justify-center rounded-full px-2 text-[11px] font-semibold tabular-nums",
            RING_COLOR[item.levelKey] ?? "bg-muted text-muted-foreground"
          )}
        >
          {pct}%
        </span>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={onPractice}
        disabled={isStarting}
        className="h-7 shrink-0 px-2 text-[11px]"
      >
        {isStarting ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <>
            <Play className="h-3 w-3" /> Practice
          </>
        )}
      </Button>
    </li>
  );
}

function TopicsSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-8 w-1/3 animate-pulse rounded-lg bg-muted" />
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-xl bg-muted/60" />
      ))}
    </div>
  );
}
