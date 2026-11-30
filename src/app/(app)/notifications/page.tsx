import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications";
import { NotificationsView } from "@/components/notifications/notifications-view";

export const metadata: Metadata = { title: "Notifications" };

// To-dos given to you, to-dos you set that were finished, @mentions and
// group invitations. Clicking one takes you straight to it.
export default async function NotificationsPage() {
  const [user, items] = await Promise.all([getCurrentUser(), getNotifications()]);
  return <NotificationsView initial={items} timezone={user.timezone} />;
}
