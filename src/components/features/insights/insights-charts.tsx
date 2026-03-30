"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3 } from "lucide-react";

interface InsightsChartsProps {
  distributionData: { range: string; count: number }[];
  topicData: { name: string; mastery: number; responses: number }[];
  assessmentData: { name: string; average: number; submissions: number }[];
}

function getDistributionColor(range: string) {
  switch (range) {
    case "0-49": return "hsl(0, 72%, 51%)";
    case "50-59": return "hsl(25, 95%, 53%)";
    case "60-69": return "hsl(45, 93%, 47%)";
    case "70-79": return "hsl(142, 71%, 45%)";
    case "80-89": return "hsl(142, 76%, 36%)";
    case "90-100": return "hsl(160, 84%, 39%)";
    default: return "hsl(215, 20%, 65%)";
  }
}

function getMasteryColor(mastery: number) {
  if (mastery < 50) return "hsl(0, 72%, 51%)";
  if (mastery < 70) return "hsl(45, 93%, 47%)";
  return "hsl(142, 71%, 45%)";
}

export function InsightsCharts({ distributionData, topicData, assessmentData }: InsightsChartsProps) {
  const hasData = distributionData.some((d) => d.count > 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Score Distribution
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!hasData ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No graded attempts yet.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={distributionData} margin={{ top: 5, right: 5, bottom: 5, left: -15 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(215, 20%, 90%)" />
                <XAxis dataKey="range" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid hsl(215, 20%, 90%)",
                    fontSize: "13px",
                  }}
                />
                <Bar dataKey="count" name="Students" radius={[4, 4, 0, 0]}>
                  {distributionData.map((entry) => (
                    <Cell key={entry.range} fill={getDistributionColor(entry.range)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            Assessment Averages
          </CardTitle>
        </CardHeader>
        <CardContent>
          {assessmentData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No assessments with submissions yet.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={assessmentData}
                margin={{ top: 5, right: 5, bottom: 5, left: -15 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(215, 20%, 90%)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid hsl(215, 20%, 90%)",
                    fontSize: "13px",
                  }}
                  formatter={(value) => [`${Number(value ?? 0)}%`, "Average"]}
                />
                <Bar dataKey="average" name="Average %" radius={[4, 4, 0, 0]}>
                  {assessmentData.map((entry) => (
                    <Cell key={entry.name} fill={getMasteryColor(entry.average)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {topicData.length > 0 && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              Topic Mastery Overview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={Math.max(200, topicData.length * 36)}>
              <BarChart
                data={topicData}
                layout="vertical"
                margin={{ top: 5, right: 20, bottom: 5, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(215, 20%, 90%)" />
                <XAxis type="number" tick={{ fontSize: 12 }} domain={[0, 100]} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={140}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid hsl(215, 20%, 90%)",
                    fontSize: "13px",
                  }}
                  formatter={(value) => [`${Number(value ?? 0)}%`, "Mastery"]}
                />
                <Bar dataKey="mastery" name="Mastery %" radius={[0, 4, 4, 0]}>
                  {topicData.map((entry) => (
                    <Cell key={entry.name} fill={getMasteryColor(entry.mastery)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
