import { type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

interface Props {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: { label: string; href: string };
  compact?: boolean;
  bordered?: boolean;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, compact, bordered, className }: Props) {
  return (
    <div className={cn(
      "flex flex-col items-center justify-center text-center animate-in-scale",
      bordered && "rounded-2xl border border-dashed border-border/60",
      compact ? "py-10" : "py-16 px-6",
      className,
    )}>
      <div className={cn(
        "mb-5 flex items-center justify-center rounded-2xl bg-primary/5 border border-primary/10",
        compact ? "h-12 w-12" : "h-16 w-16",
      )}>
        <Icon className={cn("text-primary/50", compact ? "h-5 w-5" : "h-7 w-7")} />
      </div>
      <h3 className={cn("mb-1.5 font-bold", compact ? "text-sm" : "text-base")}>
        {title}
      </h3>
      <p className="max-w-sm text-sm text-muted-foreground leading-relaxed">{description}</p>
      {action && (
        <Button asChild size="default" className="mt-6 rounded-xl gap-2 font-semibold">
          <Link href={action.href}>{action.label} <ArrowRight className="h-3.5 w-3.5" /></Link>
        </Button>
      )}
    </div>
  );
}
