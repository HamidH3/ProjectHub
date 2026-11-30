"use client";

// Your chats, most recent first, with unread counts and a search box.
import { useState } from "react";
import { BellOff, Hash, Search, Users } from "lucide-react";
import type { ChatSummary } from "@/lib/e2ee/messenger";
import type { ChatProject } from "@/lib/messages";
import { initials } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { ProjectDot } from "@/components/projects/project-dot";

export function chatName(chat: Pick<ChatSummary, "title" | "kind">): string {
  return chat.title || (chat.kind === "direct" ? "Former teammate" : "Chat");
}

export function ChatAvatar({ chat, projects, className }: { chat: ChatSummary; projects: ChatProject[]; className?: string }) {
  const base = cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold", className);
  if (chat.kind === "project") {
    const p = projects.find((x) => x.id === chat.project_id);
    return (
      <span aria-hidden className={cn(base, "rounded-lg bg-muted")}>
        {p ? <ProjectDot color={p.color} className="size-3.5" /> : <Hash className="size-4" />}
      </span>
    );
  }
  if (chat.kind === "group") {
    return (
      <span aria-hidden className={cn(base, "bg-violet-500/15 text-violet-600 dark:text-violet-300")}>
        <Users className="size-4" />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(base, "bg-primary/15 text-primary")}>
      {initials(chatName(chat))}
    </span>
  );
}

function when(iso: string | null, timezone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: timezone, dateStyle: "short" }).format(x);
  if (day(d) === day(now)) return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(d);
  if (now.getTime() - d.getTime() < 6 * 86_400_000) return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "short" }).format(d);
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "numeric", month: "short" }).format(d);
}

// Someone added you, and nothing has been said since: say so in the list.
function addedNow(c: ChatSummary): boolean {
  return c.kind !== "direct" && !!c.added_by && c.unread === 0 && (!c.last_message_at || Date.parse(c.joined_at) >= Date.parse(c.last_message_at));
}

const KIND_LABEL: Record<string, string> = { direct: "", group: "Group", project: "Project chat" };

export function ChatList({
  chats,
  selected,
  onSelect,
  projects,
  timezone,
  onNew,
  nameOf,
}: {
  nameOf: (id: string | null) => string;
  chats: ChatSummary[];
  selected: string | null;
  onSelect: (id: string) => void;
  projects: ChatProject[];
  timezone: string;
  onNew: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? chats.filter((c) => chatName(c).toLowerCase().includes(q)) : chats;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="p-3">
        <label className="relative block">
          <span className="sr-only">Find a chat</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a chat"
            className="h-9 w-full rounded-md border border-border bg-background pr-2 pl-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </label>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Your chats">
        {shown.map((c) => {
          const active = c.id === selected;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
                  active && "bg-accent",
                )}
              >
                <ChatAvatar chat={c} projects={projects} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={cn("truncate text-sm", c.unread > 0 ? "font-semibold" : "font-medium")}>{chatName(c)}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground" suppressHydrationWarning>
                      {when(c.last_message_at, timezone)}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className={cn("truncate", addedNow(c) && "font-medium text-primary")}>
                      {addedNow(c)
                        ? `${nameOf(c.added_by)} added you`
                        : KIND_LABEL[c.kind]
                          ? `${KIND_LABEL[c.kind]} · ${c.members} people`
                          : c.last_message_at
                            ? "Encrypted chat"
                            : "No messages yet"}
                    </span>
                    {c.muted && <BellOff aria-label="Muted" className="size-3 shrink-0" />}
                    {c.unread > 0 && (
                      <span
                        aria-label={`${c.unread} unread`}
                        className={cn(
                          "ml-auto inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                          c.muted ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
                        )}
                      >
                        {c.unread > 99 ? "99+" : c.unread}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {chats.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-muted-foreground">
            No chats yet.{" "}
            <button type="button" onClick={onNew} className="text-primary underline-offset-4 hover:underline">
              Start one
            </button>
          </li>
        )}
        {chats.length > 0 && shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No chats match.</li>}
      </ul>
    </div>
  );
}
