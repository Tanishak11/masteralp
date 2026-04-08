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
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["smart-study-view"] });
  }, [queryClient]);

  return { ...query, refresh };
}
