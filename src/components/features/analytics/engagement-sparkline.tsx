"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

interface DayPoint {
  date: string;
  activeStudents: number;
  sessions: number;
}

// Compact 14-day area chart used by the engagement dashboard.
// Two series stacked on the same y-axis — active students (filled) and
// session count (line). Tooltip shows both values for the day.
export function EngagementSparkline({ data }: { data: DayPoint[] }) {
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 4, right: 4, left: -20, bottom: 0 }}
        >
          <defs>
            <linearGradient id="activeStudentsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.45} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="hsl(var(--border))"
            opacity={0.4}
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={(d: string) => d.slice(5)} // MM-DD
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={32}
          />
          <Tooltip
            cursor={{ stroke: "hsl(var(--primary))", strokeWidth: 1, strokeOpacity: 0.4 }}
            contentStyle={{
              background: "hsl(var(--popover))",
              border: "1px solid hsl(var(--border))",
              borderRadius: 6,
              fontSize: 12,
            }}
            labelFormatter={(d) => String(d)}
          />
          <Area
            type="monotone"
            dataKey="activeStudents"
            name="Active students"
            stroke="hsl(var(--primary))"
            strokeWidth={2}
            fill="url(#activeStudentsFill)"
          />
          <Area
            type="monotone"
            dataKey="sessions"
            name="Sessions"
            stroke="hsl(var(--muted-foreground))"
            strokeWidth={1.5}
            fillOpacity={0}
            strokeDasharray="3 3"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
