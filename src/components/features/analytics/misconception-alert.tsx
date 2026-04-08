import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";

interface MisconceptionAlertData {
  conceptName: string;
  courseId: string;
  courseName: string;
  studentCount: number;
  students: { id: string; name: string }[];
}

interface MisconceptionAlertListProps {
  alerts: MisconceptionAlertData[];
}

export function MisconceptionAlertList({ alerts }: MisconceptionAlertListProps) {
  if (alerts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-6">
        No active misconception signals. Looking good.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {alerts.map((alert, idx) => (
        <Card key={`${alert.conceptName}-${idx}`} className="border-red-200/60">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-sm">
                    {alert.studentCount} student{alert.studentCount !== 1 ? "s" : ""} may
                    have a misconception about &quot;{alert.conceptName}&quot;
                  </p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {alert.courseName} &middot; Answered with high confidence but got it wrong
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {alert.students.slice(0, 5).map((s) => (
                    <Badge key={s.id} variant="secondary" className="text-xs font-normal">
                      {s.name}
                    </Badge>
                  ))}
                  {alert.students.length > 5 && (
                    <Badge variant="outline" className="text-xs font-normal">
                      +{alert.students.length - 5} more
                    </Badge>
                  )}
                </div>
                <Link
                  href={`/professor/courses/${alert.courseId}/mastery`}
                  className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
                >
                  View mastery heatmap
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
