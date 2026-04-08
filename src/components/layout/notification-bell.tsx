"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { useRealtime } from "@/lib/use-realtime";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  read: boolean;
}

export function NotificationBell({ role }: { role: "student" | "professor" }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const router = useRouter();
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    fetch(`/api/${role}/notifications`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => { if (active) setNotifications(data.notifications); })
      .catch(() => {});
    return () => { active = false; };
  }, [role, reloadKey]);

  useRealtime((data) => {
    if (data.type === "notification") {
      reload();
    }
  });

  const unread = notifications.filter((n) => !n.read).length;

  function handleClick(notification: Notification) {
    setOpen(false);
    fetch(`/api/${role}/notifications`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [notification.id] }),
    }).then(() => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n))
      );
    });
    router.push(notification.href);
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        className="relative inline-flex items-center justify-center h-9 w-9 rounded-md hover:bg-accent transition-colors"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {notifications.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            No notifications
          </div>
        ) : (
          notifications.slice(0, 8).map((n) => (
            <DropdownMenuItem
              key={n.id}
              onClick={() => handleClick(n)}
              className={cn("flex flex-col items-start gap-1 py-3", !n.read && "bg-accent/30")}
            >
              <p className={cn("text-sm", !n.read && "font-medium")}>{n.title}</p>
              <p className="text-xs text-muted-foreground line-clamp-1">{n.body}</p>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
