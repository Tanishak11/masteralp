"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Filter as FilterIcon,
  AlertTriangle,
  ChevronDown,
  BookOpen,
  Dumbbell,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useEffectiveStudyPlan as useStudyPlan } from "@/hooks/use-baseline-path";
import { useStartSession } from "@/hooks/use-session";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";
import { buildScheduledMissions, usePlanMode } from "./auto-schedule";
import { useCourseFilter } from "./course-filter";

type FilterId = "all" | "dueSoon" | "highPriority" | "completed";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All Tasks" },
  { id: "dueSoon", label: "Due Soon" },
  { id: "highPriority", label: "High Priority" },
  { id: "completed", label: "Completed" },
];

type Enriched = SmartMission & {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  effectiveDate: Date;
  hasServerDate: boolean;
  bucket: "overdue" | "today" | "week" | "later" | "completed";
};

function cleanTitle(s: string) {
  return s.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "");
}

function bucketFor(d: Date, status: string): Enriched["bucket"] {
  if (status === "COMPLETED") return "completed";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const weekEnd = new Date(today);
  weekEnd.setDate(weekEnd.getDate() + 7);
  if (d < today) return "overdue";
  if (d < tomorrow) return "today";
  if (d < weekEnd) return "week";
  return "later";
}

function renderIcon(m: SmartMission) {
  const cls = "h-4 w-4";
  if (m.type === "PRACTICE_DRILL" || m.type === "RETAKE_PREP")
    return <Dumbbell className={cls} />;
  if (m.type === "MISCONCEPTION_CORRECTION") return <AlertCircle className={cls} />;
  return <BookOpen className={cls} />;
}

function priorityBadge(urgency: SmartMission["urgency"]) {
  if (urgency === "critical")
    return { label: "High", className: "bg-destructive/10 text-destructive" };
  if (urgency === "important")
    return { label: "Medium", className: "bg-warning/10 text-warning" };
  return { label: "Low", className: "bg-muted text-muted-foreground" };
}

