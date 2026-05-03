"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * HorizonCard — Phase 17 P17/3 + P17/6.
 *
 * The "ON YOUR HORIZON" section of /today. Shows the next ~5
 * upcoming events across all enrolled courses, blending syllabus
 * deadlines (quizzes, exams, project due dates) with class meetings
 * (lectures, labs, discussions). Read-only MVP — clicking a row
 * could open the syllabus / schedule view in a follow-on slice, but
 * for now it just lists the items.
 */

type HorizonKind =
  | "DEADLINE"
  | "LECTURE"
  | "DISCUSSION"
  | "LAB"
  | "RECITATION"
  | "EXAM"
  | "REVIEW";

type HorizonItem = {
  id: string;
  title: string;
  date: string;
  type: string;
  kind: HorizonKind;
  courseId: string;
  courseTitle: string;
  dayLabel: string;
  monthDay: string;
};

type HorizonResponse = { items: HorizonItem[] };

export function HorizonCard({ courseId }: { courseId?: string } = {}) {
  const [items, setItems] = useState<HorizonItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/horizon?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/horizon";
        const res = await fetch(url);
        if (unmounted) return;
        if (!res.ok) {
          setLoading(false);
          return;
        }
        const json = (await res.json()) as HorizonResponse;
        if (unmounted) return;
        setItems(json.items ?? []);
      } catch {
        // swallowed
      } finally {
        if (!unmounted) setLoading(false);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  if (loading) {
    return (
      <Card>
        <Eyebrow>On your horizon</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Looking ahead…
        </div>
      </Card>
    );
  }

  if (!items || items.length === 0) {
    return (
      <Card>
        <Eyebrow>On your horizon</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Nothing on the calendar from your courses yet.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <Eyebrow>On your horizon</Eyebrow>
      <ul className="space-y-3">
        {items.map((item) => {
          const prefix = kindPrefix(item.kind);
          return (
            <li
              key={item.id}
              className="flex items-baseline justify-between gap-3 text-sm"
            >
              <div className="flex items-baseline gap-3">
                <span className="w-9 shrink-0 text-xs font-bold uppercase tracking-wider text-ink-muted tabular-nums">
                  {item.dayLabel}
                </span>
                <span className="leading-snug text-ink">
                  {prefix ? (
                    <span className="font-semibold text-ink-muted">
                      {prefix}
                    </span>
                  ) : null}
                  {item.title}
                  {item.courseTitle ? (
                    <span className="ml-1 text-ink-muted">
                      · {item.courseTitle}
                    </span>
                  ) : null}
                </span>
              </div>
              <span className="shrink-0 text-[11px] text-ink-subtle tabular-nums">
                {item.monthDay}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-card border border-border bg-card",
        "px-5 py-5 sm:px-6 sm:py-6",
      )}
      data-testid="horizon-card"
    >
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
      {children}
    </p>
  );
}

function kindPrefix(kind: HorizonKind): string | null {
  switch (kind) {
    case "LECTURE":
      return "Lecture: ";
    case "DISCUSSION":
      return "Discussion: ";
    case "LAB":
      return "Lab: ";
    case "RECITATION":
      return "Recitation: ";
    case "EXAM":
      return "Exam: ";
    case "REVIEW":
      return "Review: ";
    case "DEADLINE":
    default:
      return null;
  }
}
