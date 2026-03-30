import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Settings } from "lucide-react";

export default async function ProfessorSettingsPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <>
      <PageHeader
        title="Settings"
        description="Account and teaching preferences."
      />
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100">
            <Settings className="h-6 w-6 text-zinc-400" />
          </div>
          <h3 className="mb-1 text-lg font-medium">Settings coming soon</h3>
          <p className="max-w-sm text-center text-sm text-muted-foreground">
            Profile, notifications, and defaults will be configurable here.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
