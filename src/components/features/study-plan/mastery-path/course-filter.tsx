"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import type { SmartPlan } from "@/lib/services/study-plan-intelligence";

// ─── Shared course filter ────────────────────────────────────────────────
//
// Single source of truth for the current course scope across every tab.
// "all" means show data from every enrolled course combined; otherwise
// the value is a specific courseId.
//
// URL-backed via `?course=` so deep-links and browser back/forward work.
// Every tab reads `courseId` from this hook and slices its data accordingly.

export const ALL_COURSES = "all";

export interface UseCourseFilterReturn {
  /** Current selection: "all" or a specific courseId. */
  courseId: string;
  /** Update the filter. Pass `"all"` to clear. */
  setCourseId: (value: string) => void;
  /** The student's full plan list (unfiltered). */
  allPlans: SmartPlan[];
  /** Plans scoped to the current selection. When "all", returns `allPlans`. */
  filteredPlans: SmartPlan[];
  /** The currently selected plan, or null when viewing "all" / no plans. */
  selectedPlan: SmartPlan | null;
}

export function useCourseFilter(allPlans: SmartPlan[]): UseCourseFilterReturn {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const raw = searchParams.get("course");
  const courseId = useMemo(() => {
    if (!raw || raw === ALL_COURSES) return ALL_COURSES;
    if (allPlans.some((p) => p.course.id === raw)) return raw;
    return ALL_COURSES;
  }, [raw, allPlans]);

  const setCourseId = useCallback(
    (value: string) => {
      const p = new URLSearchParams(searchParams.toString());
      if (value === ALL_COURSES) p.delete("course");
      else p.set("course", value);
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  const filteredPlans = useMemo(() => {
    if (courseId === ALL_COURSES) return allPlans;
    return allPlans.filter((p) => p.course.id === courseId);
  }, [allPlans, courseId]);

  const selectedPlan = useMemo(() => {
    if (courseId === ALL_COURSES) return null;
    return allPlans.find((p) => p.course.id === courseId) ?? null;
  }, [allPlans, courseId]);

  return { courseId, setCourseId, allPlans, filteredPlans, selectedPlan };
}

// ─── Course picker component ─────────────────────────────────────────────

export interface CourseFilterPillsProps {
  plans: SmartPlan[];
  courseId: string;
  onChange: (value: string) => void;
  /** Hide when there's only one course. Default true. */
  hideOnSingleCourse?: boolean;
  className?: string;
}

export function CourseFilterPills({
  plans,
  courseId,
  onChange,
  hideOnSingleCourse = true,
  className,
}: CourseFilterPillsProps) {
  if (hideOnSingleCourse && plans.length <= 1) return null;
  return (
    <div
      role="group"
      aria-label="Course filter"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      <span className="pr-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground/80">
        Courses
      </span>
      <button
        type="button"
        onClick={() => onChange(ALL_COURSES)}
        aria-pressed={courseId === ALL_COURSES}
        className={cn(
          "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          courseId === ALL_COURSES
            ? "bg-primary text-primary-foreground"
            : "bg-muted text-muted-foreground hover:bg-muted/70"
        )}
      >
        All
      </button>
      {plans.map((p) => {
        const active = p.course.id === courseId;
        return (
          <button
            key={p.course.id}
            type="button"
            onClick={() => onChange(p.course.id)}
            aria-pressed={active}
            title={p.course.title}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/70"
            )}
          >
            {p.course.code}
          </button>
        );
      })}
    </div>
  );
}
