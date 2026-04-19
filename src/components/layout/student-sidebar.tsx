"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  BookOpen,
  ClipboardList,
  BookMarked,
  RefreshCcw,
  LogOut,
  GraduationCap,
  ChevronDown,
  TrendingUp,
  MessageSquare,
  Settings,
  UserPlus,
  FileText,
  Sparkles,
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

const navGroups = [
  {
    items: [
      { name: "Dashboard", href: "/student/dashboard", icon: LayoutDashboard, shortcut: "1" },
      { name: "Mastery Path", href: "/student/study-plan", icon: BookMarked, shortcut: "2", highlight: true },
    ],
  },
  {
    label: "Learning",
    items: [
      { name: "My Courses", href: "/student/courses", icon: BookOpen, shortcut: "3" },
      { name: "Assessments", href: "/student/assessments", icon: ClipboardList, shortcut: "4" },
      { name: "Retakes", href: "/student/retakes", icon: RefreshCcw },
    ],
  },
  {
    label: "Resources",
    items: [
      { name: "Materials", href: "/student/materials", icon: FileText, shortcut: "5" },
      { name: "Progress", href: "/student/progress", icon: TrendingUp, shortcut: "6" },
      { name: "Messages", href: "/student/messages", icon: MessageSquare, badgeKey: "messages" as const },
    ],
  },
  {
    items: [
      { name: "Join Course", href: "/student/join", icon: UserPlus },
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
  const firstName = session?.user?.name?.split(" ")[0] || "Student";

  return (
    <MobileNav>
    <aside aria-label="Student navigation" className="h-full w-64 border-r border-border/60 bg-sidebar flex flex-col">
      {/* ── Brand ── */}
      <div className="flex items-center gap-3 px-5 h-16 border-b border-border/60 shrink-0">
        <div className="relative">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center shadow-sm shadow-primary/20">
            <GraduationCap className="h-4.5 w-4.5 text-primary-foreground" />
          </div>
          <div className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-success border-2 border-sidebar" />
        </div>
        <div className="flex-1 min-w-0">
          <span className="text-[15px] font-bold tracking-tight block">Atlas</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/60">Learning Platform</span>
        </div>
        <div className="flex items-center gap-0.5">
          <ThemeToggle />
          <NotificationBell role="student" />
        </div>
      </div>

      {/* ── Active-course week context chip (only renders for single-active-course students) ── */}
      <StudentContextChip />

      {/* ── Navigation ── */}
      <nav className="flex-1 flex flex-col px-3 pt-1 pb-4 gap-0.5 overflow-y-auto">
        {navGroups.map((group, gi) => (
          <div key={gi} className={cn(gi > 0 && "mt-5")}>
            {group.label && (
              <div className="flex items-center gap-2 px-3 mb-2">
                <span className="h-px flex-1 bg-border/50" />
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/50">
                  {group.label}
                </span>
                <span className="h-px flex-1 bg-border/50" />
              </div>
            )}
            {group.items.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
              const badgeCount = "badgeKey" in item && item.badgeKey === "messages" ? unreadMessages : 0;
              const isHighlight = "highlight" in item && item.highlight;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-200",
                    isActive
                      ? "bg-primary/8 text-primary font-semibold shadow-[inset_3px_0_0_var(--primary)]"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                  )}
                >
                  <div className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg transition-colors shrink-0",
                    isActive
                      ? "bg-primary/12"
                      : isHighlight
                        ? "bg-primary/5 group-hover:bg-primary/10"
                        : "bg-muted/50 group-hover:bg-muted"
                  )}>
                    <item.icon className={cn(
                      "h-3.5 w-3.5",
                      isActive ? "text-primary" : isHighlight ? "text-primary/60" : "text-muted-foreground"
                    )} />
                  </div>
                  <span className="flex-1">{item.name}</span>
                  {isHighlight && !isActive && (
                    <Sparkles className="h-3 w-3 text-primary/40" />
                  )}
                  {badgeCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground shadow-sm shadow-primary/20">
                      {badgeCount}
                    </span>
                  )}
                  {"shortcut" in item && item.shortcut && badgeCount === 0 && !isHighlight && (
                    <kbd className="hidden lg:inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-md bg-muted/60 text-[10px] font-mono text-muted-foreground/50 border border-border/50">
                      G{item.shortcut}
                    </kbd>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* ── User ── */}
      <div className="border-t border-border/60 p-3">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-3 w-full px-2.5 py-2.5 rounded-xl hover:bg-muted/40 transition-colors text-left group">
            <Avatar className="h-9 w-9 ring-2 ring-primary/10">
              <AvatarFallback className="bg-gradient-to-br from-primary/15 to-primary/5 text-primary text-xs font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold truncate">{session?.user?.name}</p>
              <p className="text-[11px] text-muted-foreground truncate">{session?.user?.email}</p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0 group-hover:text-muted-foreground transition-colors" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => window.location.href = "/student/settings"}>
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
