"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Tab = { name: string; segment: string };

const BASE_TABS: Tab[] = [
  { name: "Overview", segment: "" },
  { name: "Assessments", segment: "/assessments" },
  { name: "Assignments", segment: "/assignments" },
  { name: "Students", segment: "/students" },
  { name: "Mastery", segment: "/mastery" },
  // Phase 13 — Class Brain dashboard. Sits between Mastery (single-
  // student depth) and Engagement (cohort-time aggregates) since it's
  // the cohort-knowledge view.
  { name: "Class Brain", segment: "/intelligence" },
  // Phase 14 — Live Lecture Copilot. Right after Class Brain since
  // they're the matching pair (daily snapshot + real-time advisor).
  { name: "Lecture Live", segment: "/lecture/live" },
  { name: "Confidence", segment: "/confidence" },
  { name: "Taxonomy", segment: "/taxonomy" },
  // Phase 15 — Universal Skill Graph review queue. Sits next to
  // Taxonomy because both are about how this course's concepts are
  // structured / linked.
  { name: "Universal Links", segment: "/universal-links" },
  { name: "Materials", segment: "/materials" },
  { name: "Teaching", segment: "/teaching" },
  { name: "Engagement", segment: "/engagement" },
  { name: "Analytics", segment: "/analytics" },
  { name: "Compare", segment: "/compare" },
  { name: "Settings", segment: "/settings" },
];

function buildTabs(syllabusEnabled: boolean): Tab[] {
  if (!syllabusEnabled) return BASE_TABS;
  // Insert Syllabus between Taxonomy (outline) and Materials (content) — matches
  // the "outline → graph → content" mental model flagged in the plan.
  const out: Tab[] = [];
  for (const t of BASE_TABS) {
    if (t.segment === "/materials") {
      out.push({ name: "Syllabus", segment: "/syllabus" });
    }
    out.push(t);
  }
  return out;
}

export function CourseSubNav({
  courseId,
  syllabusEnabled = false,
}: {
  courseId: string;
  syllabusEnabled?: boolean;
}) {
  const tabs = buildTabs(syllabusEnabled);
  const pathname = usePathname();
  const base = `/professor/courses/${courseId}`;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener("scroll", checkScroll, { passive: true });
    const ro = new ResizeObserver(checkScroll);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", checkScroll);
      ro.disconnect();
    };
  }, [checkScroll]);

  return (
    <div className="relative border-b border-border">
      {canScrollLeft && (
        <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-background to-transparent z-10" />
      )}
      {canScrollRight && (
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent z-10" />
      )}
      <div ref={scrollRef} className="overflow-x-auto scrollbar-none">
        <nav className="flex gap-0 -mb-px min-w-max" role="tablist">
          {tabs.map((tab) => {
            const href = `${base}${tab.segment}`;
            const isActive =
              tab.segment === ""
                ? pathname === base || pathname === `${base}/`
                : pathname.startsWith(href);

            return (
              <Link
                key={tab.name}
                href={href}
                role="tab"
                aria-selected={isActive}
                className={cn(
                  "px-4 py-2.5 text-[13px] font-medium border-b-2 transition-all duration-150 whitespace-nowrap",
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border/60"
                )}
              >
                {tab.name}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
