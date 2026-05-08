"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const [contexts, setContexts] = useState<ActiveCourseContext[]>([]);
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/student/current-context", {
          next: { revalidate: 60 },
        });
        if (!res.ok) return;
        const data: { activeCourses: ActiveCourseContext[] } = await res.json();
        if (cancelled) return;
        setContexts(data.activeCourses ?? []);
      } catch {
        /* silently ignore; sidebar is still useful without the chip */
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2026-05 audit P1-12: prefer the course in the URL when the user is
  // browsing a specific course. Falls back to the single-active-course
  // rule when off any course-scoped page (e.g. /student/today).
  const active = useMemo<ActiveCourseContext | null>(() => {
    if (contexts.length === 0) return null;
    const match = pathname?.match(/\/student\/courses\/([^/]+)/);
    if (match) {
      const fromUrl = contexts.find((c) => c.courseId === match[1]);
      if (fromUrl) return fromUrl;
    }
    if (contexts.length === 1) return contexts[0];
    return null;
  }, [contexts, pathname]);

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
