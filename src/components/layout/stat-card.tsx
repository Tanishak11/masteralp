import { type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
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
    <Card className={cn(
      "transition-all duration-200",
      href && "hover:shadow-md hover:-translate-y-0.5 cursor-pointer",
      className,
    )}>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground truncate">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
            {trend && (
              <p className={cn(
                "mt-0.5 text-xs font-medium",
                trend.positive ? "text-success" : "text-muted-foreground",
              )}>
                {trend.value}
              </p>
            )}
          </div>
          <div className={cn(
            "flex h-10 w-10 items-center justify-center rounded-xl shrink-0",
            iconClassName ?? "bg-primary/10",
          )}>
            <Icon className={cn(
              "h-5 w-5",
              iconClassName ? "" : "text-primary",
            )} />
          </div>
        </div>
      </CardContent>
    </Card>
  );

  if (href) {
    return <Link href={href}>{content}</Link>;
  }
  return content;
}
