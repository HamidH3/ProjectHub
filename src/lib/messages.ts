// What the Messages page needs from the server: your chats, the people you
// can message, everyone's names, and your projects (for project chats).
// Messages themselves are loaded and decrypted in the browser.
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { personName } from "@/lib/schedule";
import { getSidebarProjects } from "@/lib/projects";
import type { ChatSummary } from "@/lib/e2ee/messenger";

export type Contact = { id: string; name: string; hasKey: boolean };
export type Person = { id: string; name: string };
export type ChatProject = { id: string; name: string; color: string };

export async function getMessagesData(): Promise<{
  chats: ChatSummary[];
  contacts: Contact[];
  people: Person[];
  projects: ChatProject[];
}> {
  const supabase = await createClient();
  const [chats, contacts, people, projects] = await Promise.all([
    supabase.rpc("chat_list"),
    supabase.rpc("message_contacts"),
    supabase.from("profiles").select("id, full_name, username"),
    getSidebarProjects(),
  ]);
  if (chats.error || contacts.error || people.error) throw new Error("Couldn't load your messages.");
  return {
    chats: chats.data,
    contacts: contacts.data.map((c) => ({ id: c.id, name: personName(c), hasKey: c.has_key })),
    people: people.data.map((p) => ({ id: p.id, name: personName(p) })),
    projects: projects.filter((p) => !p.archived_at).map((p) => ({ id: p.id, name: p.name, color: p.color })),
  };
}