function dueLabel(d: Date, hasServerDate: boolean) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const prefix = hasServerDate ? "" : "~ ";
  if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays === 0) return `${prefix}Today ${time}`;
  if (diffDays === 1) return `${prefix}Tomorrow ${time}`;
  if (diffDays < 7) return `${prefix}${d.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return `${prefix}${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

export function TasksTab() {
  const router = useRouter();
  const { data: smart, isLoading } = useStudyPlan();
  const startSession = useStartSession();

  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);

  const planMode = usePlanMode();
  const { filteredPlans } = useCourseFilter(smart?.plans ?? []);

  const enriched: Enriched[] = useMemo(() => {
    const scheduled = buildScheduledMissions(filteredPlans, planMode);
    const byCourse = new Map(
      (smart?.plans ?? []).map((p) => [p.course.id, p.course])
    );
    const out: Enriched[] = [];

    // Scheduled (incomplete) missions with real/auto dates
    for (const m of scheduled) {
      const c = byCourse.get(m.courseId);
      out.push({
        ...m,
        courseId: m.courseId,
        courseCode: m.courseCode,
        courseTitle: c?.title ?? m.courseTitle,
        effectiveDate: m.scheduledAt,
        hasServerDate: m.hasServerDate,
        bucket: bucketFor(m.scheduledAt, m.status),
      });
    }
    // Also include completed missions so the "Completed" section has content.
    for (const p of filteredPlans) {
      for (const m of p.missions ?? []) {
        if (m.status !== "COMPLETED") continue;
        const d = m.targetDate ? new Date(m.targetDate) : new Date();
        out.push({
          ...m,
          courseId: p.course.id,
          courseCode: p.course.code,
          courseTitle: p.course.title,
          effectiveDate: d,
          hasServerDate: Boolean(m.targetDate),
          bucket: "completed",
        });
      }
    }
    return out;
  }, [smart, planMode, filteredPlans]);

  const filtered = useMemo(() => {
    let list = enriched;
    if (filter === "dueSoon")
      list = list.filter((m) => m.bucket === "today" || m.bucket === "week" || m.bucket === "overdue");
    else if (filter === "highPriority") list = list.filter((m) => m.urgency === "critical");
    else if (filter === "completed") list = list.filter((m) => m.bucket === "completed");
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (m) =>
          cleanTitle(m.title).toLowerCase().includes(q) ||
          m.courseCode.toLowerCase().includes(q) ||
          (m.description ?? "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [enriched, filter, query]);

  const buckets = useMemo(() => {
    return {
      overdue: filtered.filter((m) => m.bucket === "overdue"),
      today: filtered.filter((m) => m.bucket === "today"),
      week: filtered.filter((m) => m.bucket === "week"),
      later: filtered.filter((m) => m.bucket === "later"),
      completed: filtered.filter((m) => m.bucket === "completed"),
    };
  }, [filtered]);

  async function start(m: Enriched) {
    try {
      const s = await startSession.mutateAsync({
        topicName: cleanTitle(m.title),
        courseId: m.courseId,
        missionId: m.id,
      });
      router.push(`/student/study-plan/session/${s.id}`);
    } catch {
      router.push("/student/study-plan/focus");
    }
  }

  if (isLoading && !smart) return <TasksSkeleton />;

  return (
    <div className="space-y-5">
      {/* Filter row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                filter === f.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/70"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search tasks…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 w-48 rounded-lg border border-border bg-background pl-7 pr-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted/50"
            onClick={() => setShowCompleted((v) => !v)}
          >
            <FilterIcon className="h-3.5 w-3.5" />
            {showCompleted ? "Hide done" : "Show done"}
          </button>
        </div>
      </div>

      {/* Sections */}
      {buckets.overdue.length > 0 && (
        <Section
          title="Overdue"
          tone="destructive"
          icon={<AlertTriangle className="h-4 w-4" />}
          rows={buckets.overdue}
          onStart={start}
          isStarting={startSession.isPending}
        />
      )}

      <Section
        title="Due Today"
        tone="primary"
        rows={buckets.today}
        onStart={start}
        isStarting={startSession.isPending}
        emptyLabel="Nothing due today."
      />

      <Section
        title="Due This Week"
        tone="info"
        rows={buckets.week}
        onStart={start}
        isStarting={startSession.isPending}
        emptyLabel="No tasks queued this week."
      />

      {buckets.later.length > 0 && (
        <Section
          title="Later"
          tone="neutral"
          rows={buckets.later}
          onStart={start}
          isStarting={startSession.isPending}
          defaultOpen={false}
        />
      )}

      {(showCompleted || filter === "completed") && buckets.completed.length > 0 && (
        <Section
          title="Completed"
          tone="success"
          icon={<CheckCircle2 className="h-4 w-4" />}
          rows={buckets.completed}
          onStart={start}
          isStarting={startSession.isPending}
          defaultOpen={false}
        />
      )}

      {filtered.length === 0 && (
        <div className="rounded-xl border border-dashed border-border/60 bg-card/60 p-10 text-center">
          <p className="font-medium">No tasks match.</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing search or switching filters.
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Section ─────────────────────────────────────────────────────────────

interface SectionProps {
  title: string;
  tone: "destructive" | "primary" | "info" | "success" | "neutral";
  icon?: React.ReactNode;
  rows: Enriched[];
  onStart: (m: Enriched) => void;
  isStarting: boolean;
  emptyLabel?: string;
  defaultOpen?: boolean;
}

const TONE_RING: Record<SectionProps["tone"], string> = {
  destructive: "border-destructive/40 bg-destructive/[0.04]",
  primary: "border-primary/30 bg-primary/[0.04]",
  info: "border-info/30 bg-info/[0.04]",
  success: "border-success/30 bg-success/[0.04]",
  neutral: "border-border/50 bg-card",
};

const TONE_TEXT: Record<SectionProps["tone"], string> = {
  destructive: "text-destructive",
  primary: "text-primary",
  info: "text-info",
  success: "text-success",
  neutral: "text-foreground",
};

function Section({
  title,
  tone,
  icon,
  rows,
  onStart,
  isStarting,
  emptyLabel,
  defaultOpen = true,
}: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const isEmpty = rows.length === 0;
  if (isEmpty && !emptyLabel) return null;
  return (
    <section className={cn("overflow-hidden rounded-xl border", TONE_RING[tone])}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {icon && (
          <span className={cn("flex h-7 w-7 items-center justify-center rounded-md bg-background", TONE_TEXT[tone])}>
            {icon}
          </span>
        )}
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h3 className={cn("text-sm font-semibold", TONE_TEXT[tone])}>{title}</h3>
          <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
            {rows.length}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="divide-y divide-border/40 border-t border-border/40 bg-background/40">
          {isEmpty ? (
            <p className="px-4 py-4 text-center text-xs text-muted-foreground">{emptyLabel}</p>
          ) : (
            rows.map((m) => <Row key={m.id} m={m} onStart={onStart} isStarting={isStarting} />)
          )}
        </div>
      )}
    </section>
  );
}

function Row({
  m,
  onStart,
  isStarting,
}: {
  m: Enriched;
  onStart: (m: Enriched) => void;
  isStarting: boolean;
}) {
  const pb = priorityBadge(m.urgency);
  const isDone = m.bucket === "completed";
  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40",
        isDone && "opacity-60"
      )}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        {renderIcon(m)}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-medium", isDone && "line-through")}>
          {cleanTitle(m.title)}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">
          {m.courseCode} · {m.courseTitle}
        </p>
      </div>
      <span className="hidden w-24 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground sm:block">
        {m.estimatedMinutes ? `${m.estimatedMinutes}m` : "—"}
      </span>
      <span className={cn("hidden w-20 shrink-0 rounded-full px-2 py-0.5 text-center text-[10px] font-semibold sm:inline-block", pb.className)}>
        {pb.label}
      </span>
      <span className="w-24 shrink-0 text-right text-[11px] font-medium text-muted-foreground tabular-nums">
        {dueLabel(m.effectiveDate, m.hasServerDate)}
      </span>
      {!isDone && (
        <Button
          size="sm"
          variant="outline"
          disabled={isStarting}
          onClick={() => onStart(m)}
          className="h-7 shrink-0 px-2.5 text-[11px]"
        >
          {isStarting ? <Loader2 className="h-3 w-3 animate-spin" /> : "Start"}
        </Button>
      )}
      {isDone && (
        <Badge variant="secondary" className="shrink-0 bg-success/10 text-success">
          Done
        </Badge>
      )}
    </div>
  );
}

function TasksSkeleton() {
  return (
    <div className="space-y-3">
      <div className="h-10 w-1/2 animate-pulse rounded-lg bg-muted" />
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/60" />
      ))}
    </div>
  );
}
