"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  /** Small uppercase label above the value. */
  eyebrow?: string;
  /** Optional icon node (lucide). */
  icon?: React.ReactNode;
  /** Primary value — large, tabular. */
  value?: React.ReactNode;
  /** Supporting caption below value. */
  caption?: React.ReactNode;
  /** Right-side chip (e.g. "+12% vs last week"). */
  trend?: React.ReactNode;
  /** Whole-card tint. Defaults to neutral card. */
  tone?: "neutral" | "primary" | "success" | "warning" | "destructive";
  /** Entrance delay (seconds) for staggered reveals. */
  delay?: number;
  children?: React.ReactNode;
  className?: string;
  /** Optional footer strip. */
  footer?: React.ReactNode;
}

const TONE: Record<NonNullable<StatCardProps["tone"]>, string> = {
  neutral: "bg-card",
  primary: "bg-gradient-to-br from-primary/[0.07] to-card",
  success: "bg-gradient-to-br from-success/[0.07] to-card",
  warning: "bg-gradient-to-br from-warning/[0.08] to-card",
  destructive: "bg-gradient-to-br from-destructive/[0.07] to-card",
};

const EYEBROW_TONE: Record<NonNullable<StatCardProps["tone"]>, string> = {
  neutral: "text-muted-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
};

const ICON_TONE: Record<NonNullable<StatCardProps["tone"]>, string> = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

/**
 * StatCard — the atomic card shape used throughout Mastery Path.
 * Matches the reference mock exactly: soft ring, compact header row
 * (eyebrow + icon), large tabular value, optional trend chip, body slot.
 */
export function StatCard({
  eyebrow,
  icon,
  value,
  caption,
  trend,
  tone = "neutral",
  delay = 0,
  children,
  className,
  footer,
}: StatCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "flex flex-col gap-3 overflow-hidden rounded-xl border border-border/50 p-4 ring-1 ring-foreground/5 transition-shadow hover:shadow-sm",
        TONE[tone],
        className
      )}
    >
      {(eyebrow || icon || trend) && (
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {icon && (
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                  ICON_TONE[tone]
                )}
              >
                {icon}
              </span>
            )}
            {eyebrow && (
              <span
                className={cn(
                  "text-[10px] font-bold uppercase tracking-[0.14em]",
                  EYEBROW_TONE[tone]
                )}
              >
                {eyebrow}
              </span>
            )}
          </div>
          {trend && <div className="shrink-0">{trend}</div>}
        </div>
      )}
      {value !== undefined && (
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums leading-none tracking-tight text-foreground">
            {value}
          </span>
          {caption && (
            <span className="truncate text-xs font-medium text-muted-foreground">
              {caption}
            </span>
          )}
        </div>
      )}
      {children}
      {footer && (
        <div className="-mx-4 -mb-4 border-t border-border/40 bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          {footer}
        </div>
      )}
    </motion.div>
  );
}

/** Small trend chip used in the top-right of a StatCard. */
export function TrendChip({
  direction,
  label,
}: {
  direction: "up" | "down" | "flat";
  label: React.ReactNode;
}) {
  const styles =
    direction === "up"
      ? "bg-success/10 text-success"
      : direction === "down"
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground";
  const arrow = direction === "up" ? "↑" : direction === "down" ? "↓" : "→";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        styles
      )}
    >
      <span>{arrow}</span>
      {label}
    </span>
  );
}
