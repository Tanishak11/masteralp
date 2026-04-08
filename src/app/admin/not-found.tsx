import Link from "next/link";

export default function AdminNotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-20">
      <h2 className="text-4xl font-bold tracking-tight text-zinc-200">404</h2>
      <p className="mt-3 text-lg font-medium">Not found</p>
      <p className="mt-1 text-sm text-muted-foreground">
        This page doesn&apos;t exist.
      </p>
      <Link
        href="/admin/overview"
        className="mt-6 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
      >
        Back to overview
      </Link>
    </div>
  );
}
