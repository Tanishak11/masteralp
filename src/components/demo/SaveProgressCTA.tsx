import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * UX Wave 8 — "Save your progress" CTA.
 *
 * Sits at the bottom of every /demo phase. Tapping it routes to /register
 * with a `?from=demo` flag so the registration flow can show "Welcome
 * back, demo runner" copy. The demo state itself isn't persisted —
 * a real account starts fresh.
 */
export function SaveProgressCTA({
  variant = "subtle",
}: {
  variant?: "subtle" | "primary";
}) {
  return (
    <Link
      href="/register?from=demo"
      className={
        variant === "primary"
          ? "inline-flex items-center gap-2 rounded-pill bg-progress text-white px-5 py-2.5 text-sm font-bold shadow-depth-2 hover:opacity-90 transition-opacity"
          : "inline-flex items-center gap-1 text-sm font-semibold text-momentum-deep hover:underline"
      }
    >
      Save your progress <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}
