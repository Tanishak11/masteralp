import type { Metadata } from "next";
import { DemoSession } from "@/components/demo/DemoSession";

/**
 * UX Wave 8 — Public /demo entry point.
 *
 * Logged-out interactive sandbox. No middleware gate; renders for
 * anyone. The fake CS 47 session runs entirely client-side from
 * fixtures (no LLM, no DB).
 */

export const metadata: Metadata = {
  title: "Atlas demo · CS 47 Big-O & Recursion",
  description:
    "Play through a real Atlas session in three minutes. No login, no setup — see how the council picks, checks, and explains.",
};

export default function DemoPage() {
  return <DemoSession />;
}
