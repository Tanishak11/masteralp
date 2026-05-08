import { createElement, type ElementType, type ReactNode } from "react";

/**
 * UX Wave 6 — Typed landmark wrappers.
 *
 * Standardizes the ARIA landmarks across the app so screen readers can
 * jump between them with a single keystroke. Use these instead of
 * scattering `role="..."` attributes by hand.
 */

interface BaseProps {
  as?: ElementType;
  className?: string;
  children: ReactNode;
  /** Extra accessible label. The role's default voice (e.g. "main") is
   * usually enough — only set this when there are multiple of the same
   * landmark on the page (e.g. two complementary regions). */
  ariaLabel?: string;
  id?: string;
}

function makeLandmark(role: string, defaultElement: ElementType, defaultLabel?: string) {
  return function Landmark({
    as,
    className,
    children,
    ariaLabel,
    id,
  }: BaseProps) {
    const Component = as ?? defaultElement;
    return createElement(
      Component,
      {
        id,
        role,
        "aria-label": ariaLabel ?? defaultLabel,
        className,
      },
      children,
    );
  };
}

export const MainLandmark = makeLandmark("main", "main");
export const NavLandmark = makeLandmark("navigation", "nav", "Primary");
export const ComplementaryLandmark = makeLandmark("complementary", "aside");
export const BannerLandmark = makeLandmark("banner", "header");
export const ContentInfoLandmark = makeLandmark("contentinfo", "footer");
export const SearchLandmark = makeLandmark("search", "div", "Search");
