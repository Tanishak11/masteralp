"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/**
 * AtlasMindSilenceContext — Phase 24 (Pillar 6 polish).
 *
 * Replaces the previous hardcoded SILENT_PATH_RE in AtlasMindPanel with
 * a layout-level context any focus surface can opt into. The Panel
 * reads `useIsAtlasMindSilent()`; pages that should silence the Panel
 * mount `<AtlasMindSilent />` (or call `useAtlasMindSilence()` from
 * their own client effects).
 *
 * Refcounted: multiple silence requesters compose, so a child
 * component asking for silence inside a focus surface is a no-op
 * for the outer page.
 */

type SilenceContext = {
  silent: boolean;
  request: () => void;
  release: () => void;
};

const Ctx = createContext<SilenceContext>({
  silent: false,
  request: () => {},
  release: () => {},
});

export function AtlasMindSilenceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [count, setCount] = useState(0);
  const request = useCallback(() => setCount((c) => c + 1), []);
  const release = useCallback(
    () => setCount((c) => Math.max(0, c - 1)),
    [],
  );
  const value = useMemo(
    () => ({ silent: count > 0, request, release }),
    [count, request, release],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useIsAtlasMindSilent(): boolean {
  return useContext(Ctx).silent;
}

/**
 * Refcounted silence request — call from any client component to
 * silence Atlas Mind for the lifetime of the component.
 */
export function useAtlasMindSilence(): void {
  const { request, release } = useContext(Ctx);
  useEffect(() => {
    request();
    return release;
  }, [request, release]);
}

/**
 * Mount this in any focus surface (mock exam, etc.) to silence the
 * Atlas Mind panel for the lifetime of the route. Renders nothing.
 * Equivalent to calling `useAtlasMindSilence()` from a client effect.
 */
export function AtlasMindSilent() {
  useAtlasMindSilence();
  return null;
}
