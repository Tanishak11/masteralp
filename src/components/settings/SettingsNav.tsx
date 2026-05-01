"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  User,
  Lock,
  Bell,
  Mic,
  Database,
  Palette,
  Keyboard,
  Accessibility,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface SettingsNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * UX Wave 6 — Settings left-rail navigation.
 *
 * Eight sections: Account / Privacy / Notifications / Voice + Camera /
 * Data / Theme / Keyboard / Accessibility. Same component used for
 * student + professor (the professor mirror omits Voice + Camera).
 */
export function SettingsNav({
  basePath,
  hideVoiceCamera = false,
  extraItems = [],
}: {
  basePath: string;
  hideVoiceCamera?: boolean;
  /** Additional nav items (e.g. professor's AI configuration). */
  extraItems?: SettingsNavItem[];
}) {
  const pathname = usePathname();
  const items: SettingsNavItem[] = [
    { href: `${basePath}/account`, label: "Account", icon: User },
    { href: `${basePath}/privacy`, label: "Privacy", icon: Lock },
    { href: `${basePath}/notifications`, label: "Notifications", icon: Bell },
    ...(hideVoiceCamera
      ? []
      : [{ href: `${basePath}/voice-camera`, label: "Voice + Camera", icon: Mic }]),
    { href: `${basePath}/data`, label: "Data", icon: Database },
    { href: `${basePath}/theme`, label: "Theme", icon: Palette },
    { href: `${basePath}/keyboard`, label: "Keyboard", icon: Keyboard },
    { href: `${basePath}/accessibility`, label: "Accessibility", icon: Accessibility },
    ...extraItems,
  ];

  return (
    <nav aria-label="Settings sections" className="space-y-1">
      {items.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(item.href + "/");
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-tile px-3 py-2 text-sm transition-colors",
              active
                ? "bg-progress-soft text-progress-deep font-semibold"
                : "text-ink-muted hover:bg-surface-canvas hover:text-ink",
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
