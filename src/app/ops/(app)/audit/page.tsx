import { format } from "date-fns";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/layout/pagination";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

const PAGE_SIZE = 50;

const ADMIN_TYPES = [
  "PROFESSOR_APPROVED",
  "PROFESSOR_REJECTED",
  "USER_ARCHIVED",
  "USER_RESTORED",
  "USER_DELETED",
  "USER_STAFF_GRANTED",
  "USER_STAFF_REVOKED",
] as const;

export default async function OpsAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const page = Math.max(1, parseInt(String(resolved.page ?? "1"), 10) || 1);
  const typeFilter = String(resolved.type ?? "admin");

  const where =
    typeFilter === "admin"
      ? { type: { in: [...ADMIN_TYPES] } }
      : typeFilter === "all"
      ? {}
      : { type: typeFilter as (typeof ADMIN_TYPES)[number] };

  const [totalCount, events] = await Promise.all([
    db.learningEvent.count({ where }),
    db.learningEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  // Bulk-load actor names for display.
  const actorIds = [...new Set(events.map((e) => e.userId))];
  const actors = await db.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true, email: true, role: true },
  });
  const actorMap = new Map(actors.map((a) => [a.id, a]));

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const baseHref = `/ops/audit${typeFilter !== "admin" ? `?type=${typeFilter}` : ""}`;

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="Every admin action across every tenant."
      />

      <Card className="mb-4">
        <CardContent className="flex items-center gap-1 text-xs py-3 flex-wrap">
          {(["admin", "all", ...ADMIN_TYPES] as const).map((t) => (
            <Link
              key={t}
              href={t === "admin" ? "/ops/audit" : `/ops/audit?type=${t}`}
              className={`rounded-md border px-2.5 py-1 ${
                typeFilter === t
                  ? "bg-primary/10 border-primary/30 text-primary"
                  : "hover:bg-muted/40"
              }`}
            >
              {t === "admin" ? "Admin actions" : t === "all" ? "All events" : t}
            </Link>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">{totalCount} events</CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No events match this filter.
            </p>
          ) : (
            <ul className="divide-y font-mono text-xs">
              {events.map((ev) => {
                const actor = actorMap.get(ev.userId);
                const payload = ev.payload as Record<string, unknown> | null;
                const targetEmail =
                  payload && typeof payload === "object"
                    ? (payload.targetEmail as string | undefined)
                    : undefined;
                return (
                  <li key={ev.id} className="flex items-center gap-3 py-2">
                    <Badge variant="outline" className="text-xs shrink-0">
                      {ev.type}
                    </Badge>
                    <span className="text-muted-foreground shrink-0">
                      actor:
                    </span>
                    <span className="truncate shrink">
                      {actor?.email ?? ev.userId.slice(0, 8) + "…"}
                    </span>
                    {targetEmail && (
                      <>
                        <span className="text-muted-foreground shrink-0">→</span>
                        <span className="truncate shrink">{targetEmail}</span>
                      </>
                    )}
                    <span className="text-muted-foreground tabular-nums shrink-0 ml-auto">
                      {format(ev.createdAt, "MMM d HH:mm:ss")}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Pagination currentPage={page} totalPages={totalPages} baseHref={baseHref} />
    </>
  );
}
