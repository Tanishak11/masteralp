import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft, SearchX } from "lucide-react";

export default function ProfessorNotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
        <SearchX className="h-6 w-6 text-muted-foreground" />
      </div>
      <h2 className="text-lg font-semibold">Page not found</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        This page doesn&apos;t exist or you don&apos;t have access to it.
      </p>
      <Button asChild variant="outline" size="sm" className="mt-6">
        <Link href="/professor/overview">
          <ArrowLeft className="mr-2 h-3.5 w-3.5" />
          Back to overview
        </Link>
      </Button>
    </div>
  );
}
