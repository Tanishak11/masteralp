import { format } from "date-fns";
import { UserCog, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { PromoteStaffForm } from "@/components/features/ops/promote-staff-form";
import { DemoteStaffButton } from "@/components/features/ops/demote-staff-button";

export default async function OpsTeamPage() {
  const staff = await db.user.findMany({
    where: { role: "MASTERALP_STAFF", deletedAt: null },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      preferences: true,
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <>
      <PageHeader
        title="MasterAlp Team"
        description="Every user with MASTERALP_STAFF role. They can see /ops and delete admin accounts."
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <UserCog className="h-4 w-4" />
            Promote an existing user
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">
            Have them sign up as a regular user first, then promote by email.
          </p>
          <PromoteStaffForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium">
            Current staff ({staff.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {staff.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">
              No staff yet. Promote yourself via SQL to bootstrap:
              <code className="ml-1 text-xs bg-muted px-1.5 py-0.5 rounded">
                UPDATE users SET role=&apos;MASTERALP_STAFF&apos; WHERE email=&apos;you@…&apos;
              </code>
            </p>
          ) : (
            <ul className="divide-y">
              {staff.map((s) => {
                const prevRole =
                  s.preferences && typeof s.preferences === "object"
                    ? ((s.preferences as Record<string, unknown>).prevRole as string | undefined)
                    : undefined;
                return (
                  <li
                    key={s.id}
                    className="flex items-center gap-3 py-2.5"
                  >
                    <div className="h-9 w-9 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center text-xs font-semibold shrink-0">
                      {s.name?.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) ?? "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{s.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{s.email}</p>
                    </div>
                    <Badge variant="default" className="text-xs shrink-0">
                      <Sparkles className="mr-1 h-3 w-3" />
                      Staff
                    </Badge>
                    {prevRole && (
                      <span className="text-xs text-muted-foreground shrink-0 hidden sm:inline">
                        was {prevRole}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums shrink-0 hidden md:inline">
                      since {format(s.createdAt, "MMM yyyy")}
                    </span>
                    <DemoteStaffButton userId={s.id} email={s.email} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
