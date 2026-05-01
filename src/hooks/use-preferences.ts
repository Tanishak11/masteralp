"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Preferences, DeepPartial } from "@/lib/services/preferences-shared";

/**
 * UX Wave 6 — Client hook for User.preferences round-trip.
 *
 * Reads the strongly-typed preferences object from /api/user/preferences
 * and exposes an optimistic update mutation. Consumers patch only the
 * keys they care about; the server deep-merges and revalidates.
 */

const QUERY_KEY = ["user-preferences"] as const;

export function usePreferences() {
  const queryClient = useQueryClient();

  const query = useQuery<Preferences>({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/user/preferences");
      if (!res.ok) throw new Error("Failed to load preferences");
      return res.json();
    },
    staleTime: 60_000,
  });

  const mutation = useMutation<Preferences, Error, DeepPartial<Preferences>>({
    mutationFn: async (patch) => {
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? "Failed to update preferences");
      }
      return res.json();
    },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      const previous = queryClient.getQueryData<Preferences>(QUERY_KEY);
      if (previous) {
        queryClient.setQueryData<Preferences>(
          QUERY_KEY,
          deepMergeOptimistic(previous, patch),
        );
      }
      return { previous };
    },
    onError: (_err, _patch, ctx) => {
      const previous = (ctx as { previous?: Preferences } | undefined)
        ?.previous;
      if (previous) queryClient.setQueryData(QUERY_KEY, previous);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(QUERY_KEY, data);
    },
  });

  return {
    preferences: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    update: mutation.mutate,
    updateAsync: mutation.mutateAsync,
    isUpdating: mutation.isPending,
  };
}

function deepMergeOptimistic<T>(base: T, patch: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return (patch as unknown as T) ?? base;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const baseVal = (base as Record<string, unknown>)[k];
    if (isPlainObject(baseVal) && isPlainObject(v)) {
      out[k] = deepMergeOptimistic(baseVal, v as DeepPartial<typeof baseVal>);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
