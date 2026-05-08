"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Mountain,
  GraduationCap,
  Sparkles,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import { useHaptic } from "@/hooks/use-haptic";

/**
 * UX Wave 6 — Mobile bottom tab bar.
 *
 * Replaces the hamburger menu under the `md` breakpoint. Five tier-1
 * surfaces, fixed to the bottom, safe-area-inset aware so iOS users
 * don't get the home indicator over the tab bar. Hidden on
 * `md` and up (the sidebar takes over).
 *
 * Each tab pulses its icon on tap (haptic stub for W7's
 * `navigator.vibrate(10)` integration).
 */

interface Tab {
  name: string;
  href: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

const TABS: Tab[] = [
  { name: "Home", href: "/student/dashboard", icon: Home, match: (p) => p === "/student/dashboard" || p === "/student" },
  { name: "Path", href: "/student/mastery-path", icon: Mountain, match: (p) => p.includes("/mastery-path") },
  { name: "Tutor", href: "/student/courses", icon: GraduationCap, match: (p) => p.startsWith("/student/courses") || p.includes("/tutor") },
  { name: "Skills", href: "/student/skills", icon: Sparkles, match: (p) => p.startsWith("/student/skills") },
  { name: "Inbox", href: "/student/inbox", icon: Inbox, match: (p) => p.startsWith("/student/inbox") || p.startsWith("/student/notifications") },
];

export function MobileBottomTabBar() {
  const pathname = usePathname() ?? "";
  const triggerHaptic = useHaptic();
  return (
    <nav
      aria-label="Mobile primary"
      className="fixed bottom-0 inset-x-0 z-[50] md:hidden border-t border-border bg-surface-elevated/95 backdrop-blur-md shadow-depth-2"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="flex items-stretch justify-around">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <li key={tab.name} className="flex-1">
              <Link
                href={tab.href}
                prefetch={false}
                onClick={() => {
                  // UX Wave 7 — short tap haptic on every tab press.
                  triggerHaptic("tap");
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 transition-colors ${
                  active ? "text-progress" : "text-ink-muted"
                }`}
                aria-current={active ? "page" : undefined}
              >
                <Icon
                  className={`h-5 w-5 transition-transform ${active ? "scale-110" : ""}`}
                  strokeWidth={active ? 2.4 : 1.8}
                />
                <span className="text-[10px] font-semibold tracking-wide uppercase">
                  {tab.name}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
