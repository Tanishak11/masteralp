"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { TrendingUp } from "lucide-react";

interface DataPoint {
  label: string;
  score: number;
}

interface Props {
  data: DataPoint[];
  title?: string;
}

export function PerformanceTrend({ data, title = "Score trend" }: Props) {
  if (data.length < 2) return null;

  const first = data[0].score;
  const last = data[data.length - 1].score;
  const trend = last - first;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            {title}
          </CardTitle>
          <span
            className={`text-sm font-semibold ${
              trend > 0 ? "text-green-600" : trend < 0 ? "text-red-600" : "text-muted-foreground"
            }`}
          >
            {trend > 0 ? "+" : ""}{trend.toFixed(0)}%
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(215, 20%, 90%)" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={{
                borderRadius: "8px",
                border: "1px solid hsl(215, 20%, 90%)",
                fontSize: "13px",
              }}
              formatter={(value) => [`${Number(value)}%`, "Score"]}
            />
            <Line
              type="monotone"
              dataKey="score"
              stroke="hsl(220, 80%, 55%)"
              strokeWidth={2}
              dot={{ r: 3, fill: "hsl(220, 80%, 55%)" }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
