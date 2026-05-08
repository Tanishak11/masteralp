import { format, formatDistanceToNow } from "date-fns";
import { Award, Eye, ShieldCheck, ShieldOff } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Phase 16 — /ops/credentials.
 *
 * Issuance + verification telemetry, level distribution, top-verified
 * credentials, recent revocations.
 */
export default async function OpsCredentialsPage() {
  const [
    totalIssued,
    issued24h,
    issued7d,
    revoked,
    levelHistogram,
    totalVerifications,
    verifications24h,
    topVerified,
    recentRevocations,
  ] = await Promise.all([
    db.masteryCredential.count(),
    db.masteryCredential.count({
      where: { issuedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    }),
    db.masteryCredential.count({
      where: { issuedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    db.masteryCredential.count({ where: { revokedAt: { not: null } } }),
    db.masteryCredential.groupBy({
      by: ["level"],
      _count: { _all: true },
      where: { revokedAt: null },
    }),
    db.credentialVerificationLog.count(),
    db.credentialVerificationLog.count({
      where: { verifiedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    }),
    db.masteryCredential.findMany({
      where: { revokedAt: null },
      orderBy: { verificationLogs: { _count: "desc" } },
      take: 10,
      select: {
        id: true,
        level: true,
        issuedAt: true,
        student: { select: { name: true, handle: true } },
        universalConcept: { select: { name: true } },
        _count: { select: { verificationLogs: true } },
      },
    }),
    db.masteryCredential.findMany({
      where: { revokedAt: { not: null } },
      orderBy: { revokedAt: "desc" },
      take: 10,
      select: {
        id: true,
        level: true,
        revokedAt: true,
        revocationReason: true,
        student: { select: { name: true } },
        universalConcept: { select: { name: true } },
      },
    }),
  ]);

  const byLevel = new Map(levelHistogram.map((l) => [l.level, l._count._all]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credentials"
        description="Phase 16 — issuance, verification, and revocation telemetry."
      />

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <StatCard label="Total issued" value={totalIssued.toString()} icon={Award} />
        <StatCard label="Issued (24h)" value={issued24h.toString()} icon={ShieldCheck} />
        <StatCard label="Verifications (24h)" value={verifications24h.toString()} icon={Eye} />
        <StatCard label="Revoked" value={revoked.toString()} icon={ShieldOff} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Level distribution (active)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {[1, 2, 3, 4, 5].map((lv) => (
              <Badge key={lv} variant="outline">
                L{lv}: {byLevel.get(lv) ?? 0}
              </Badge>
            ))}
            <span className="text-muted-foreground">
              · 7d issued: {issued7d}
            </span>
            <span className="text-muted-foreground">
              · total verifications: {totalVerifications}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Top verified (top 10)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {topVerified.length === 0 ? (
            <p className="text-xs text-muted-foreground">No credentials issued yet.</p>
          ) : (
            topVerified.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <Badge variant="outline" className="text-[10px]">L{c.level}</Badge>
                <span className="font-medium truncate flex-1 min-w-0">
                  {c.universalConcept.name}
                </span>
                <span className="text-muted-foreground truncate w-32">
                  {c.student.name}
                </span>
                <span className="text-muted-foreground tabular-nums w-24 text-right">
                  {c._count.verificationLogs} views
                </span>
                <code className="text-[10px] text-muted-foreground truncate w-32">
                  {c.id.slice(0, 16)}…
                </code>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {recentRevocations.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Recent revocations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {recentRevocations.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-3 text-xs px-2 py-1 rounded hover:bg-muted/50"
              >
                <Badge variant="outline" className="text-[10px]">L{c.level}</Badge>
                <span className="font-medium truncate flex-1 min-w-0">
                  {c.universalConcept.name}
                </span>
                <span className="text-muted-foreground truncate w-32">
                  {c.student.name}
                </span>
                <span
                  className="text-muted-foreground tabular-nums w-24"
                  title={c.revokedAt ? format(c.revokedAt, "PPpp") : ""}
                >
                  {c.revokedAt ? formatDistanceToNow(c.revokedAt) : "—"} ago
                </span>
                <span className="text-muted-foreground truncate flex-1">
                  {c.revocationReason ?? "(no reason)"}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
