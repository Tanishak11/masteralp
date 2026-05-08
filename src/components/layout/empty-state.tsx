import { type LucideIcon, ArrowRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AtlasMascot, type MascotPose } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 1 — Atlas-mascot-anchored EmptyState.
 *
 * Two visual modes:
 *   - `mascot` (default): hero illustration is the Atlas mascot in a
 *     pose appropriate to the empty state (lost / waving / climbing /
 *     etc.). Anchors brand identity; reinforces the §16 principle of
 *     "always show next action, never empty".
 *   - `icon`: legacy mode that renders a Lucide icon in a soft-tinted
 *     square, matching the prior MasterAlp empty state.
 *
 * `compact` shrinks the surface for in-card emptiness (e.g. "no recent
 * submissions" inside a Card). `bordered` adds a dashed border for
 * standalone emptiness (e.g. zero credentials).
 */

type CommonProps = {
  title: string;
  description: string;
  action?: { label: string; href: string };
  compact?: boolean;
  bordered?: boolean;
  className?: string;
};

type IconMode = CommonProps & {
  /** Legacy icon mode. */
  icon: LucideIcon;
  mascot?: never;
};

type MascotMode = CommonProps & {
  /** Atlas mascot pose. */
  mascot: MascotPose;
  icon?: never;
};

type Props = IconMode | MascotMode;

export function EmptyState(props: Props) {
  const { title, description, action, compact, bordered, className } = props;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center animate-in-spring",
        bordered && "rounded-pebble border border-dashed border-border",
        compact ? "py-10 px-4" : "py-16 px-6",
        className,
      )}
    >
      {"mascot" in props && props.mascot ? (
        <div className="mb-5">
          <AtlasMascot
            pose={props.mascot}
            size={compact ? 80 : 120}
            animate
          />
        </div>
      ) : (
        <div
          className={cn(
            "mb-5 flex items-center justify-center rounded-card border",
            "bg-progress-soft border-progress/20 text-progress-deep",
            compact ? "h-14 w-14" : "h-16 w-16",
          )}
        >
          {"icon" in props && props.icon && (
            <props.icon
              className={cn(compact ? "h-6 w-6" : "h-7 w-7")}
              strokeWidth={1.6}
            />
          )}
        </div>
      )}
      <h3 className={cn("mb-1.5 font-bold tracking-tight", compact ? "text-sm" : "text-lg")}>
        {title}
      </h3>
      <p className="max-w-sm text-sm text-ink-muted leading-relaxed">{description}</p>
      {action && (
        <Button
          asChild
          size="default"
          className="mt-6 rounded-pill gap-2 font-semibold brand-gradient text-white border-0 shadow-depth-2"
        >
          <Link href={action.href}>
            {action.label} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      )}
    </div>
  );
}
