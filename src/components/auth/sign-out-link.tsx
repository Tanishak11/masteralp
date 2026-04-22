"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

/**
 * Small muted "sign out" link for the /billing footer. Gives unpaid users
 * an escape hatch — without this they're trapped between /billing and
 * the requirePaid() redirect loop.
 */
export function SignOutLink({ label = "Sign out" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      <LogOut className="h-3 w-3" />
      {label}
    </button>
  );
}
