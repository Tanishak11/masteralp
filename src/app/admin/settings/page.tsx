import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Settings,
  Building2,
  Globe,
  Shield,
  Bell,
  CheckCircle2,
  Clock,
  FileCheck,
  KeyRound,
  Users,
} from "lucide-react";

export default async function AdminSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const universityId = (session.user as Record<string, unknown>).universityId as string | null;

  const university = universityId
    ? await db.university.findUnique({
        where: { id: universityId },
        select: {
          id: true,
          name: true,
          slug: true,
          domain: true,
          ssoEnabled: true,
          settings: true,
          _count: { select: { users: true, courses: true } },
        },
      })
    : null;

  const settings = (university?.settings ?? {}) as Record<string, unknown>;
  const dataRetentionDays = (settings.dataRetentionDays as number) ?? 365;
  const ferpaEnabled = (settings.ferpaCompliance as boolean) ?? false;
  const emailNotifications = (settings.emailNotifications as boolean) ?? true;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Institution configuration and preferences."
      />

      <div className="space-y-6 max-w-2xl">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Institution
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium">{university?.name ?? "—"}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <span className="text-muted-foreground">Slug</span>
              <Badge variant="secondary" className="font-mono text-xs">
                {university?.slug ?? "—"}
              </Badge>
            </div>
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Email domain</span>
              </div>
              <span className="font-medium">{university?.domain ?? "Not set"}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <div className="flex items-center gap-2">
                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">Users</span>
              </div>
              <span className="font-medium">{university?._count.users ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-muted-foreground">Courses</span>
              <span className="font-medium">{university?._count.courses ?? 0}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Security & Compliance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium">Single Sign-On (SSO)</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 ml-5.5">
                  SAML/OIDC authentication via your identity provider.
                </p>
              </div>
              {university?.ssoEnabled ? (
                <Badge variant="default" className="text-xs shrink-0">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Enabled
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs shrink-0">
                  Not configured
                </Badge>
              )}
            </div>
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <FileCheck className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium">FERPA compliance</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 ml-5.5">
                  Additional protections for student education records.
                </p>
              </div>
              {ferpaEnabled ? (
                <Badge variant="default" className="text-xs shrink-0">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Active
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs shrink-0">
                  Off
                </Badge>
              )}
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium">Data retention</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 ml-5.5">
                  Learning events older than this are automatically purged.
                </p>
              </div>
              <Badge variant="secondary" className="text-xs shrink-0">
                {dataRetentionDays} days
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Notifications
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between py-2 text-sm">
              <div>
                <span className="font-medium">Email notifications</span>
                <p className="text-xs text-muted-foreground mt-0.5">
                  System notifications sent to admin email addresses.
                </p>
              </div>
              {emailNotifications ? (
                <Badge variant="default" className="text-xs shrink-0">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Enabled
                </Badge>
              ) : (
                <Badge variant="outline" className="text-xs shrink-0">
                  Off
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Settings className="h-4 w-4" />
              Account
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium">{session.user.name}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b text-sm">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium">{session.user.email}</span>
            </div>
            <div className="flex items-center justify-between py-2 text-sm">
              <span className="text-muted-foreground">Role</span>
              <Badge variant="destructive" className="text-xs">Admin</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
