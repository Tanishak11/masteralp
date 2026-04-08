"use client";

import { cn } from "@/lib/utils";
import {
  Brain,
  TrendingUp,
  Flame,
  Target,
  RotateCcw,
  Rocket,
  GraduationCap,
  Shield,
  Zap,
  Star,
  Award,
} from "lucide-react";

const ICON_MAP: Record<string, typeof Brain> = {
  Brain,
  TrendingUp,
  Flame,
  Target,
  RotateCcw,
  Rocket,
  GraduationCap,
  Shield,
  Zap,
  Star,
  Award,
};

const CATEGORY_COLORS: Record<string, string> = {
  CALIBRATION:
    "from-blue-500 to-cyan-500 border-blue-300 dark:border-blue-700",
  RECOVERY:
    "from-emerald-500 to-teal-500 border-emerald-300 dark:border-emerald-700",
  CONSISTENCY:
    "from-orange-500 to-amber-500 border-orange-300 dark:border-orange-700",
  MASTERY:
    "from-violet-500 to-purple-500 border-violet-300 dark:border-violet-700",
  RETAKE:
    "from-rose-500 to-pink-500 border-rose-300 dark:border-rose-700",
  MATERIAL:
    "from-indigo-500 to-blue-500 border-indigo-300 dark:border-indigo-700",
};

interface BadgeProps {
  slug: string;
  name: string;
  description: string;
  category: string;
  iconName: string | null;
  unlockedAt?: Date | string;
  locked?: boolean;
  size?: "sm" | "md" | "lg";
}

export function BadgeIcon({
  name,
  description,
  category,
  iconName,
  locked = false,
  size = "md",
}: BadgeProps) {
  const Icon = ICON_MAP[iconName ?? "Award"] ?? Award;
  const colors = CATEGORY_COLORS[category] ?? CATEGORY_COLORS.MASTERY;
  const sizeClasses = {
    sm: "h-10 w-10",
    md: "h-14 w-14",
    lg: "h-18 w-18",
  };
  const iconSizes = {
    sm: "h-4 w-4",
    md: "h-6 w-6",
    lg: "h-8 w-8",
  };

  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border-2 bg-gradient-to-br shadow-sm transition-all",
          sizeClasses[size],
          locked
            ? "border-zinc-200 dark:border-zinc-700 from-zinc-100 to-zinc-200 dark:from-zinc-800 dark:to-zinc-900 opacity-40"
            : colors
        )}
      >
        <Icon
          className={cn(
            iconSizes[size],
            locked
              ? "text-zinc-400 dark:text-zinc-600"
              : "text-white drop-shadow-sm"
          )}
        />
      </div>
      <div>
        <p
          className={cn(
            "font-semibold leading-tight",
            size === "sm" ? "text-[10px]" : "text-xs",
            locked && "text-muted-foreground"
          )}
        >
          {name}
        </p>
        {size !== "sm" && (
          <p className="text-[10px] text-muted-foreground leading-tight max-w-[100px]">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}

export function BadgeRow({
  badges,
  maxVisible = 6,
}: {
  badges: BadgeProps[];
  maxVisible?: number;
}) {
  const visible = badges.slice(0, maxVisible);
  const remaining = badges.length - maxVisible;

  return (
    <div className="flex items-start gap-3 flex-wrap">
      {visible.map((badge) => (
        <BadgeIcon key={badge.slug} {...badge} size="sm" />
      ))}
      {remaining > 0 && (
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-dashed border-zinc-200 dark:border-zinc-700">
          <span className="text-[10px] font-semibold text-muted-foreground">
            +{remaining}
          </span>
        </div>
      )}
    </div>
  );
}
