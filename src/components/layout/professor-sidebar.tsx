"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  BookOpen,
  ClipboardList,
  Library,
  Users,
  BarChart3,
  RefreshCcw,
  AlertTriangle,
  Settings,
  LogOut,
  GraduationCap,
  ChevronDown,
  FileText,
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

const navGroups = [
  {
    items: [
      { name: "Overview", href: "/professor/overview", icon: LayoutDashboard, shortcut: "1" },
    ],
  },
  {
    label: "Teach",
    items: [
      { name: "Courses", href: "/professor/courses", icon: BookOpen, shortcut: "2" },
      { name: "Assessments", href: "/professor/assessments", icon: ClipboardList, shortcut: "3" },
      { name: "Question Bank", href: "/professor/question-bank", icon: Library },
      { name: "Materials", href: "/professor/materials", icon: FileText, shortcut: "6" },
    ],
  },
  {
    label: "Monitor",
    items: [
      { name: "Students", href: "/professor/students", icon: Users, shortcut: "4" },
      { name: "Insights", href: "/professor/insights", icon: BarChart3, shortcut: "5" },
      { name: "Interventions", href: "/professor/interventions", icon: AlertTriangle },
      { name: "Retakes", href: "/professor/retakes", icon: RefreshCcw },
    ],
  },
];

export function ProfessorSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();

  useEffect(() => {
    const allItems = navGroups.flatMap((g) => g.items);
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "g") {
        const handler = (e2: KeyboardEvent) => {
          const item = allItems.find((n) => n.shortcut === e2.key);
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

  const initials = session?.user?.name
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "?";

  return (
    <MobileNav>
    <aside aria-label="Professor navigation" className="h-full w-64 border-r border-border bg-sidebar flex flex-col">
      <div className="flex items-center gap-3 px-5 h-14 border-b border-border shrink-0">
        <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
          <GraduationCap className="h-4 w-4 text-primary-foreground" />
        </div>
        <span className="text-base font-semibold tracking-tight">Atlas</span>
        <div className="ml-auto flex items-center gap-0.5">
          <ThemeToggle />
          <NotificationBell role="professor" />
        </div>
      </div>

      <nav className="flex-1 flex flex-col px-3 py-3 gap-0.5 overflow-y-auto">
        {navGroups.map((group, gi) => (
          <div key={gi} className={cn(gi > 0 && "mt-4")}>
            {group.label && (
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/60">
                {group.label}
              </p>
            )}
            {group.items.map((item) => {
              const isActive =
                pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <item.icon className={cn("h-4 w-4 shrink-0", isActive && "text-primary")} />
                  <span className="flex-1">{item.name}</span>
                  {item.shortcut && (
                    <kbd className="hidden lg:inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-md bg-muted text-[10px] font-mono text-muted-foreground/70">
                      G{item.shortcut}
                    </kbd>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border px-3 py-2.5">
        <Link
          href="/professor/settings"
          aria-current={pathname === "/professor/settings" ? "page" : undefined}
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 mb-1",
            pathname === "/professor/settings"
              ? "bg-primary/10 text-primary"
              : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          )}
        >
          <Settings className="h-4 w-4 shrink-0" />
          Settings
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex items-center gap-3 w-full px-2.5 py-2 rounded-lg hover:bg-sidebar-accent transition-colors text-left"
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium truncate">{session?.user?.name}</p>
              <p className="text-[11px] text-muted-foreground truncate">{session?.user?.email}</p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => window.location.href = "/professor/settings"}>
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
