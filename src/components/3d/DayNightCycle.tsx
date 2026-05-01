"use client";

import { useMemo } from "react";

/**
 * UX Wave 7 — Sky color resolver.
 *
 * Pure helper — given a time-of-day band, returns the (zenith, horizon)
 * color pair the MountainSky should render. Mirrors the bands defined
 * in TimeOfDayBackground so the sky and the page-bg shift together.
 */

export type SkyPalette = {
  zenith: string;
  horizon: string;
  sunDirection: [number, number, number];
  ambientIntensity: number;
};

export function paletteForHour(hour: number): SkyPalette {
  if (hour >= 5 && hour < 8) {
    return {
      zenith: "#f0a878",
      horizon: "#fde6c0",
      sunDirection: [-3, 2, 4],
      ambientIntensity: 0.5,
    };
  }
  if (hour >= 8 && hour < 17) {
    return {
      zenith: "#7cb6e9",
      horizon: "#e8f0fb",
      sunDirection: [3, 8, 4],
      ambientIntensity: 0.7,
    };
  }
  if (hour >= 17 && hour < 20) {
    return {
      zenith: "#d77a3a",
      horizon: "#fbd6a0",
      sunDirection: [4, 1, 3],
      ambientIntensity: 0.55,
    };
  }
  return {
    // Night
    zenith: "#1a1d36",
    horizon: "#3b3050",
    sunDirection: [-1, 2, 3],
    ambientIntensity: 0.25,
  };
}

export function useDayNightPalette(): SkyPalette {
  return useMemo(() => paletteForHour(new Date().getHours()), []);
}
