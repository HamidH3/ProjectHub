// Loading notifications and unread counts, as the logged-in user (the
// database only returns their own).
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { personName } from "@/lib/schedule";
import type { NotificationRow } from "@/lib/notification-links";

export const NOTIFICATIONS_SHOWN = 200;

export async function getUnreadCounts(): Promise<{ messages: number; notifications: number }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("unread_counts");
  return data?.[0] ?? { messages: 0, notifications: 0 };
}

export type NotificationItem = NotificationRow & { actor: string | null; project: { name: string; color: string } | null };

export async function getNotifications(): Promise<NotificationItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, actor_id, project_id, task_id, conversation_id, message_id, crm_type, crm_id, title, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(NOTIFICATIONS_SHOWN);
  if (error) throw new Error("Couldn't load your notifications.");
  const actors = Array.from(new Set(data.map((n) => n.actor_id).filter((a): a is string => !!a)));
  const projects = Array.from(new Set(data.map((n) => n.project_id).filter((p): p is string => !!p)));
  const [people, projectRows] = await Promise.all([
    actors.length ? supabase.from("profiles").select("id, full_name, username").in("id", actors) : Promise.resolve({ data: [] }),
    projects.length ? supabase.from("projects").select("id, name, color").in("id", projects) : Promise.resolve({ data: [] }),
  ]);
  return data.map((n) => {
    const p = people.data?.find((x) => x.id === n.actor_id);
    const project = projectRows.data?.find((x) => x.id === n.project_id);
    return { ...n, actor: p ? personName(p) : null, project: project ? { name: project.name, color: project.color } : null };
  });
}
