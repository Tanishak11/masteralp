"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  Plug,
  Shield,
  ScrollText,
  Settings,
  LogOut,
  ChevronDown,
  Target,
  Bug,
  CreditCard,
  UserCheck,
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

const navGroups = [
  {
    items: [
      { name: "Overview", href: "/admin/overview", icon: LayoutDashboard },
    ],
  },
  {
    label: "Manage",
    items: [
      { name: "Users", href: "/admin/users", icon: Users },
      { name: "Courses", href: "/admin/courses", icon: BookOpen },
      { name: "Integrations", href: "/admin/integrations", icon: Plug },
    ],
  },
  {
    label: "Governance",
    items: [
      {
        name: "Professor approvals",
        href: "/admin/professor-approvals",
        icon: UserCheck,
        badge: "pending" as const,
      },
      { name: "Compliance", href: "/admin/compliance", icon: Shield },
      { name: "Audit Log", href: "/admin/audit-log", icon: ScrollText },
    ],
  },
  {
    label: "Pilot",
    items: [
      { name: "Pilot Scorecard", href: "/admin/pilot-scorecard", icon: Target },
    ],
  },
  {
    label: "Operations",
    items: [
      { name: "Bug Triage", href: "/admin/bug-triage", icon: Bug },
      { name: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard },
    ],
  },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const pendingCount = usePendingCount();

  const initials = session?.user?.name
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2) || "?";

  return (
    <aside aria-label="Admin navigation" className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-sidebar flex flex-col">
      <div className="flex flex-col items-start gap-1 px-4 py-4 border-b border-border shrink-0">
        <img src="/logo-horizontal.png" alt="MasterAlp" className="h-20 w-auto" />
        <span className="text-[11px] text-muted-foreground font-medium pl-2">Admin</span>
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
              const badgeCount =
                "badge" in item && item.badge === "pending" ? pendingCount : 0;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <item.icon className={cn("h-4 w-4 shrink-0", isActive && "text-primary")} />
                  <span className="flex-1">{item.name}</span>
                  {badgeCount > 0 ? (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold tabular-nums">
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border px-3 py-2.5">
        <Link
          href="/admin/settings"
          className={cn(
            "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 mb-1",
            pathname === "/admin/settings"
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
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => window.location.href = "/admin/settings"}>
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
  );
}

/**
 * Polls /api/admin/pending-count every 60s for the sidebar badge. Fails
 * open (returns 0) so a transient network hiccup never hides the nav item.
 */
function usePendingCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/admin/pending-count", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const body = (await res.json()) as { count?: number };
        if (!cancelled) setCount(body.count ?? 0);
      } catch {
        // swallow — badge stays at its last-known value
      }
    };
    void load();
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);
  return count;
}
