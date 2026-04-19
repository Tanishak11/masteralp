"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import type { WeeklyStudyView } from "@/lib/services/syllabus-weekly-study-plan";

// ───────────────────────────────────────────────────────────────────────────
//  useWeeklyStudyPlan(courseId)
//
//  Fetches the syllabus-weekly partition for a given course. Always paired
//  with useStudyPlan() on the Mastery Path page — when weeklyActive=true
//  the UI uses this partition to bucket SmartPlan.missions; when false
//  the UI falls back to the classic priority-ordered layout.
//
//  Disabled when courseId is empty (before the user has selected a course).
// ───────────────────────────────────────────────────────────────────────────

export function useWeeklyStudyPlan(courseId: string | undefined | null) {
  useSession();
  return useQuery<WeeklyStudyView>({
    queryKey: ["weekly-study-view", courseId],
    queryFn: async () => {
      const res = await fetch(
        `/api/student/study-plan/weekly?course=${encodeURIComponent(courseId!)}`
      );
      if (!res.ok) throw new Error("Failed to load weekly study plan");
      return res.json();
    },
    // Same staleness window as useStudyPlan; partitioning is cheap.
    staleTime: 30_000,
    enabled: Boolean(courseId),
  });
}
