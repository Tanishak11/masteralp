"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import type { SmartPlan, SmartMission, SmartStudyView } from "@/lib/services/study-plan-intelligence";
import { useStudyPlan } from "./use-study-plan";

// Mirrors the shape returned by /api/student/courses. Declared locally to
// keep the server route out of the client bundle.
interface StudentCourseRow {
  id: string;
  code: string;
  title: string;
  hasSyllabus: boolean;
  currentWeekNumber: number | null;
}

// ───────────────────────────────────────────────────────────────────────────
//  useBaselinePath
//
//  When the smart study view returns 0 plans (because the server hasn't
//  materialized StudyPlans yet for a newly-enrolled student), this hook
//  synthesizes a client-side baseline study path from whatever course
//  context IS available: enrollments + the professor-defined topic
//  taxonomy. The result is shaped like a `SmartPlan[]` so every tab can
//  consume it without a second code path.
//
//  The synthesized missions are GAP_FILL type with 0% mastery, so the
//  auto-scheduler and topic synthesizer already in place handle them
//  correctly. As soon as the real server-side cold-start plan lands,
//  `useStudyPlan` returns non-empty plans and we stop using this hook.
// ───────────────────────────────────────────────────────────────────────────

interface TaxonomyResponse {
  topics: { id: string; name: string; courseId: string; sortOrder: number }[];
  concepts: { id: string; name: string; courseId: string; sortOrder: number }[];
  chapters: { id: string; name: string; courseId: string; number: number | null }[];
  objectives: { id: string; code: string; description: string; courseId: string }[];
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed ${url}: ${res.status}`);
  return res.json();
}

function syntheticMission(
  courseId: string,
  name: string,
  priority: number,
  urgency: SmartMission["urgency"]
): SmartMission {
  return {
    id: `baseline:${courseId}:${name}`.replace(/\s+/g, "_"),
    type: "GAP_FILL",
    title: `Learn: ${name}`,
    description: `Introductory study session for ${name}.`,
    explanation: null,
    sourceAttribution: null,
    difficulty: "EASY",
    estimatedMinutes: 20,
    priority,
    rationale: "Part of your course's baseline topic catalog.",
    practiceQuestions: null,
    readinessStatus: "NEW",
    masteryScore: 0,
    status: "PENDING",
    targetDate: null,
    items: [],
    urgency,
    whyShown: "Baseline from your course syllabus while your tailored plan is being prepared.",
  };
}

export interface BaselinePathView {
  plans: SmartPlan[];
  /** True when at least one course has enough data to synthesize a path. */
  hasContent: boolean;
}

export function useBaselinePath(enabled: boolean) {
  useSession();

  return useQuery<BaselinePathView>({
    queryKey: ["baseline-path"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { courses } = await fetchJson<{ courses: StudentCourseRow[] }>(
        "/api/student/courses"
      );

      // Fetch each course's topic catalog in parallel.
      const taxonomies = await Promise.all(
        courses.map(async (c) => {
          try {
            const data = await fetchJson<TaxonomyResponse>(
              `/api/courses/${encodeURIComponent(c.id)}/taxonomy`
            );
            return { course: c, data };
          } catch {
            return { course: c, data: null };
          }
        })
      );

      const plans: SmartPlan[] = taxonomies.map(({ course, data }) => {
        const topics = data?.topics ?? [];
        const concepts = data?.concepts ?? [];
        // Prefer topics. If no topics but concepts exist, use top concepts
        // as a stand-in. If neither, fall back to a single placeholder so
        // the student still sees something actionable.
        const seeds =
          topics.length > 0
            ? topics.map((t) => t.name)
            : concepts.length > 0
              ? concepts.slice(0, 8).map((c) => c.name)
              : [`${course.code} fundamentals`];

        const missions: SmartMission[] = seeds
          .slice(0, 10)
          .map((name, i) =>
            syntheticMission(
              course.id,
              name,
              100 - i,
              i < 2 ? "critical" : i < 4 ? "important" : "recommended"
            )
          );

        return {
          id: `baseline:${course.id}`,
          status: "ACTIVE",
          progressState: "BASELINE_ESTABLISHED",
          overview:
            "Baseline path synthesized from your course catalog. It will upgrade automatically once your tailored plan is generated.",
          readinessScore: 0.3,
          readinessLevel: "BEGINNING",
          version: 0,
          lastAttempt: null,
          materialContext: { kind: "baseline_client", courseId: course.id },
          assessmentContext: null,
          course: {
            id: course.id,
            title: course.title,
            code: course.code,
          },
          missions,
        };
      });

      return {
        plans,
        hasContent: plans.some((p) => p.missions.length > 0),
      };
    },
  });
}

/**
 * `useEffectiveStudyPlan` — the hook every Mastery Path tab calls instead
 * of `useStudyPlan` directly. When the server returns a real non-empty
 * plan, it's a passthrough. When the server returns zero plans and isn't
 * building one, it swaps in a client-synthesized baseline so the tabs
 * never render an empty shell.
 */
export function useEffectiveStudyPlan() {
  const study = useStudyPlan();
  const needsBaseline = Boolean(
    study.data && study.data.plans.length === 0 && !study.data.isBuildingPlan
  );
  const baseline = useBaselinePath(needsBaseline);

  const data: SmartStudyView | undefined = useMemo(() => {
    if (!study.data) return study.data;
    if (!needsBaseline) return study.data;
    if (!baseline.data || baseline.data.plans.length === 0) return study.data;
    return { ...study.data, plans: baseline.data.plans };
  }, [study.data, baseline.data, needsBaseline]);

  return {
    ...study,
    data,
    /** True when the plans being shown are the client-synthesized baseline. */
    isBaseline: needsBaseline && Boolean(baseline.data?.plans.length),
    /** True when either the plan or the baseline is still loading. */
    isLoading: study.isLoading || (needsBaseline && baseline.isLoading),
  };
}
