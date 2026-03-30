"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const tabs = [
  { name: "Overview", segment: "" },
  { name: "Assessments", segment: "/assessments" },
  { name: "Students", segment: "/students" },
  { name: "Taxonomy", segment: "/taxonomy" },
  { name: "Materials", segment: "/materials" },
  { name: "Analytics", segment: "/analytics" },
  { name: "Settings", segment: "/settings" },
];

export function CourseSubNav({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const base = `/professor/courses/${courseId}`;

  return (
    <div className="border-b border-border">
      <nav className="flex gap-0 -mb-px">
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
              className={cn(
                "px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
              )}
            >
              {tab.name}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
