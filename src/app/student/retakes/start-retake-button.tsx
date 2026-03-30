"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Loader2, Play } from "lucide-react";

type Props = {
  retakeId: string;
  assessmentId: string;
};

export function StartRetakeButton({ retakeId, assessmentId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleStart() {
    setLoading(true);
    try {
      const res = await fetch(`/api/retakes/${retakeId}/start`, {
        method: "POST",
      });
      const data = (await res.json()) as { attempt?: { id: string } };
      if (res.ok && data.attempt?.id) {
        router.push(
          `/student/assessments/${assessmentId}/take/${data.attempt.id}`
        );
        return;
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button size="sm" onClick={handleStart} disabled={loading}>
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Play className="h-4 w-4" />
      )}
      Start retake
    </Button>
  );
}
