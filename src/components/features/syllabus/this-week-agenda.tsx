import Link from "next/link";
import { ArrowRight, BookOpen, FileText, Clock, AlertCircle, CalendarClock, BookMarked } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/layout/empty-state";
import type {
  WeekOverviewLesson,
  WeekOverviewDeliverable,
} from "@/lib/services/syllabus-week-overview";
import type {
  SyllabusLessonKind,
  SyllabusKeyDateType,
} from "@/generated/prisma/client";

// ───────────────────────────────────────────────────────────────────────────
//  ThisWeekAgenda
//
//  Two-column card row on the student week-first class home:
//    Left  — lessons this week (click → lesson detail)
//    Right — due this week (click → deliverable or assessment)
//
//  Stacks vertically on mobile. Both columns share a consistent row layout
//  so nothing jumps.
// ───────────────────────────────────────────────────────────────────────────

export interface ThisWeekAgendaProps {
  courseId: string;
  lessons: WeekOverviewLesson[];
  deliverables: WeekOverviewDeliverable[];
  /** Override "now" for tests. */
  now?: Date;
}

const LESSON_KIND_LABEL: Record<SyllabusLessonKind, string> = {
  LECTURE: "Lecture",
  DISCUSSION: "Discussion",
  LAB: "Lab",
  RECITATION: "Recitation",
  EXAM: "Exam",
  HOLIDAY: "Holiday",
  REVIEW: "Review",
  OTHER: "Other",
};

const KEYDATE_TYPE_LABEL: Record<SyllabusKeyDateType, string> = {
  EXAM: "Exam",
  MIDTERM: "Midterm",
  FINAL: "Final",
  ASSIGNMENT_DUE: "Assignment",
  PROJECT_DUE: "Project",
  HOLIDAY: "Holiday",
  BREAK: "Break",
  DROP_DEADLINE: "Drop deadline",
  OTHER: "Key date",
};

function formatLessonTime(scheduledAt: Date | null): string {
  if (!scheduledAt) return "Unscheduled";
  return scheduledAt.toLocaleDateString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: scheduledAt.getMinutes() > 0 ? "2-digit" : undefined,
  });
}

function daysUntil(date: Date, now: Date): number {
  return Math.ceil((date.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

/** Collapse `[1,2,3,5,6,7,10]` → "Weeks 1-3, 5-7, 10". Makes the coverage
 *  badge read naturally when the parser emits a contiguous-ish range. */
function formatWeekCoverage(weeks: number[]): string {
  if (weeks.length === 0) return "";
  const sorted = [...new Set(weeks)].sort((a, b) => a - b);
  const runs: Array<[number, number]> = [];
  let runStart = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      runs.push([runStart, prev]);
      runStart = sorted[i];
      prev = sorted[i];
    }
  }
  runs.push([runStart, prev]);
  const parts = runs.map(([a, b]) => (a === b ? `${a}` : `${a}\u2013${b}`));
  return `Week${sorted.length > 1 ? "s" : ""} ${parts.join(", ")}`;
}

export function ThisWeekAgenda({
  courseId,
  lessons,
  deliverables,
  now: providedNow,
}: ThisWeekAgendaProps) {
  // The eslint rule forbidding Date.now() inline is a client-purity rule;
  // this component is a server component by default (no "use client"). The
  // caller can also pass `now` for tests.
  // eslint-disable-next-line react-hooks/purity
  const now = providedNow ?? new Date();

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Lessons */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <BookOpen className="h-4 w-4" />
            Lessons this week
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              {lessons.length}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {lessons.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No lessons scheduled"
              description="Your professor hasn't scheduled any lessons for this week yet."
              compact
              bordered
            />
          ) : (
            <ul className="space-y-2">
              {lessons.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/student/courses/${courseId}/lessons/${l.id}`}
                    className="group flex items-start justify-between gap-3 rounded-lg border bg-background p-3 transition-all hover:border-primary/50 hover:shadow-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                          variant="secondary"
                          className="h-5 px-1.5 text-[10px] uppercase"
                        >
                          {LESSON_KIND_LABEL[l.kind] ?? l.kind}
                        </Badge>
                        <p className="truncate text-sm font-medium">{l.title}</p>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatLessonTime(l.scheduledAt)}
                        </span>
                        {l.materialCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <FileText className="h-3 w-3" />
                            {l.materialCount} material
                            {l.materialCount !== 1 ? "s" : ""}
                          </span>
                        )}
                        {l.readings && l.readings.length > 0 && (
                          <span className="inline-flex items-center gap-1" title={l.readings.map((r) => r.source + (r.chapters ? ` ${r.chapters}` : "")).join(" · ")}>
                            <BookMarked className="h-3 w-3" />
                            {l.readings.length} reading
                            {l.readings.length !== 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                      {/* Phase A: surface the first learning outcome inline
                          so students see why this lesson matters without
                          having to drill into the detail page. */}
                      {l.learningOutcomes && l.learningOutcomes.length > 0 && (
                        <p className="mt-1 text-xs italic text-muted-foreground/80 line-clamp-1">
                          &ldquo;{l.learningOutcomes[0]}&rdquo;
                        </p>
                      )}
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-all group-hover:text-primary group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Deliverables */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="h-4 w-4" />
            Due this week
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              {deliverables.length}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {deliverables.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nothing due this week"
              description="A light week — use it to catch up on earlier concepts."
              compact
              bordered
            />
          ) : (
            <ul className="space-y-2">
              {deliverables.map((d) => {
                const remaining = daysUntil(d.date, now);
                const isOverdue = remaining < 0;
                const isDueToday = remaining === 0;
                const isDueSoon = remaining > 0 && remaining <= 2;
                const href = d.assessmentId
                  ? `/student/assessments/${d.assessmentId}`
                  : `/student/courses/${courseId}/deliverables/${d.id}`;
                return (
                  <li key={d.id}>
                    <Link
                      href={href}
                      className={`group flex items-start justify-between gap-3 rounded-lg border-2 bg-background p-3 transition-all hover:border-primary/50 hover:shadow-sm ${
                        isOverdue
                          ? "border-destructive/40"
                          : isDueToday || isDueSoon
                            ? "border-warning/40"
                            : "border-border"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge
                            variant="secondary"
                            className="h-5 px-1.5 text-[10px] uppercase"
                          >
                            {KEYDATE_TYPE_LABEL[d.type] ?? d.type}
                          </Badge>
                          <p className="truncate text-sm font-medium">{d.title}</p>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs">
                          {isOverdue ? (
                            <span className="inline-flex items-center gap-0.5 font-medium text-destructive">
                              <AlertCircle className="h-3 w-3" />
                              Overdue
                            </span>
                          ) : isDueToday ? (
                            <span className="inline-flex items-center gap-0.5 font-medium text-warning">
                              <AlertCircle className="h-3 w-3" />
                              Due today
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              Due {d.date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                              {isDueSoon && (
                                <span className="ml-1 font-medium text-warning">
                                  · {remaining}d left
                                </span>
                              )}
                            </span>
                          )}
                          {d.weightDisplay && (
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                              {d.weightDisplay}
                            </span>
                          )}
                        </div>
                        {/* Phase A: "Covers Weeks 1–5" badge when the parser
                            extracted explicit coverage. Students see at a
                            glance what the midterm actually tests — one of
                            the most-requested features from the pilot. */}
                        {d.coverage && d.coverage.length > 0 && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            <span className="font-semibold">Covers:</span>{" "}
                            {formatWeekCoverage(d.coverage)}
                          </p>
                        )}
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-all group-hover:text-primary group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
