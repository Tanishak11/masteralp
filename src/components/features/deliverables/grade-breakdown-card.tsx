import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3 } from "lucide-react";

interface GradeCategory {
  category: string;
  weight: number;
  notes?: string | null;
}

/** Renders the course-level grade-composition table when the syllabus
 *  includes one. Accepts a raw Prisma.JsonValue since that's what the
 *  Syllabus model stores — we guard the shape at render time. */
export function DeliverableGradeBreakdownCard({ breakdown }: { breakdown: unknown }) {
  const categories = normalize(breakdown);
  if (categories.length === 0) return null;
  const total = categories.reduce((sum, c) => sum + c.weight, 0);
  // Sanity: weights should sum to ~1.0. If the total is way off we still
  // render but show the sum so the professor can fix the syllabus.
  const totalPct = Math.round(total * 100);
  const sane = totalPct >= 90 && totalPct <= 110;

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4" />
          Grade breakdown
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {categories.map((c) => {
          const pct = Math.round(c.weight * 100);
          return (
            <div key={c.category} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{c.category}</span>
                <span className="text-muted-foreground tabular-nums">{pct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              {c.notes && (
                <div className="text-xs text-muted-foreground">{c.notes}</div>
              )}
            </div>
          );
        })}
        {!sane && (
          <div className="text-xs text-amber-700 dark:text-amber-300 pt-2 border-t">
            Weights sum to {totalPct}% — the syllabus table may have a typo.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function normalize(raw: unknown): GradeCategory[] {
  if (!Array.isArray(raw)) return [];
  const out: GradeCategory[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const category = typeof rec.category === "string" ? rec.category : null;
    const weight =
      typeof rec.weight === "number" && Number.isFinite(rec.weight) ? rec.weight : null;
    if (!category || weight === null) continue;
    out.push({
      category,
      weight,
      notes: typeof rec.notes === "string" ? rec.notes : null,
    });
  }
  return out;
}
