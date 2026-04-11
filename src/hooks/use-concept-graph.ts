"use client";

import { useQuery } from "@tanstack/react-query";
import type { ConceptGraphView } from "@/lib/services/concept-graph";

export function useConceptGraph(courseId: string | undefined) {
  return useQuery<ConceptGraphView>({
    queryKey: ["concept-graph", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/student/concept-graph?courseId=${courseId}`);
      if (!res.ok) throw new Error("Failed to load concept graph");
      return res.json();
    },
    staleTime: 60_000,
    enabled: !!courseId,
  });
}
