"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  Compass,
  Network,
  NotebookText,
  GraduationCap,
  HeartHandshake,
} from "lucide-react";

/**
 * TabNav — Path 100× IA (plan §7).
 *
 * Six tabs, ordered by daily-use frequency:
 *   Today · Path · Map · Notebook · Tutor · Coach
 *
 * Coach (Pillar 4 + 8) absorbs the previous /memory route in P22; until
 * then Coach is a stub that links over to /memory. We intentionally
 * dropped the prior right-side "What Atlas knows" link to keep the IA
 * flat and discoverable from the main nav.
 *
 * Icons (lucide):
 * - Today    → Sparkles  (the daily front door)
 * - Path     → Compass   (replaces Mountain — Atlas Mountain is gone)
 * - Map      → Network   (the DAG of concepts)
 * - Notebook → NotebookText
 * - Tutor    → GraduationCap
 * - Coach    → HeartHandshake (warmth, partnership)
 */
const TABS = [
  { slug: "today", label: "Today", icon: Sparkles },
  { slug: "path", label: "Path", icon: Compass },
  { slug: "map", label: "Map", icon: Network },
  { slug: "notebook", label: "Notebook", icon: NotebookText },
  { slug: "tutor", label: "Tutor", icon: GraduationCap },
  { slug: "coach", label: "Coach", icon: HeartHandshake },
] as const;

export function TabNav({ courseId }: { courseId: string }) {
  const pathname = usePathname();
  const base = `/student/courses/${courseId}/mastery-path`;
  return (
    <nav className="flex flex-wrap gap-1 border-b">
      {TABS.map(({ slug, label, icon: Icon }) => {
        const href = `${base}/${slug}`;
        const active = pathname?.startsWith(href);
        return (
          <Link
            key={slug}
            href={href}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              active
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
