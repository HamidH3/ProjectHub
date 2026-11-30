import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { getMessagesData } from "@/lib/messages";
import { MessagesApp } from "@/components/messages/messages-app";

export const metadata: Metadata = { title: "Messages" };

// End-to-end encrypted chats with your teammates: one-to-one, groups, and a
// chat for each project. ?chat= opens a chat; &message= jumps to a message.
export default async function MessagesPage({ searchParams }: PageProps<"/messages">) {
  const [user, data, query] = await Promise.all([getCurrentUser(), getMessagesData(), searchParams]);
  const chat = typeof query.chat === "string" ? query.chat : null;
  const message = typeof query.message === "string" ? query.message : null;
  return (
    <MessagesApp
      key={`${user.id}:${chat ?? ""}:${message ?? ""}`}
      me={{ id: user.id, name: user.fullName || user.username || "You" }}
      timezone={user.timezone}
      initialChats={data.chats}
      contacts={data.contacts}
      people={data.people}
      projects={data.projects}
      openChat={chat}
      openMessage={message}
    />
  );
}
