import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { XCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignOutLink } from "@/components/auth/sign-out-link";

export const metadata = { title: "Application reviewed — MasterAlp" };

export default async function ApprovalRejectedPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  if (session.user.role !== "PROFESSOR") redirect("/dashboard");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, approvalStatus: true, approvalReason: true },
  });
  if (!user) redirect("/login");

  if (user.approvalStatus === "APPROVED") redirect("/dashboard");
  if (user.approvalStatus === "PENDING") redirect("/pending-approval");

  return (
    <AuthShell
      heroTitle="Application"
      heroSubtitle="reviewed."
      heroDescription="An admin has reviewed your professor application. If you believe this was a mistake, our support team is here to help."
      footer={<SignOutLink label="Sign out" />}
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="h-11 w-11 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
              <XCircle className="h-6 w-6 text-destructive" />
            </div>
            <div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Account not approved
              </CardTitle>
              <CardDescription className="mt-1">
                Your professor application wasn&rsquo;t approved at this time.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-0 space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm space-y-2">
            <p className="text-muted-foreground text-xs uppercase tracking-wide font-medium">
              Signed in as
            </p>
            <p className="font-medium">{user.email}</p>
          </div>

          {user.approvalReason ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-destructive mb-1.5">
                Reason
              </p>
              <p className="text-foreground/90 leading-relaxed">
                {user.approvalReason}
              </p>
            </div>
          ) : null}

          <p className="text-sm text-muted-foreground leading-relaxed">
            If you think this is an error — for example, you&rsquo;re an
            instructor at a partnered institution — please reply to the email
            we sent you or contact support below.
          </p>

          <p className="text-[11px] text-center text-muted-foreground pt-2">
            <a
              href="mailto:support@masteralp.com"
              className="underline hover:text-foreground"
            >
              Contact support@masteralp.com
            </a>
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
