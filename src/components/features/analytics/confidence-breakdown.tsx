"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Brain, AlertTriangle, HelpCircle, CheckCircle2 } from "lucide-react";

interface ConceptConfidence {
  conceptId: string;
  name: string;
  mastery: number;
  unstable: number;
  misconception: number;
  knowledgeGap: number;
  total: number;
}

interface Props {
  data: ConceptConfidence[];
  courseWide: {
    mastery: number;
    unstable: number;
    misconception: number;
    knowledgeGap: number;
  };
}

const SIGNAL_COLORS = {
  mastery: "#16a34a",
  unstable: "#eab308",
  misconception: "#dc2626",
  knowledgeGap: "#6b7280",
};

export function ConfidenceBreakdown({ data, courseWide }: Props) {
  const total = courseWide.mastery + courseWide.unstable + courseWide.misconception + courseWide.knowledgeGap;

  const summaryData = [
    { name: "Mastery", value: courseWide.mastery, color: SIGNAL_COLORS.mastery, icon: CheckCircle2 },
    { name: "Unstable", value: courseWide.unstable, color: SIGNAL_COLORS.unstable, icon: HelpCircle },
    { name: "Misconception", value: courseWide.misconception, color: SIGNAL_COLORS.misconception, icon: AlertTriangle },
    { name: "Gap", value: courseWide.knowledgeGap, color: SIGNAL_COLORS.knowledgeGap, icon: Brain },
  ];

  const topMisconceptions = [...data]
    .sort((a, b) => b.misconception - a.misconception)
    .filter((d) => d.misconception > 0)
    .slice(0, 5);

  const topUnstable = [...data]
    .sort((a, b) => b.unstable - a.unstable)
    .filter((d) => d.unstable > 0)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {summaryData.map(({ name, value, color, icon: Icon }) => (
          <Card key={name}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">{name}</p>
                <Icon className="h-4 w-4" style={{ color }} />
              </div>
              <p className="text-2xl font-semibold" style={{ color }}>
                {total > 0 ? Math.round((value / total) * 100) : 0}%
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {value} of {total} responses
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500" />
              Top misconception areas
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topMisconceptions.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No misconception signals detected yet.
              </p>
            ) : (
              <div className="space-y-3">
                {topMisconceptions.map((concept) => (
                  <div key={concept.conceptId}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="font-medium">{concept.name}</span>
                      <Badge variant="destructive" className="text-xs">
                        {concept.misconception} signals
                      </Badge>
                    </div>
                    <Progress
                      value={concept.total > 0 ? (concept.misconception / concept.total) * 100 : 0}
                      className="h-1.5"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-yellow-500" />
              Unstable understanding
            </CardTitle>
          </CardHeader>
          <CardContent>
            {topUnstable.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No unstable understanding signals yet.
              </p>
            ) : (
              <div className="space-y-3">
                {topUnstable.map((concept) => (
                  <div key={concept.conceptId}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="font-medium">{concept.name}</span>
                      <Badge variant="secondary" className="text-xs">
                        {concept.unstable} guesses
                      </Badge>
                    </div>
                    <Progress
                      value={concept.total > 0 ? (concept.unstable / concept.total) * 100 : 0}
                      className="h-1.5"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {data.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">
              Confidence signals per concept
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={Math.max(300, data.length * 40)}>
              <BarChart
                layout="vertical"
                data={data.slice(0, 15).map((d) => ({
                  name: d.name.length > 20 ? d.name.slice(0, 20) + "…" : d.name,
                  Mastery: d.mastery,
                  Unstable: d.unstable,
                  Misconception: d.misconception,
                  Gap: d.knowledgeGap,
                }))}
                margin={{ top: 5, right: 20, left: 5, bottom: 5 }}
              >
                <XAxis type="number" />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="Mastery" stackId="a" fill={SIGNAL_COLORS.mastery} />
                <Bar dataKey="Unstable" stackId="a" fill={SIGNAL_COLORS.unstable} />
                <Bar dataKey="Misconception" stackId="a" fill={SIGNAL_COLORS.misconception} />
                <Bar dataKey="Gap" stackId="a" fill={SIGNAL_COLORS.knowledgeGap} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
