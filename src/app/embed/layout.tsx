import type { Metadata } from "next";
import "../globals.css";

/**
 * UX Wave 8 — /embed/* layout.
 *
 * Stripped chrome layout for iframe-embed widgets. No sidebar, no
 * marketing nav, no auth gating (each widget enforces its own privacy
 * rules using the existing handle / credential visibility checks).
 *
 * X-Frame-Options is intentionally NOT set — these endpoints are
 * meant to be embedded on third-party origins.
 */

export const metadata: Metadata = {
  robots: { index: false },
};

export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-transparent">
        {children}
      </body>
    </html>
  );
}
