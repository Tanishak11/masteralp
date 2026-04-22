import { subDays } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import type { LearningEventType } from "@/generated/prisma/enums";

// Learning-event types that map to concrete product features. Extend as
// new events are emitted (ONBOARDING_STEP_COMPLETED, AI_GRADING_USED, etc.).
const FEATURE_EVENTS: Array<{ type: LearningEventType; label: string; description: string }> = [
  { type: "CLASS_REVIEW_GENERATED", label: "Class Review", description: "AI-generated post-assessment review session." },
  { type: "STUDY_PLAN_GENERATED", label: "Study Plans", description: "Per-student study plans (post-grading)." },
  { type: "ASSESSMENT_SUBMITTED", label: "Assessments taken", description: "Any student submitting any assessment." },
  { type: "MISSION_COMPLETED", label: "Study missions", description: "Study-plan missions fully completed." },
  { type: "BOSS_ROUND_COMPLETED", label: "Boss rounds", description: "Gamified mastery checkpoints cleared." },
  { type: "MICRO_LESSON_COMPLETED", label: "Micro-lessons", description: "Short lesson cards finished." },
  { type: "EXPLANATION_VIEWED", label: "Explanations viewed", description: "AI-generated why-you-were-wrong reads." },
  { type: "INTERVENTION_CREATED", label: "Interventions", description: "Professor-to-student messages created." },
];

export default async function OpsUsagePage() {
  const since30 = subDays(new Date(), 30);
  const since7 = subDays(new Date(), 7);

  // One aggregate per feature. Keep the query compact by counting in parallel.
  const results = await Promise.all(
    FEATURE_EVENTS.map(async (f) => {
      const [total, seven, distinctUsers] = await Promise.all([
        db.learningEvent.count({
          where: { type: f.type as LearningEventType, createdAt: { gte: since30 } },
        }),
        db.learningEvent.count({
          where: { type: f.type as LearningEventType, createdAt: { gte: since7 } },
        }),
        db.learningEvent.findMany({
          where: { type: f.type as LearningEventType, createdAt: { gte: since30 } },
          distinct: ["userId"],
          select: { userId: true },
        }),
      ]);
      return {
        ...f,
        count30: total,
        count7: seven,
        distinctUsers30: distinctUsers.length,
      };
    })
  );

  return (
    <>
      <PageHeader
        title="Feature Usage"
        description="Raw event counts per feature. Signal of what's getting used."
      />

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">Feature adoption · last 30 days</CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground text-left">
                <th className="pb-2 font-medium">Feature</th>
                <th className="pb-2 font-medium tabular-nums text-right">Events 30d</th>
                <th className="pb-2 font-medium tabular-nums text-right">Events 7d</th>
                <th className="pb-2 font-medium tabular-nums text-right">Unique users 30d</th>
                <th className="pb-2 font-medium tabular-nums text-right">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {results.map((r) => {
                // Crude trend: extrapolate 7d × (30/7) and compare to 30d total.
                const projected30 = (r.count7 * 30) / 7;
                const delta = r.count30 > 0 ? (projected30 - r.count30) / r.count30 : 0;
                const trendLabel =
                  r.count30 === 0
                    ? "—"
                    : delta > 0.1
                    ? `↑ ${Math.round(delta * 100)}%`
                    : delta < -0.1
                    ? `↓ ${Math.round(Math.abs(delta) * 100)}%`
                    : "flat";
                const trendColor =
                  delta > 0.1
                    ? "text-success"
                    : delta < -0.1
                    ? "text-destructive"
                    : "text-muted-foreground";

                return (
                  <tr key={r.type}>
                    <td className="py-2">
                      <div className="flex flex-col">
                        <span className="font-medium">{r.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {r.description}
                        </span>
                        <Badge variant="outline" className="text-xs w-fit mt-0.5 font-mono">
                          {r.type}
                        </Badge>
                      </div>
                    </td>
                    <td className="py-2 tabular-nums text-right">{r.count30.toLocaleString()}</td>
                    <td className="py-2 tabular-nums text-right">{r.count7.toLocaleString()}</td>
                    <td className="py-2 tabular-nums text-right">{r.distinctUsers30.toLocaleString()}</td>
                    <td className={`py-2 tabular-nums text-right text-xs ${trendColor}`}>
                      {trendLabel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </>
  );
}
