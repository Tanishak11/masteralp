"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useCallback } from "react";
import type { SmartStudyView } from "@/lib/services/study-plan-intelligence";

export function useStudyPlan() {
  useSession();
  const queryClient = useQueryClient();

  const query = useQuery<SmartStudyView>({
    queryKey: ["smart-study-view"],
    queryFn: async () => {
      const res = await fetch("/api/student/study-plan/smart");
      if (!res.ok) throw new Error("Failed to load study plan");
      return res.json();
    },
    staleTime: 30_000,
    // While the server is building a cold-start plan in the background,
    // refetch every 6 seconds so the UI flips from the "building" state
    // to the real plan as soon as it's ready. The flag goes false on the
    // very next response after generation finishes.
    refetchInterval: (q) => {
      const data = q.state.data;
      if (data?.isBuildingPlan) return 6_000;
      return false;
    },
    refetchIntervalInBackground: false,
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["smart-study-view"] });
  }, [queryClient]);

  return { ...query, refresh };
}
