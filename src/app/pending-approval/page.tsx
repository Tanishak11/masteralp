import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignOutLink } from "@/components/auth/sign-out-link";
import { AutoRefresh } from "./auto-refresh";

export const metadata = { title: "Under review — MasterAlp" };

export default async function PendingApprovalPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // Anyone who isn't a PENDING professor doesn't belong here. Route them
  // onwards so they don't get stuck.
  if (session.user.role !== "PROFESSOR") redirect("/dashboard");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, approvalStatus: true },
  });
  if (!user) redirect("/login");

  if (user.approvalStatus === "APPROVED") redirect("/dashboard");
  if (user.approvalStatus === "REJECTED") redirect("/approval-rejected");

  return (
    <AuthShell
      step={2}
      heroTitle="Hang tight —"
      heroSubtitle="an admin is reviewing you."
      heroDescription="Your professor application is queued for approval. We'll email you the moment it's accepted, or you can leave this tab open and we'll redirect you automatically."
      footer={<SignOutLink label="Sign out" />}
    >
      <Card className="border-0 shadow-none">
        <CardHeader className="px-0 pb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="h-11 w-11 rounded-full bg-amber-500/10 flex items-center justify-center shrink-0">
              <Clock className="h-6 w-6 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Account under review
              </CardTitle>
              <CardDescription className="mt-1">
                Your professor application is pending admin approval.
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

          <ul className="space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-3">
              <span className="font-medium text-foreground min-w-[22px]">1.</span>
              <span>An admin reviews your submission — usually within one business day.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-medium text-foreground min-w-[22px]">2.</span>
              <span>
                You&rsquo;ll get an email as soon as you&rsquo;re approved. This page
                also auto-refreshes — you&rsquo;ll be redirected the moment we flip
                the switch.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-medium text-foreground min-w-[22px]">3.</span>
              <span>Then you&rsquo;ll pick a subscription and be on your way.</span>
            </li>
          </ul>

          <p className="text-[11px] text-center text-muted-foreground pt-2">
            Questions? Email{" "}
            <a
              href="mailto:support@masteralp.com"
              className="underline hover:text-foreground"
            >
              support@masteralp.com
            </a>
          </p>
        </CardContent>
      </Card>

      <AutoRefresh />
    </AuthShell>
  );
}
