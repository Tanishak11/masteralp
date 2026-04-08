"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  interventionId: string;
  courseId: string;
}

export function ResolveButton({ interventionId, courseId }: Props) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleResolve() {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/interventions/${interventionId}`,
        { method: "PATCH" }
      );
      if (!res.ok) throw new Error("Failed");
      toast.success("Intervention resolved");
      router.refresh();
    } catch {
      toast.error("Failed to resolve");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={handleResolve} disabled={loading}>
      {loading ? (
        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
      ) : (
        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
      )}
      Resolve
    </Button>
  );
}
