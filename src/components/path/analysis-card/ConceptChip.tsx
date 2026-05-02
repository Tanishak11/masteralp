"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, CircleDot, Circle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConceptChip as ConceptChipData } from "@/lib/types/path";

/**
 * ConceptChip — one of the three "Connects to" pills on the Analysis Card.
 *
 * Tap → Knowledge Map deep-link centered on the named concept (P7 surface).
 * The chip's icon + opacity encode mastery state per plan §8.3
 * "mastery-as-intensity": Mastered = 100% saturation, In-progress = 50%,
 * Unstarted = 12%.
 *
 * `examTitle` (when set) flips the chip into a soft summit accent — the
 * student sees "↗ Optimization · Midterm 2" and knows this concept will
 * be tested.
 */
export function ConceptChip({
  chip,
  variant,
}: {
  chip: ConceptChipData;
  /** Affects the small leading-icon set: prereq vs downstream vs exam. */
  variant: "prereq" | "downstream" | "exam";
}) {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId ?? "";
  const href = `/student/courses/${courseId}/mastery-path/map?concept=${encodeURIComponent(chip.conceptId)}`;

  const masteryStyle =
    chip.masteryState === "mastered"
      ? "opacity-100"
      : chip.masteryState === "in_progress"
        ? "opacity-70"
        : "opacity-40";

  const accentClass =
    variant === "exam"
      ? "border-summit/30 bg-summit-soft text-summit"
      : variant === "prereq"
        ? "border-progress/20 bg-progress-soft text-progress-deep"
        : "border-momentum/20 bg-momentum-soft text-momentum-deep";

  const Icon =
    variant === "exam"
      ? Sparkles
      : chip.masteryState === "mastered"
        ? CheckCircle2
        : chip.masteryState === "in_progress"
          ? CircleDot
          : Circle;

  const variantLabel =
    variant === "prereq"
      ? "prereq"
      : variant === "downstream"
        ? "next up"
        : "on exam";

  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-pill border px-3 py-1.5",
        "text-xs font-semibold transition-all duration-150 ease-snap",
        "hover:scale-[1.02] hover:shadow-sm",
        accentClass,
        masteryStyle,
      )}
      title={`${chip.conceptName} — opens the Knowledge Map`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
      <span className="max-w-[180px] truncate">{chip.conceptName}</span>
      <span className="text-[9px] uppercase tracking-widest opacity-70">
        {chip.examTitle ?? variantLabel}
      </span>
    </Link>
  );
}
