"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type MapMode = "graph" | "staircase";

/**
 * MapModeToggle — segmented control switching the Map page between the
 * full subject DAG (default) and the focus-staircase view.
 *
 * State is held in the URL `?view=` param so the choice is bookmarkable
 * and the server component can render the right tree on first paint
 * without a flash of the wrong mode.
 *
 * Uses `<Link>` with `replace` so the toggle doesn't pollute browser
 * history with every flip.
 */
export function MapModeToggle({ currentMode }: { currentMode: MapMode }) {
  const pathname = usePathname();
  const linkFor = (mode: MapMode) =>
    mode === "graph" ? pathname : `${pathname}?view=staircase`;

  return (
    <nav
      aria-label="Map view mode"
      className="
        inline-flex items-center gap-1 rounded-full border border-border
        bg-card p-1 text-xs
      "
    >
      <ToggleLink
        label="Graph"
        href={linkFor("graph")}
        active={currentMode === "graph"}
      />
      <ToggleLink
        label="Staircase"
        href={linkFor("staircase")}
        active={currentMode === "staircase"}
      />
    </nav>
  );
}

function ToggleLink({
  label,
  href,
  active,
}: {
  label: string;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      replace
      aria-current={active ? "page" : undefined}
      className={`
        rounded-full px-3 py-1 font-medium transition-colors
        ${
          active
            ? "bg-foreground text-background"
            : "text-muted-foreground hover:text-foreground"
        }
      `}
    >
      {label}
    </Link>
  );
}
