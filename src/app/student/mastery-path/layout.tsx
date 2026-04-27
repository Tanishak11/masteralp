import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { TabNav } from "@/components/features/mastery-path/shell/TabNav";

export default async function MasteryPathLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6">
      <TabNav />
      <div className="mt-6">{children}</div>
    </div>
  );
}
