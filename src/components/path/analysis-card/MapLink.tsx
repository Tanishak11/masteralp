"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * MapLink — tiny inline link surfaced at the bottom of every Analysis
 * Card. Routes to the Knowledge Map centered on the focus concept.
 *
 * "see how it connects ↗" — the discovery affordance from prior plan §4.
 * Word > icon, but the arrow is the only acceptable decoration here
 * because it carries the routing semantic ("away to another surface").
 */
export function MapLink({
  conceptId,
  label,
  className,
}: {
  conceptId: string | null;
  /** Override the default "see how it connects" copy. */
  label?: string;
  className?: string;
}) {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId ?? "";
  const href = conceptId
    ? `/student/courses/${courseId}/mastery-path/map?concept=${encodeURIComponent(conceptId)}`
    : `/student/courses/${courseId}/mastery-path/map`;

  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-semibold",
        "text-ink-muted hover:text-ink transition-colors duration-150 ease-snap",
        className,
      )}
    >
      {label ?? "see how it connects"}
      <ArrowUpRight className="h-3 w-3" strokeWidth={2.4} />
    </Link>
  );
}
