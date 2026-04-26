"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, Mountain, GraduationCap, Brain } from "lucide-react";

const TABS = [
  { href: "/student/mastery-path-v2/today", label: "Today", icon: Sparkles },
  { href: "/student/mastery-path-v2/path", label: "Path", icon: Mountain },
  { href: "/student/mastery-path-v2/tutor", label: "Tutor", icon: GraduationCap },
] as const;

export function TabNav() {
  const pathname = usePathname();
  return (
    <div className="flex items-center justify-between border-b">
      <nav className="flex gap-1">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname?.startsWith(href);
          return (
            <Link
              key={href}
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
      <Link
        href="/student/mastery-path-v2/memory"
        className="flex items-center gap-1.5 px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <Brain className="h-3.5 w-3.5" />
        What Atlas knows
      </Link>
    </div>
  );
}
