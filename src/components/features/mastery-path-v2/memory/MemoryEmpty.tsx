import { Brain } from "lucide-react";

export function MemoryEmpty() {
  return (
    <div className="rounded-2xl border border-dashed p-10 text-center">
      <Brain className="mx-auto h-8 w-8 text-muted-foreground/60" />
      <p className="mt-3 text-sm font-medium">Atlas hasn&apos;t learned anything about you yet.</p>
      <p className="mt-1 text-xs text-muted-foreground">
        As you talk with the tutor and finish sessions, facts will appear here.
        You can edit or delete anything at any time.
      </p>
    </div>
  );
}
