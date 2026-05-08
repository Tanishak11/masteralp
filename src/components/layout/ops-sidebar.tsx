"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  Building2,
  Users,
  CreditCard,
  HeartPulse,
  ScrollText,
  Bug,
  Activity,
  Cpu,
  Target,
  MessageSquareHeart,
  UserCog,
  ChevronDown,
  LogOut,
  Sparkles,
  Brain,
  FlaskConical,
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
    items: [{ name: "Overview", href: "/ops", icon: LayoutDashboard }],
  },
  {
    label: "Platform",
    items: [
      { name: "Universities", href: "/ops/universities", icon: Building2 },
      { name: "Users", href: "/ops/users", icon: Users },
    ],
  },
  {
    label: "Revenue",
    items: [{ name: "Revenue", href: "/ops/revenue", icon: CreditCard }],
  },
  {
    label: "Ops",
    items: [
      { name: "Platform Health", href: "/ops/health", icon: HeartPulse },
      { name: "Audit Log", href: "/ops/audit", icon: ScrollText },
      { name: "Bugs", href: "/ops/bugs", icon: Bug },
    ],
  },
  {
    label: "Product",
    items: [
      { name: "Feature Usage", href: "/ops/usage", icon: Activity },
      { name: "AI Spend", href: "/ops/ai-spend", icon: Cpu },
      { name: "Learning Loop", href: "/ops/learning-loop", icon: Brain },
      { name: "Pilots", href: "/ops/pilots", icon: Target },
      { name: "Feedback / NPS", href: "/ops/feedback", icon: MessageSquareHeart },
    ],
  },
  {
    label: "Models",
    items: [
      { name: "Atlas-Edu-LM", href: "/ops/atlas-edu", icon: FlaskConical },
    ],
  },
  {
    label: "Team",
    items: [{ name: "MasterAlp Team", href: "/ops/team", icon: UserCog }],
  },
];

export function OpsSidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();

  const initials =
    session?.user?.name
      ?.split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "?";

  return (
    <aside
      aria-label="MasterAlp ops navigation"
      className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-sidebar flex flex-col"
    >
      <div className="flex flex-col items-start gap-1 px-4 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-amber-500" />
          <span className="text-lg font-semibold tracking-tight">MasterAlp</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-500/90 bg-amber-500/10 rounded px-1.5 py-0.5 ml-0.5">
          Internal · /ops
        </span>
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
                pathname === item.href ||
                (item.href !== "/ops" && pathname.startsWith(item.href + "/"));
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150",
                    isActive
                      ? "bg-amber-500/10 text-amber-500"
                      : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive && "text-amber-500"
                    )}
                  />
                  <span className="flex-1">{item.name}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border px-3 py-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-3 w-full px-2.5 py-2 rounded-lg hover:bg-sidebar-accent transition-colors text-left">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-amber-500/10 text-amber-500 text-xs font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium truncate">
                {session?.user?.name}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                MasterAlp Staff
              </p>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onClick={() => (window.location.href = "/admin/overview")}
            >
              Switch to /admin view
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
