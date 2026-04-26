import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isV2Enabled } from "@/lib/feature-flags";
import { TabNav } from "@/components/features/mastery-path-v2/shell/TabNav";

export default async function MasteryPathV2Layout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const enabled = await isV2Enabled(session.user.id);
  if (!enabled) redirect("/student/study-plan");

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6">
      <TabNav />
      <div className="mt-6">{children}</div>
    </div>
  );
}
