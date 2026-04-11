import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, children, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between mb-8", className)}>
      <div className="min-w-0 animate-in-up">
        <h1 className="page-title text-2xl sm:text-3xl">{title}</h1>
        {description && (
          <p className="text-muted-foreground mt-1.5 text-[15px]">{description}</p>
        )}
      </div>
      {children && <div className="flex items-center gap-2 mt-3 sm:mt-0 shrink-0">{children}</div>}
    </div>
  );
}
