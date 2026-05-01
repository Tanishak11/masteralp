import type { MetadataRoute } from "next";

/**
 * UX Wave 6 — PWA manifest with launch shortcuts.
 *
 * Adds three quick-action shortcuts (Today / Inbox / Tutor) so iOS and
 * Android home-screen long-press menus can deep link straight into
 * the most-used surfaces.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MasterAlp — Adaptive Learning Platform",
    short_name: "MasterAlp",
    description:
      "Confidence-based assessments, adaptive study plans, and real-time analytics for professors and students.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#09090b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcuts: [
      {
        name: "Today",
        short_name: "Today",
        description: "Your next mission",
        url: "/student/dashboard",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Inbox",
        short_name: "Inbox",
        description: "Atlas nudges + interventions",
        url: "/student/inbox",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Tutor",
        short_name: "Tutor",
        description: "Ask the tutor",
        url: "/student/courses",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
