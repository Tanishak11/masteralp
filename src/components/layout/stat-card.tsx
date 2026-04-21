import { type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  href?: string;
  trend?: { value: string; positive?: boolean };
  iconClassName?: string;
  className?: string;
}

export function StatCard({ label, value, icon: Icon, href, trend, iconClassName, className }: StatCardProps) {
  const content = (
    <div className={cn(
      "masteralp-stat group",
      href && "cursor-pointer hover:border-primary/20",
      className,
    )}>
      <div className="flex items-center gap-4">
        <div className={cn(
          "flex h-12 w-12 items-center justify-center rounded-2xl shrink-0 transition-colors",
          iconClassName ?? "bg-primary/8 group-hover:bg-primary/12",
        )}>
          <Icon className={cn("h-5 w-5", iconClassName ? "" : "text-primary")} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/60">{label}</p>
          <p className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
          {trend && (
            <p className={cn(
              "mt-0.5 text-[11px] font-semibold",
              trend.positive ? "text-success" : "text-muted-foreground",
            )}>
              {trend.value}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  if (href) return <Link href={href}>{content}</Link>;
  return content;
}
