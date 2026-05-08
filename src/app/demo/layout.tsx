import type { Metadata } from "next";

/**
 * UX Wave 8 — /demo bare layout.
 *
 * Strips the marketing chrome so the demo plays in a focused canvas
 * (Atlas Mind overlay + state-machine card). Public; no auth check.
 */

export const metadata: Metadata = {
  title: "Atlas demo",
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
