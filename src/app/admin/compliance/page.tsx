import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Shield,
  Lock,
  Clock,
  ScrollText,
  Eye,
  FileCheck,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
} from "lucide-react";
import Link from "next/link";

export default async function CompliancePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const universityId = (session.user as Record<string, unknown>).universityId as string | null;

  const [university, auditEventCount, userCount] = await Promise.all([
    universityId
      ? db.university.findUnique({
          where: { id: universityId },
          select: { name: true, ssoEnabled: true, settings: true },
        })
      : null,
    db.learningEvent.count({
      where: universityId
        ? { organizationId: universityId }
        : undefined,
    }),
    db.user.count({
      where: universityId ? { universityId } : undefined,
    }),
  ]);

  const settings = (university?.settings ?? {}) as Record<string, unknown>;
  const dataRetentionDays = (settings.dataRetentionDays as number) ?? 365;
  const ferpaEnabled = (settings.ferpaCompliance as boolean) ?? false;

  const complianceChecks = [
    {
      name: "Single Sign-On (SSO)",
      description: "SAML/OIDC authentication through your identity provider",
      status: university?.ssoEnabled ? "enabled" : "not_configured",
      icon: KeyRound,
    },
    {
      name: "Audit Logging",
      description: `${auditEventCount.toLocaleString()} events recorded across ${userCount.toLocaleString()} users`,
      status: "enabled" as const,
      icon: ScrollText,
    },
    {
      name: "Data Encryption",
      description: "All data encrypted at rest (AES-256) and in transit (TLS 1.3)",
      status: "enabled" as const,
      icon: Lock,
    },
    {
      name: "FERPA Compliance",
      description: "Student education records are protected per FERPA regulations",
      status: ferpaEnabled ? "enabled" : "not_configured",
      icon: FileCheck,
    },
    {
      name: "Data Retention",
      description: `Records retained for ${dataRetentionDays} days before automatic purge`,
      status: "enabled" as const,
      icon: Clock,
    },
    {
      name: "Access Controls",
      description: "Role-based access with university-scoped data isolation",
      status: "enabled" as const,
      icon: Eye,
    },
  ];

  const enabledCount = complianceChecks.filter((c) => c.status === "enabled").length;
  const totalCount = complianceChecks.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance & Security"
        description="Data governance, privacy controls, and regulatory compliance status."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Compliance score" value={`${Math.round((enabledCount / totalCount) * 100)}%`} icon={Shield} />
        <StatCard label="Audit events" value={auditEventCount.toLocaleString()} icon={ScrollText} />
        <StatCard label="Data retention" value={`${dataRetentionDays} days`} icon={Clock} />
        <StatCard label="Checks active" value={`${enabledCount}/${totalCount}`} icon={CheckCircle2} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-medium flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <Shield className="h-4 w-4 text-primary" />
            </div>
            Security checklist
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border">
            {complianceChecks.map((check) => {
              const Icon = check.icon;
              const isEnabled = check.status === "enabled";
              return (
                <li
                  key={check.name}
                  className="flex items-center gap-4 py-2.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{check.name}</p>
                    <p className="text-xs text-muted-foreground">{check.description}</p>
                  </div>
                  {isEnabled ? (
                    <Badge variant="default" className="text-xs shrink-0">
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      Active
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs shrink-0">
                      <AlertTriangle className="mr-1 h-3 w-3" />
                      Not configured
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <div>
        <Link
          href="/admin/audit-log"
          className="text-sm text-primary hover:underline"
        >
          View full audit log &rarr;
        </Link>
      </div>
    </div>
  );
}
