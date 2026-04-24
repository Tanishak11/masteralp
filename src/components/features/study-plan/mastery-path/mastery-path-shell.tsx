"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Sparkles,
  CheckSquare,
  Layers,
  Dumbbell,
  BarChart3,
  MessageCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Tab registry ────────────────────────────────────────────────────────

export const MASTERY_TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "plan", label: "Study Plan", icon: Sparkles },
  { id: "tasks", label: "Tasks", icon: CheckSquare },
  { id: "topics", label: "Topics", icon: Layers },
  { id: "practice", label: "Practice", icon: Dumbbell },
  { id: "tutor", label: "AI Tutor", icon: MessageCircle },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
] as const;

export type MasteryTabId = (typeof MASTERY_TABS)[number]["id"];

function isTabId(x: string | null | undefined): x is MasteryTabId {
  return !!x && (MASTERY_TABS as readonly { id: string }[]).some((t) => t.id === x);
}

// ─── Shell ───────────────────────────────────────────────────────────────

export interface MasteryPathShellProps {
  /** Map of tab id → rendered body. Each entry is mounted only when active. */
  tabs: Partial<Record<MasteryTabId, React.ReactNode>>;
  /** Optional right-side element (e.g. course selector) rendered in the header. */
  headerRight?: React.ReactNode;
  /** Optional content rendered above the tab bar (e.g. freshness banner). */
  headerBanner?: React.ReactNode;
  /** Course filter pills rendered between the banner and the tab bar. */
  courseFilter?: React.ReactNode;
}

export function MasteryPathShell({ tabs, headerRight, headerBanner, courseFilter }: MasteryPathShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Local state drives render. URL is the source of truth on mount; after
  // that we sync state → URL on every change (Next 16 doesn't re-render
  // reliably on router.replace of only the query string).
  const initial = useMemo<MasteryTabId>(() => {
    const q = searchParams.get("tab");
    return isTabId(q) ? q : "overview";
  }, [searchParams]);
  const [activeId, setActiveId] = useState<MasteryTabId>(initial);

  // Keep state in sync if URL changes externally (back/forward buttons).
  useEffect(() => {
    if (initial !== activeId) setActiveId(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const setTab = useCallback(
    (id: MasteryTabId) => {
      setActiveId(id);
      const p = new URLSearchParams(searchParams.toString());
      p.set("tab", id);
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [router, searchParams, pathname]
  );

  const onTabKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const idx = MASTERY_TABS.findIndex((t) => t.id === activeId);
      if (idx < 0) return;
      const next =
        e.key === "ArrowRight"
          ? MASTERY_TABS[(idx + 1) % MASTERY_TABS.length]
          : MASTERY_TABS[(idx - 1 + MASTERY_TABS.length) % MASTERY_TABS.length];
      setTab(next.id);
      requestAnimationFrame(() => {
        document.getElementById(`tab-${next.id}`)?.focus();
      });
    },
    [activeId, setTab]
  );

  const activeBody = tabs[activeId];

  return (
    <div className="flex min-h-full flex-col gap-5">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[11px] font-bold uppercase tracking-[0.24em] text-muted-foreground/80">
              Mastery Path
            </h1>
            <p className="text-sm font-medium text-foreground/90 leading-tight">
              Your adaptive learning command center
            </p>
          </div>
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-2">{headerRight}</div>
      </header>

      {headerBanner}

      {courseFilter}

      {/* Tab bar */}
      <nav
        role="tablist"
        aria-label="Mastery Path tabs"
        onKeyDown={onTabKeyDown}
        className="-mx-1 flex snap-x snap-mandatory gap-1 overflow-x-auto px-1 pb-1 scrollbar-none md:snap-none"
      >
        {MASTERY_TABS.map((t) => {
          const Icon = t.icon;
          const isActive = t.id === activeId;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={isActive}
              aria-controls={`panel-${t.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cn(
                "group relative inline-flex shrink-0 snap-start items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isActive
                  ? "border-primary/40 bg-primary/[0.09] text-primary shadow-sm"
                  : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-md transition-colors",
                  isActive ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground group-hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span>{t.label}</span>
              {isActive && (
                <motion.span
                  layoutId="mastery-tab-underline"
                  className="absolute inset-x-2 -bottom-[5px] h-0.5 rounded-full bg-primary"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Panel */}
      <div
        id={`panel-${activeId}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeId}`}
        className="flex-1"
      >
        <motion.div
          key={activeId}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {activeBody ?? <PlaceholderPanel label={activeId} />}
        </motion.div>
      </div>
    </div>
  );
}

function PlaceholderPanel({ label }: { label: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center rounded-xl border border-dashed border-border/60 bg-card/60 text-sm text-muted-foreground">
      <span className="capitalize">{label}</span> coming online.
    </div>
  );
}
