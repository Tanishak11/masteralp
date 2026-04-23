"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

export interface ConceptMasteryRow {
  id: string;
  studentId: string;
  conceptId: string;
  courseId: string;
  score: number;
  level: string;
  hasMisconceptions: boolean;
  isUnstable: boolean;
  responseCount: number;
  lastAssessedAt: string | null;
  concept: { name: string; sortOrder: number };
  course: { title: string; code: string };
}

export interface TopicMasteryRow {
  id: string;
  studentId: string;
  topicId: string;
  courseId: string;
  score: number;
  level: string;
  hasMisconceptions: boolean;
  isUnstable: boolean;
  responseCount: number;
  lastAssessedAt: string | null;
  topic: { name: string; sortOrder: number };
  course: { title: string; code: string };
}

export interface StudentMasteryResponse {
  concepts: ConceptMasteryRow[];
  topics: TopicMasteryRow[];
}

/**
 * Fetch the student's raw concept + topic mastery rows for a course (or all
 * courses when `courseId` is omitted). The smart study view's `topicMastery`
 * is already aggregated per-topic, but this hook exposes the richer
 * concept-level data for the Topics tab — students see fine-grained skills,
 * not just chapter-sized buckets.
 */
export function useStudentMastery(courseId?: string) {
  useSession();
  return useQuery<StudentMasteryResponse>({
    queryKey: ["student-mastery", courseId ?? "all"],
    queryFn: async () => {
      const url = courseId
        ? `/api/student/mastery?courseId=${encodeURIComponent(courseId)}`
        : "/api/student/mastery";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load mastery");
      return res.json();
    },
    staleTime: 30_000,
  });
}
