import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Status = "TRAINING" | "READY" | "ACTIVE" | "RETIRED";

const styles: Record<Status, string> = {
  TRAINING: "border-amber-500/40 text-amber-400 bg-amber-500/5",
  READY: "border-blue-500/40 text-blue-400 bg-blue-500/5",
  ACTIVE: "border-emerald-500/40 text-emerald-400 bg-emerald-500/5",
  RETIRED: "border-muted-foreground/40 text-muted-foreground bg-muted/30",
};

export function ModelVersionStatusPill({ status }: { status: Status }) {
  return (
    <Badge variant="outline" className={cn("text-[10px] uppercase", styles[status])}>
      {status}
    </Badge>
  );
}
