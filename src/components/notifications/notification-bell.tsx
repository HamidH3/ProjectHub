"use client";

// The bell in the phone top bar (the sidebar has its own link): shows how many
// notifications are new and opens the Notifications page.
import Link from "next/link";
import { Bell } from "lucide-react";
import { useActivity } from "@/components/notifications/activity-context";

export function NotificationBell() {
  const { counts } = useActivity();
  const n = counts.notifications;
  return (
    <Link
      href="/notifications"
      aria-label={n ? `Notifications (${n} new)` : "Notifications"}
      className="relative inline-flex size-9 items-center justify-center rounded-md hover:bg-accent"
    >
      <Bell className="size-5" />
      {n > 0 && (
        <span aria-hidden className="absolute -top-0.5 -right-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </Link>
  );
}
