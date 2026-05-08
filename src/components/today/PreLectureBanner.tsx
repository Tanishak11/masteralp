"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * PreLectureBanner — Phase 17 P17/4.
 *
 * Sits above the /today stack when the student has a lecture
 * scheduled within the next 6 hours. Tap-through routes to the
 * course page; the lecture-companion route lands in P18.
 *
 * Renders nothing while loading or when no lecture is imminent.
 */

type PreLectureResponse =
  | { hasLecture: false }
  | {
      hasLecture: true;
      lessonId: string;
      courseId: string;
      courseTitle: string;
      title: string;
      scheduledAt: string;
      minutesUntil: number;
    };

export function PreLectureBanner({
  courseId,
}: { courseId?: string } = {}) {
  const [data, setData] = useState<PreLectureResponse | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        // 2026-05 audit P0-6: pass courseId so the course-specific Today
        // page never surfaces another course's lecture banner.
        const url = courseId
          ? `/api/student/pre-lecture?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/pre-lecture";
        const res = await fetch(url);
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as PreLectureResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        // swallow — banner just stays hidden
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  if (!data || !data.hasLecture) return null;

  const isLive = data.minutesUntil <= 5;
  const lectureHref = isLive
    ? `/student/lecture/${data.lessonId}`
    : `/student/lecture/${data.lessonId}/prep`;
  const ctaLabel = isLive ? "Open ›" : "Prep ›";
  const tail = isLive
    ? "Open the companion to mark moments as you listen."
    : "4 minutes of prep gets you ready.";

  return (
    <Link
      href={lectureHref}
      className={cn(
        "group mb-4 flex items-center gap-3 rounded-card border border-momentum/30",
        "bg-momentum/5 px-4 py-3 transition-colors hover:bg-momentum/10",
      )}
      data-testid="pre-lecture-banner"
    >
      <CalendarClock
        className="h-4 w-4 shrink-0 text-momentum"
        aria-hidden
      />
      <div className="flex-1 text-sm leading-snug">
        <span className="font-semibold text-ink">
          Lecture {formatLeadTime(data.minutesUntil)}:
        </span>{" "}
        <span className="text-ink">{data.title}.</span>{" "}
        <span className="text-ink-muted">{tail}</span>
      </div>
      <span className="text-xs font-semibold text-momentum group-hover:text-momentum-deep">
        {ctaLabel}
      </span>
    </Link>
  );
}

function formatLeadTime(minutes: number): string {
  if (minutes <= 0) return "now";
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "in 1h" : `in ${hours}h`;
}
