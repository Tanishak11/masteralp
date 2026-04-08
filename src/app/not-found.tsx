import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GraduationCap, ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="text-center">
        <div className="mb-6 mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
          <GraduationCap className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-semibold">Page not found</h1>
        <p className="mt-1.5 text-sm text-muted-foreground max-w-sm mx-auto">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <Button asChild variant="outline" size="sm" className="mt-6">
          <Link href="/dashboard">
            <ArrowLeft className="mr-2 h-3.5 w-3.5" />
            Go to dashboard
          </Link>
        </Button>
      </div>
    </div>
  );
}
