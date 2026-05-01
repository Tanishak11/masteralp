"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  Home,
  BookOpen,
  Brain,
  Radio,
  Pencil,
  Users,
  BarChart3,
  AlertTriangle,
  Settings,
  LogOut,
  ChevronDown,
  Search,
  Store,
  Library,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MobileNav } from "./mobile-nav";
import { NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";

/**
 * UX Wave 4 — professor sidebar restructured to master-plan §17.2.
 *
 * Six top-level surfaces: Overview / Courses / Intelligence / Lecture Live
 * / Authoring / Roster + Reports below. Lecture Live is highlighted with
 * a soft "live" pulse when an active session exists (we approximate by
 * polling the lecture sessions list every 60s).
 *
 * The Cmd-K palette trigger from the student rail is reused — same
 * pattern, professor variant.
 */

const navGroups = [
  {
    items: [
      { name: "Overview",       href: "/professor/overview",     icon: Home,     shortcut: "1" },
      { name: "Courses",        href: "/professor/courses",      icon: BookOpen, shortcut: "2" },
      { name: "Intelligence",   href: "/professor/intelligence", icon: Brain,    shortcut: "3", highlight: true },
      { name: "Lecture Live",   href: "/professor/lecture",      icon: Radio,    shortcut: "4", liveCue: true as const },
      { name: "Authoring",      href: "/professor/authoring",    icon: Pencil,   shortcut: "5" },
    ],
  },
  {
    label: "Monitor",
    items: [
      { name: "Roster",         href: "/professor/students",     icon: Users },
      { name: "Reports",        href: "/professor/insights",     icon: BarChart3 },
      { name: "Interventions",  href: "/professor/interventions", icon: AlertTriangle },
    ],
  },
  {
    label: "Network",
    items: [
      { name: "Question Bank",  href: "/professor/question-bank", icon: Library },
      { name: "Materials",      href: "/professor/materials",    icon: BookOpen },
      { name: "Marketplace",    href: "/marketplace",            icon: Store },
    ],
  },
];

export function ProfessorSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const [hasLive, setHasLive] = useState(false);

  useEffect(() => {
    const allItems = navGroups.flatMap((g) => g.items);
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "g") {
        const handler = (e2: KeyboardEvent) => {
          const item = allItems.find((n) => "shortcut" in n && n.shortcut === e2.key);
          if (item) {
            e2.preventDefault();
            router.push(item.href);
          }
          document.removeEventListener("keydown", handler);
        };
        document.addEventListener("keydown", handler, { once: true });
        setTimeout(() => document.removeEventListener("keydown", handler), 1000);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [router]);

  // Poll for active lecture session
  useEffect(() => {
    let cancelled = false;
    async function tick() {
      try {
        const r = await fetch("/api/professor/lecture/active");
        if (r.ok) {
          const j = (await r.json()) as { hasActive?: boolean };
          if (!cancelled) setHasLive(Boolean(j.hasActive));
        }
      } catch { /* swallow */ }
    }
    tick();
    const handle = setInterval(tick, 60_000);
    return () => {
      cancelled = true;
      clearInterval(handle);
    };
  }, []);

  function openCommandPalette() {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
  }

  const initials =
    session?.user?.name?.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "?";

  return (
    <MobileNav>
      <aside
        aria-label="Professor navigation"
        className="h-full w-64 border-r border-border/60 bg-sidebar flex flex-col"
      >
        <div className="px-4 py-3 border-b border-border/60 shrink-0">
          <div className="flex items-center justify-end gap-0.5 mb-1">
            <ThemeToggle />
            <NotificationBell role="professor" />
          </div>
          <Link href="/professor/overview" className="block">
            <Image
              src="/logo-horizontal.png"
              alt="Atlas"
              width={170}
              height={64}
              priority
              className="h-16 w-auto"
            />
          </Link>
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className={cn(
            "mx-3 mt-3 mb-1 flex items-center gap-2.5 rounded-pill border border-border bg-card",
            "px-3 py-2 text-left text-[12px] text-ink-muted shadow-depth-1",
            "hover:bg-secondary hover:text-ink transition-colors ease-snap",
          )}
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 truncate">Search or run a command…</span>
          <kbd className="hidden lg:inline-flex h-5 items-center rounded-md border border-border bg-secondary px-1.5 text-[10px] font-mono text-ink-muted">
            ⌘K
          </kbd>
        </button>

        <nav className="flex-1 flex flex-col px-3 pt-2 pb-4 gap-0.5 overflow-y-auto">
          {navGroups.map((group, gi) => (
            <div key={gi} className={cn(gi > 0 && "mt-5")}>
              {group.label && (
                <div className="flex items-center gap-2 px-3 mb-2">
                  <span className="h-px flex-1 bg-border/50" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-subtle">
                    {group.label}
                  </span>
                  <span className="h-px flex-1 bg-border/50" />
                </div>
              )}
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href || pathname.startsWith(item.href + "/");
                const isHighlight = "highlight" in item && item.highlight;
                const showLiveCue =
                  "liveCue" in item && item.liveCue && hasLive;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-tile px-3 py-2.5 text-[13px] font-medium",
                      "transition-all duration-200 ease-snap",
                      isActive
                        ? "bg-progress-soft text-progress-deep font-bold shadow-[inset_3px_0_0_var(--accent-progress)]"
                        : "text-ink-muted hover:text-foreground hover:bg-muted/40",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-pill transition-colors shrink-0",
                        isActive
                          ? "bg-progress text-white"
                          : isHighlight
                            ? "bg-thinking-soft text-thinking group-hover:bg-thinking/15"
                            : "bg-muted/60 text-ink-muted group-hover:bg-muted",
                      )}
                    >
                      <item.icon className="h-3.5 w-3.5" strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    <span className="flex-1">{item.name}</span>
                    {showLiveCue && (
                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                        <span className="absolute inset-0 rounded-pill bg-destructive opacity-75 animate-ping" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-pill bg-destructive" />
                      </span>
                    )}
                    {!showLiveCue && "shortcut" in item && item.shortcut && (
                      <kbd className="hidden lg:inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-md bg-muted/60 text-[10px] font-mono text-ink-subtle border border-border/60">
                        G{item.shortcut}
                      </kbd>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-border/60 p-3">
          <Link
            href="/professor/settings"
            aria-current={pathname === "/professor/settings" ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 px-3 py-2 rounded-tile text-[13px] font-medium transition-all duration-150 mb-1",
              pathname === "/professor/settings"
                ? "bg-progress-soft text-progress-deep"
                : "text-ink-muted hover:bg-muted/40 hover:text-foreground",
            )}
          >
            <Settings className="h-4 w-4 shrink-0" />
            Settings
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-3 w-full px-2.5 py-2.5 rounded-tile hover:bg-muted/40 transition-colors text-left group">
              <Avatar className="h-9 w-9 ring-2 ring-progress/15">
                <AvatarFallback
                  className="text-xs font-bold text-progress-deep"
                  style={{
                    background:
                      "linear-gradient(135deg, var(--accent-progress-soft) 0%, var(--accent-thinking-soft) 100%)",
                  }}
                >
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold truncate">{session?.user?.name}</p>
                <p className="text-[11px] text-ink-muted truncate">{session?.user?.email}</p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-ink-subtle shrink-0 group-hover:text-ink-muted transition-colors" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => (window.location.href = "/professor/settings")}>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => signOut({ callbackUrl: "/login" })}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </MobileNav>
  );
}
