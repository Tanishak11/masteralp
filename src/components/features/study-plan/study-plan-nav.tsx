"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Sparkles, TrendingUp } from "lucide-react";

// ── Study plan navigation ────────────────────────────────────────────────
//
// Collapsed from 5 tabs (Today/Focus/Practice/Progress/Insights) down to
// TWO tabs. The old split created option-overload before the student
// did anything:
//   • Study    — the guided learning loop. One dominant next step, a
//                few optional alternatives, everything else progressive
//                disclosure. This is where the student acts.
//   • Progress — read-only analytics (combined Progress + Insights).
//
// The old sub-routes (/focus, /practice, /insights) still exist for
// power-user deep-linking via "see all focus areas" expansion links,
// but they're no longer competing for attention in the primary nav.
const tabs = [
  { name: "Study", href: "/student/study-plan", icon: Sparkles, exact: true },
  { name: "Progress", href: "/student/study-plan/progress", icon: TrendingUp },
];

export function StudyPlanNav() {
  const pathname = usePathname();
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
    <div className="relative border-b border-border mb-6">
      {canScrollLeft && (
        <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-background to-transparent z-10" />
      )}
      {canScrollRight && (
        <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent z-10" />
      )}
      <div ref={scrollRef} className="overflow-x-auto scrollbar-none">
        <nav className="flex gap-0 -mb-px min-w-max" role="tablist">
          {tabs.map((tab) => {
            const isActive = tab.exact
              ? pathname === tab.href || pathname === `${tab.href}/`
              : pathname.startsWith(tab.href);

            return (
              <Link
                key={tab.name}
                href={tab.href}
                role="tab"
                aria-selected={isActive}
                className={cn(
                  "flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium border-b-2 transition-all duration-150 whitespace-nowrap",
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border/60"
                )}
              >
                <tab.icon className={cn("h-3.5 w-3.5", isActive && "text-primary")} />
                {tab.name}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
