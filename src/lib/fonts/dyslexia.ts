/**
 * UX Wave 6 — Dyslexia-font CSS toggle.
 *
 * Adds a `dyslexia-font` class on `<html>` when the user enables the
 * setting. The actual font face is declared in src/app/globals.css via
 * `@font-face` pointing at OpenDyslexic (OFL). The asset can be served
 * from /public/fonts/open-dyslexic/ when committed, or from a CDN
 * fallback declared in the CSS — either way the consumer code below
 * just toggles the class.
 *
 * Why a class swap and not next/font: next/font preloads the asset on
 * every page even when never used, costing ~150 KB to users who never
 * turn the option on. Class-swap loads only when active.
 */

export const DYSLEXIA_CLASS = "dyslexia-font";

export function applyDyslexiaFont(enabled: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(DYSLEXIA_CLASS, enabled);
}
