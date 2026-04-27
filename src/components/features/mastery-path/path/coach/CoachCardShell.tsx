import type * as React from "react";

import { cn } from "@/lib/utils";

interface Props extends React.ComponentProps<"div"> {
  /// Tiny uppercase eyebrow shown above the title.
  eyebrow: string;
  /// One- or two-word category icon (Lucide-rendered by parent).
  icon?: React.ReactNode;
  /// Visual accent on the eyebrow + icon. Match the data semantic.
  tone?: "primary" | "warning" | "success" | "info" | "neutral";
}

const TONE = {
  primary: "text-amber-200",
  warning: "text-rose-300",
  success: "text-emerald-300",
  info: "text-sky-200",
  neutral: "text-muted-foreground",
} as const;

/**
 * Visual base for every CoachRail card. Keeps spacing, rounded corners, and
 * the eyebrow+icon row consistent across the seven coach cards. Each child
 * card just composes its own body content.
 */
export function CoachCardShell({
  eyebrow,
  icon,
  tone = "neutral",
  className,
  children,
  ...rest
}: Props) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-card/80 p-4 ring-1 ring-foreground/10 backdrop-blur-sm",
        className,
      )}
      {...rest}
    >
      <div className={cn("flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em]", TONE[tone])}>
        {icon}
        <span>{eyebrow}</span>
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}
