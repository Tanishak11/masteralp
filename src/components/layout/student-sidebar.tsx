"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  Home,
  Mountain,
  GraduationCap,
  Sparkles,
  Inbox,
  Award,
  Users2,
  Store,
  Brain,
  BookOpen,
  UserPlus,
  Settings,
  LogOut,
  ChevronDown,
  ClipboardList,
  RefreshCcw,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MobileNav } from "./mobile-nav";
import { NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import { StudentContextChip } from "./student-context-chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * UX Wave 1 — student sidebar refreshed to master-plan §17.1.
 *
 * Five Tier-1 surfaces sit at the top: Home (=Today), Path (mountain),
 * Tutor, Skills, Inbox. Memory + Credentials live in a Tier-4 "Library"
 * group. Course join + Marketplace + Messages live below. Each Tier-1
 * link has a `g+<digit>` shortcut and a soft animated hover.
 *
 * The brand mark + course context chip + notification bell + theme
 * toggle stay in the brand-rail header.
 */

const navGroups = [
  {
    items: [
      { name: "Home",    href: "/student/dashboard",   icon: Home,         shortcut: "1" },
      { name: "Path",    href: "/student/mastery-path", icon: Mountain,    shortcut: "2", highlight: true },
      { name: "Tutor",   href: "/student/courses",     icon: GraduationCap, shortcut: "3" },
      { name: "Skills",  href: "/student/skills",      icon: Sparkles,     shortcut: "4" },
      { name: "Inbox",   href: "/student/inbox",       icon: Inbox,        shortcut: "5", badgeKey: "messages" as const },
    ],
  },
  {
    label: "Library",
    items: [
      { name: "Memory",      href: "/student/memory",       icon: Brain },
      { name: "Notebook",    href: "/student/notebook",     icon: BookOpen },
      { name: "Credentials", href: "/student/credentials",  icon: Award },
      { name: "Study buddy", href: "/student/peer",         icon: Users2 },
    ],
  },
  {
    label: "Coursework",
    items: [
      { name: "Assessments", href: "/student/assessments", icon: ClipboardList },
      { name: "Retakes",     href: "/student/retakes",     icon: RefreshCcw },
    ],
  },
  {
    items: [
      { name: "Join Course", href: "/student/join",        icon: UserPlus },
      { name: "Marketplace", href: "/marketplace",         icon: Store },
    ],
  },
];

export function StudentSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    const allItems = navGroups.flatMap((g) => g.items);
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "g") {
        const handler = (e2: KeyboardEvent) => {
          const item = allItems.find((n) => "shortcut" in n && n.shortcut === e2.key);
          if (item) { e2.preventDefault(); router.push(item.href); }
          document.removeEventListener("keydown", handler);
        };
        document.addEventListener("keydown", handler, { once: true });
        setTimeout(() => document.removeEventListener("keydown", handler), 1000);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [router]);

  useEffect(() => {
    async function fetchCounts() {
      try {
        const res = await fetch("/api/student/interventions");
        if (res.ok) {
          const data = await res.json();
          setUnreadMessages(Array.isArray(data) ? data.filter((i: { status: string }) => i.status === "ACTIVE").length : 0);
        }
      } catch { /* silently ignore */ }
    }
    fetchCounts();
  }, []);

  const initials = session?.user?.name?.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "?";

  function openCommandPalette() {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
  }

  return (
    <MobileNav>
      <aside
        aria-label="Student navigation"
        className="h-full w-64 border-r border-border/60 bg-sidebar flex flex-col"
      >
        {/* ── Brand rail ── */}
        <div className="px-4 py-3 border-b border-border/60 shrink-0">
          <div className="flex items-center justify-end gap-0.5 mb-1">
            <ThemeToggle />
            <NotificationBell role="student" />
          </div>
          <Link href="/student/dashboard" className="block">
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

        {/* ── Course context pill ── */}
        <StudentContextChip />

        {/* ── Cmd-K palette trigger (always visible, replaces hidden hotkey-only entry) ── */}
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

        {/* ── Navigation ── */}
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
                  item.href === "/student/dashboard"
                    ? pathname === "/student/dashboard"
                    : pathname === item.href || pathname.startsWith(item.href + "/");
                const badgeCount =
                  "badgeKey" in item && item.badgeKey === "messages"
                    ? unreadMessages
                    : 0;
                const isHighlight = "highlight" in item && item.highlight;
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
                            ? "bg-momentum-soft text-momentum-deep group-hover:bg-momentum/15"
                            : "bg-muted/60 text-ink-muted group-hover:bg-muted",
                      )}
                    >
                      <item.icon className="h-3.5 w-3.5" strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    <span className="flex-1">{item.name}</span>
                    {isHighlight && !isActive && (
                      <Sparkles className="h-3 w-3 text-momentum-deep" />
                    )}
                    {badgeCount > 0 && (
                      <span
                        className={cn(
                          "flex h-5 min-w-5 items-center justify-center rounded-pill px-1.5",
                          "text-[10px] font-bold text-white shadow-depth-1",
                          "bg-momentum",
                        )}
                      >
                        {badgeCount}
                      </span>
                    )}
                    {"shortcut" in item && item.shortcut && badgeCount === 0 && !isHighlight && (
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

        {/* ── User dropdown ── */}
        <div className="border-t border-border/60 p-3">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-3 w-full px-2.5 py-2.5 rounded-tile hover:bg-muted/40 transition-colors text-left group">
              <Avatar className="h-9 w-9 ring-2 ring-progress/15">
                <AvatarFallback
                  className="text-xs font-bold text-progress-deep"
                  style={{
                    background:
                      "linear-gradient(135deg, var(--accent-progress-soft) 0%, var(--accent-momentum-soft) 100%)",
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
              <DropdownMenuItem onClick={() => (window.location.href = "/student/settings")}>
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
