"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { format } from "date-fns";
import { MessageSquare, Check, Loader2, BookOpen, Target, Clock, Inbox } from "lucide-react";

interface Intervention {
  id: string;
  type: string;
  title: string;
  message: string | null;
  status: string;
  createdAt: string;
  teacher: { name: string };
  course: { title: string; code: string };
}

interface Props {
  interventions: Intervention[];
  onAcknowledge: () => void;
}

const TYPE_ICONS: Record<string, typeof BookOpen> = {
  REVIEW_TOPIC: BookOpen,
  PRACTICE_CONCEPT: Target,
  OFFICE_HOURS: Clock,
  GENERAL_MESSAGE: MessageSquare,
};

export function InterventionInbox({ interventions, onAcknowledge }: Props) {
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function handleAcknowledge(id: string) {
    setLoadingId(id);
    try {
      const res = await fetch("/api/student/interventions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interventionId: id }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Marked as seen");
      onAcknowledge();
    } catch {
      toast.error("Failed to acknowledge");
    } finally {
      setLoadingId(null);
    }
  }

  if (interventions.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center py-10">
          <Inbox className="h-8 w-8 text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">No messages from your professors</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {interventions.map((intervention) => {
        const Icon = TYPE_ICONS[intervention.type] ?? MessageSquare;
        const isActive = intervention.status === "ACTIVE";
        return (
          <Card
            key={intervention.id}
            className={isActive ? "border-primary/30 bg-primary/[0.02]" : ""}
          >
            <CardContent className="py-4">
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{intervention.title}</span>
                    {isActive && (
                      <Badge variant="default" className="text-xs">New</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    From {intervention.teacher.name} &middot; {intervention.course.code}
                    {" "}&middot;{" "}
                    {format(new Date(intervention.createdAt), "MMM d")}
                  </p>
                  {intervention.message && (
                    <p className="mt-2 text-sm bg-muted/30 rounded-lg p-3 leading-relaxed">
                      {intervention.message}
                    </p>
                  )}
                  {isActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      disabled={loadingId === intervention.id}
                      onClick={() => handleAcknowledge(intervention.id)}
                    >
                      {loadingId === intervention.id ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Got it
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
