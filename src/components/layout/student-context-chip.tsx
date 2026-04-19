"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

// ───────────────────────────────────────────────────────────────────────────
//  StudentContextChip
//
//  Compact "CS 47 · Week 3 of 15" pill rendered under the brand row in the
//  student sidebar. Only appears when the student has exactly ONE active
//  syllabus-backed course (within term + non-break week). Multi-active
//  students don't pick a favorite here; their per-course badges live on
//  the /student/courses list instead.
//
//  Data: /api/student/current-context (feature-flagged server-side).
//  Cache: 60s via in-memory state; deliberately not SWR — this is a read-
//  once-per-pageload micro-signal and we don't want the chip bouncing.
//  Gracefully renders nothing when the endpoint returns empty.
// ───────────────────────────────────────────────────────────────────────────

interface ActiveCourseContext {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  weekNumber: number;
  totalWeeks: number;
  weekTitle: string | null;
}

export function StudentContextChip() {
  const [active, setActive] = useState<ActiveCourseContext | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/student/current-context", {
          // cache: no-store would fetch on every nav; this tiny payload
          // is fine to cache for 60s in the browser.
          next: { revalidate: 60 },
        });
        if (!res.ok) return;
        const data: { activeCourses: ActiveCourseContext[] } = await res.json();
        // Chip only renders when EXACTLY one active course — matches the
        // plan's "don't pick a favorite" rule.
        if (!cancelled && data.activeCourses.length === 1) {
          setActive(data.activeCourses[0]);
        }
      } catch {
        /* silently ignore; sidebar is still useful without the chip */
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!active) return null;

  return (
    <Link
      href={`/student/courses/${active.courseId}`}
      className="mx-3 mb-3 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/[0.04] px-3 py-2 transition-colors hover:bg-primary/[0.08]"
      title={active.courseTitle + (active.weekTitle ? ` — ${active.weekTitle}` : "")}
    >
      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" />
      <div className="flex-1 min-w-0 leading-tight">
        <p className="truncate text-[12px] font-bold text-foreground">
          {active.courseCode}
        </p>
        <p className="truncate text-[10px] font-medium text-muted-foreground">
          Week {active.weekNumber} of {active.totalWeeks}
        </p>
      </div>
    </Link>
  );
}
