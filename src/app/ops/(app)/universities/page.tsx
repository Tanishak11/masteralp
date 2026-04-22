import Link from "next/link";
import { format } from "date-fns";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getUniversitiesSnapshot } from "@/lib/services/ops-metrics";

function formatMoney(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

export default async function OpsUniversitiesPage() {
  const unis = await getUniversitiesSnapshot();

  return (
    <>
      <PageHeader
        title="Universities"
        description="All tenants on the platform."
      />

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            {unis.length} {unis.length === 1 ? "university" : "universities"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {unis.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No universities yet.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground text-left">
                  <th className="pb-2 font-medium">University</th>
                  <th className="pb-2 font-medium tabular-nums">Users</th>
                  <th className="pb-2 font-medium tabular-nums">Profs</th>
                  <th className="pb-2 font-medium tabular-nums">Students</th>
                  <th className="pb-2 font-medium tabular-nums">Courses</th>
                  <th className="pb-2 font-medium tabular-nums">Active 7d</th>
                  <th className="pb-2 font-medium tabular-nums">Paying</th>
                  <th className="pb-2 font-medium tabular-nums">Monthly</th>
                  <th className="pb-2 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {unis.map((u) => (
                  <tr key={u.id} className="hover:bg-muted/20">
                    <td className="py-2">
                      <Link
                        href={`/ops/universities/${u.id}`}
                        className="hover:text-primary inline-flex flex-col gap-0"
                      >
                        <span className="font-medium">{u.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {u.slug}
                        </span>
                      </Link>
                    </td>
                    <td className="py-2 tabular-nums">{u.userCount}</td>
                    <td className="py-2 tabular-nums">{u.professorCount}</td>
                    <td className="py-2 tabular-nums">{u.studentCount}</td>
                    <td className="py-2 tabular-nums">{u.courseCount}</td>
                    <td className="py-2 tabular-nums">{u.activeLast7d}</td>
                    <td className="py-2 tabular-nums">
                      {u.paying > 0 ? (
                        <Badge variant="default" className="text-xs">
                          {u.paying}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2 tabular-nums">
                      {formatMoney(u.estimatedMonthlyUsd)}
                    </td>
                    <td className="py-2 tabular-nums text-muted-foreground text-xs">
                      {format(u.createdAt, "MMM d, yyyy")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
