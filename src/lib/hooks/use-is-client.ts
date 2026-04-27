"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Returns true once the component has hydrated on the client. Used as a
 * guard before calling `createPortal(..., document.body)` so the SSR pass
 * skips the portal entirely (document is undefined on the server).
 *
 * This replaces the older `useState + useEffect` mounted pattern, which
 * trips `react-hooks/set-state-in-effect` in React 19.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}
