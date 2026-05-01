"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Rows3, Rows2, Map as MapIcon } from "lucide-react";

/**
 * UX Wave 2 — density toggle on the Path page.
 *
 * Three densities, URL-shareable via `?density=…`:
 *   compact   — tight rows, more concepts visible per scroll
 *   spacious  — default; comfortable spacing
 *   map       — full-bleed mountain view (hides week-strip + sidebar rails)
 */

export type PathDensity = "compact" | "spacious" | "map";

export function DensityToggle({ initial }: { initial?: PathDensity }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const current = (params.get("density") as PathDensity | null) ?? initial ?? "spacious";

  function setDensity(next: PathDensity) {
    const sp = new URLSearchParams(params.toString());
    if (next === "spacious") sp.delete("density");
    else sp.set("density", next);
    const q = sp.toString();
    router.push(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  return (
    <div
      role="radiogroup"
      aria-label="Path density"
      className="inline-flex items-center rounded-pill border border-border bg-card p-0.5 shadow-depth-1"
    >
      {(
        [
          { v: "compact",  icon: Rows3,    label: "Compact" },
          { v: "spacious", icon: Rows2,    label: "Spacious" },
          { v: "map",      icon: MapIcon,  label: "Map" },
        ] as const
      ).map((opt) => {
        const isActive = current === opt.v;
        return (
          <button
            key={opt.v}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => setDensity(opt.v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-[12px] font-semibold transition-all ease-snap",
              isActive
                ? "bg-progress text-white shadow-depth-1"
                : "text-ink-muted hover:text-foreground hover:bg-muted/40",
            )}
          >
            <opt.icon className="h-3.5 w-3.5" strokeWidth={isActive ? 2.4 : 2} />
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
