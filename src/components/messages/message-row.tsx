"use client";

// One message: who sent it and when, a quote of the message it replies to,
// the text (links and @mentions picked out), attachments, a to-do card,
// reactions, and the actions menu (reply, react, copy, make a to-do, edit,
// delete). Hover (or focus) shows quick reactions.
import { useState } from "react";
import Link from "next/link";
import { Copy, CornerUpLeft, KeyRound, ListTodo, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { Message } from "@/lib/e2ee/messenger";
import { preview, splitText } from "@/lib/chat-text";
import { initials } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { Attachments } from "@/components/messages/attachment-view";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "✅"];

export type ReactionGroup = { emoji: string; users: string[]; mine: boolean };

type Props = {
  message: Message;
  mine: boolean;
  first: boolean; // first of a run from the same person (shows name and avatar)
  senderName: string;
  replied: Message | null | undefined; // undefined: not loaded
  repliedName: string;
  nameOf: (id: string | null) => string;
  /** Real names (not "You"), to find @mentions in the text. */
  mentionName: (id: string) => string;
  reactions: ReactionGroup[];
  time: string;
  seen: string | null;
  highlight: boolean;
  searchHit: boolean;
  onReply: () => void;
  onReact: (emoji: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onMakeTodo: () => void;
  onJump: (id: string) => void;
  onCopy: () => void;
};

export function MessageRow(p: Props) {
  const m = p.message;
  const body = m.body;
  const deleted = !!m.deletedAt;
  const mentioned = m.mentions.map((id) => ({ id, name: p.mentionName(id) }));
  const canAct = !deleted && !!body;
  // The toolbar normally shows only while the pointer is over the message. While its menu is
  // open it must stay put: the menu is placed next to the ⋯ button, and a hidden button has no
  // position, so the menu would jump to the corner of the screen.
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      id={`message-${m.id}`}
      data-message-id={m.id}
      className={cn(
        "group relative flex gap-3 rounded-lg px-3 py-0.5 transition-colors hover:bg-accent/40 focus-within:bg-accent/40",
        p.first && "mt-3",
        p.highlight && "bg-amber-400/15 ring-1 ring-amber-400/50",
        p.searchHit && "bg-primary/10",
      )}
    >
      <div className="w-9 shrink-0">
        {p.first && (
          <span aria-hidden className={cn("mt-1 inline-flex size-9 items-center justify-center rounded-full text-xs font-semibold", p.mine ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-primary/15 text-primary")}>
            {initials(p.senderName)}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 pb-0.5">
        {p.first && (
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold">{p.mine ? "You" : p.senderName}</span>
            <time className="text-[11px] text-muted-foreground" dateTime={m.createdAt} suppressHydrationWarning>
              {p.time}
            </time>
          </div>
        )}

        {m.replyTo && (
          <button
            type="button"
            onClick={() => p.onJump(m.replyTo!)}
            className="mt-0.5 flex max-w-full items-center gap-1.5 rounded border-l-2 border-primary/60 bg-muted/60 px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted"
          >
            <CornerUpLeft className="size-3 shrink-0" />
            <span className="font-medium">{p.repliedName}</span>
            <span className="truncate">
              {p.replied === undefined ? "Earlier message" : p.replied?.deletedAt ? "Deleted message" : p.replied?.body ? preview(p.replied.body.text) || "Attachment" : "Message"}
            </span>
          </button>
        )}

        {deleted ? (
          <p className="text-sm text-muted-foreground italic">This message was deleted.</p>
        ) : !body ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground italic">
            <KeyRound className="size-3.5" />
            {m.problem === "waiting-for-key"
              ? "Waiting for this message's key. It opens when someone in the chat is online."
              : "This message can't be opened on this device (it was sent before your current messages key)."}
          </p>
        ) : (
          <>
            {body.text && (
              <p className="text-sm break-words whitespace-pre-wrap">
                {splitText(body.text, mentioned).map((part, i) =>
                  part.kind === "link" ? (
                    <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">
                      {part.text}
                    </a>
                  ) : part.kind === "mention" ? (
                    <span key={i} className="rounded bg-primary/15 px-0.5 font-medium text-primary">
                      {part.text}
                    </span>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ),
                )}
                {m.editedAt && <span className="ml-1 text-[11px] text-muted-foreground">(edited)</span>}
              </p>
            )}
            {body.task && (
              <div className="mt-1 flex w-72 max-w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <ListTodo className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">To-do</span>
                  <span className="block truncate text-sm font-medium">{body.task.title}</span>
                </span>
                <Link href={`/projects/${body.task.projectId}/tasks?task=${body.task.id}`} className="shrink-0 text-xs font-medium text-primary hover:underline">
                  Open
                </Link>
              </div>
            )}
            {body.attachments && <Attachments messageId={m.id} files={body.attachments} />}
          </>
        )}

        {p.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {p.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => p.onReact(r.emoji)}
                aria-pressed={r.mine}
                title={r.users.map((u) => p.nameOf(u)).join(", ")}
                aria-label={`${r.emoji} ${r.users.length}: ${r.users.map((u) => p.nameOf(u)).join(", ")}`}
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs",
                  r.mine ? "border-primary/60 bg-primary/10" : "border-border bg-background hover:bg-accent",
                )}
              >
                <span>{r.emoji}</span>
                <span className="tabular-nums">{r.users.length}</span>
              </button>
            ))}
          </div>
        )}
        {p.seen && <p className="mt-0.5 text-right text-[11px] text-muted-foreground">{p.seen}</p>}
      </div>

      {canAct && (
        <div
          className={cn(
            "absolute -top-3 right-3 items-center gap-0.5 rounded-lg border border-border bg-popover p-0.5 shadow-sm max-md:flex max-md:static max-md:self-start max-md:border-0 max-md:bg-transparent max-md:shadow-none",
            menuOpen ? "flex" : "hidden group-focus-within:flex group-hover:flex",
          )}
        >
          <span className="flex max-md:hidden">
            {QUICK_REACTIONS.slice(0, 4).map((e) => (
              <button key={e} type="button" onClick={() => p.onReact(e)} aria-label={`React ${e}`} className="inline-flex size-7 items-center justify-center rounded-md text-sm hover:bg-accent">
                {e}
              </button>
            ))}
          </span>
          <button type="button" onClick={p.onReply} aria-label="Reply" title="Reply" className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground max-md:hidden">
            <CornerUpLeft className="size-4" />
          </button>
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger aria-label="Message options" className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <div className="flex gap-0.5 px-1 py-1" role="group" aria-label="React">
                {QUICK_REACTIONS.map((e) => (
                  <DropdownMenuItem key={e} onSelect={() => p.onReact(e)} aria-label={`React ${e}`} className="justify-center px-1.5">
                    {e}
                  </DropdownMenuItem>
                ))}
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={p.onReply}>
                <CornerUpLeft className="size-4" /> Reply
              </DropdownMenuItem>
              {body?.text && (
                <DropdownMenuItem onSelect={p.onCopy}>
                  <Copy className="size-4" /> Copy text
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={p.onMakeTodo}>
                <ListTodo className="size-4" /> Make a to-do
              </DropdownMenuItem>
              {p.mine && !body?.task && (
                <DropdownMenuItem onSelect={p.onEdit}>
                  <Pencil className="size-4" /> Edit
                </DropdownMenuItem>
              )}
              {p.mine && (
                <DropdownMenuItem onSelect={p.onDelete} className="text-destructive">
                  <Trash2 className="size-4" /> Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}
