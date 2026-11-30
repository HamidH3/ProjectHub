"use client";

// One open chat. Loads the newest messages (or the ones around a linked
// message), checks for new / edited / deleted messages, reactions and read
// receipts every few seconds while you're looking, and sends through an
// "outbox" so a message that fails to send can be retried without retyping.
import { Fragment, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ChevronDown, ChevronUp, Info, Loader2, Search, ShieldCheck, TriangleAlert, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { newId, type Attachment, type MessageBody, type TaskCard } from "@/lib/e2ee/crypto";
import type { ChatMember, ChatSummary, Message, Messenger, Reaction } from "@/lib/e2ee/messenger";
import type { ChatProject, Contact, Person } from "@/lib/messages";
import { latest, matches, mentionedIn, mergeById, preview, sameGroup } from "@/lib/chat-text";
import { Button } from "@/components/ui/button";
import { activityChanged } from "@/components/notifications/activity-context";
import { ChatAvatar, chatName } from "@/components/messages/chat-list";
import { FileOpenerContext, type FileOpener } from "@/components/messages/attachment-view";
import { MessageRow, type ReactionGroup } from "@/components/messages/message-row";
import { Composer, type ComposerHandle } from "@/components/messages/composer";
import { ChatDetailsDialog, DeleteMessageDialog, KeyChangedBanner, MakeTodoDialog, SecurityCodeDialog } from "@/components/messages/thread-dialogs";

const POLL_MS = 2500;
const EPOCH = "1970-01-01T00:00:00Z";
const back10 = (iso: string) => new Date(Date.parse(iso) - 10_000).toISOString();

type Outgoing = {
  id: string;
  text: string;
  files: File[];
  uploaded: Attachment[];
  task?: TaskCard;
  replyTo: string | null;
  mentions: string[];
  state: "sending" | "failed";
  problem?: string;
};

type Props = {
  messenger: Messenger;
  chat: ChatSummary;
  me: { id: string; name: string };
  people: Person[];
  contacts: Contact[];
  projects: ChatProject[];
  timezone: string;
  nameOf: (id: string | null) => string;
  focusMessage: string | null;
  onBack: () => void;
  onListChanged: () => void;
  onLeft: () => void;
};

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: hidden until the page reloads.
  }
}

type JoinEvent = { at: string; by: string; who: string[] };

// "Sam added you" lines: people added by someone else, grouped when added together.
function joinEvents(members: ChatMember[]): JoinEvent[] {
  const out: JoinEvent[] = [];
  const added = members
    .filter((m) => m.added_by && m.added_by !== m.user_id)
    .sort((a, b) => Date.parse(a.joined_at) - Date.parse(b.joined_at));
  for (const m of added) {
    const last = out[out.length - 1];
    if (last && last.by === m.added_by && Date.parse(m.joined_at) - Date.parse(last.at) < 5000) last.who.push(m.user_id);
    else out.push({ at: m.joined_at, by: m.added_by!, who: [m.user_id] });
  }
  return out;
}

function mergeReactions(list: Reaction[], fresh: Reaction[]): Reaction[] {
  if (!fresh.length) return list;
  const map = new Map(list.map((r) => [`${r.messageId}:${r.userId}`, r]));
  for (const r of fresh) {
    const k = `${r.messageId}:${r.userId}`;
    const old = map.get(k);
    if (!old || Date.parse(old.updatedAt) <= Date.parse(r.updatedAt)) map.set(k, r);
  }
  return Array.from(map.values());
}

export function Thread({ messenger, chat, me, contacts, projects, timezone, nameOf, focusMessage, onBack, onListChanged, onLeft }: Props) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [messages, setMessages] = useState<Message[]>([]);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [hit, setHit] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [keyChanged, setKeyChanged] = useState<string[]>([]);
  const [noKey, setNoKey] = useState<string[]>([]);
  const [details, setDetails] = useState(false);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [todoFrom, setTodoFrom] = useState<Message | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);
  const [muted, setMuted] = useState(chat.muted);
  const [dragging, setDragging] = useState(false);
  const [below, setBelow] = useState(false); // new messages below while scrolled up
  // Notes you closed with ✕ (remembered in this browser).
  const [hideNote, setHideNote] = useState(() => recall("ph:hide-e2ee-note") === "1");
  const [hiddenNoKey, setHiddenNoKey] = useState(() => recall(`ph:hide-nokey:${chat.id}`));

  const listRef = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);
  const atBottom = useRef(true);
  const keepFrom = useRef<number | null>(null); // scroll height before loading earlier messages
  const cursor = useRef(EPOCH);
  const rxCursor = useRef<string | null>(null);
  const memberKey = useRef("");
  const polling = useRef(false);
  const ticks = useRef(0);
  const marked = useRef(EPOCH);
  const alive = useRef(true);
  const fileUrls = useRef(new Map<string, Promise<string>>());

  // The "hasn't opened Messages" note comes back if the list of people changes.
  const noKeyId = [...noKey].sort().join(",");

  const others = useMemo(() => members.filter((m) => m.user_id !== me.id), [members, me.id]);
  const memberOptions = useMemo(() => others.map((m) => ({ id: m.user_id, name: nameOf(m.user_id) })), [others, nameOf]);
  const directOther = chat.kind === "direct" ? (chat.other_user ?? others[0]?.user_id ?? null) : null;

  // ---- decrypted files (temporary links, removed when you leave the chat) ----
  const openFile = useCallback<FileOpener>(
    (messageId, file) => {
      let p = fileUrls.current.get(file.id);
      if (!p) {
        p = messenger.download(chat.id, messageId, file).then((blob) => URL.createObjectURL(blob));
        p.catch(() => fileUrls.current.delete(file.id));
        fileUrls.current.set(file.id, p);
      }
      return p;
    },
    [messenger, chat.id],
  );
  useEffect(() => {
    const urls = fileUrls.current;
    alive.current = true;
    return () => {
      alive.current = false;
      for (const p of urls.values()) p.then((u) => URL.revokeObjectURL(u), () => undefined);
    };
  }, []);

  const checkKeys = useEffectEvent(async (list: ChatMember[]) => {
    const ids = list.map((m) => m.user_id);
    void messenger.shareMissing().catch(() => 0);
    const [changed, keys] = await Promise.all([messenger.keyChanges(ids), messenger.latestKeys(ids.filter((u) => u !== me.id))]);
    if (!alive.current) return;
    setKeyChanged(changed);
    setNoKey(ids.filter((u) => u !== me.id && !keys.has(u)));
  });

  // ---- first load ----
  const load = useEffectEvent(async () => {
    try {
      const mem = await messenger.members(chat.id);
      const first = (focusMessage ? await messenger.around(chat.id, focusMessage) : null) ?? (await messenger.page(chat.id));
      const rx = await messenger.reactions(chat.id);
      if (!alive.current) return;
      memberKey.current = JSON.stringify(mem);
      setMembers(mem);
      setMessages(first.messages);
      setMore(first.more);
      setReactions(rx);
      cursor.current = latest(first.messages.map((m) => m.updatedAt), EPOCH);
      rxCursor.current = rx.length ? latest(rx.map((r) => r.updatedAt), EPOCH) : null;
      setStatus("ready");
      if (focusMessage && first.messages.some((m) => m.id === focusMessage)) {
        atBottom.current = false;
        setHighlight(focusMessage);
      } else if (focusMessage) {
        toast.info("That message has been deleted, or is no longer in this chat.");
      }
      void checkKeys(mem).catch(() => undefined);
    } catch {
      if (alive.current) setStatus("failed");
    }
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [attempt]);

  // ---- checking for changes ----
  const poll = useEffectEvent(async () => {
    if (status !== "ready" || polling.current) return;
    polling.current = true;
    try {
      const [fresh, rx, mem] = await Promise.all([
        messenger.changes(chat.id, back10(cursor.current)),
        messenger.reactions(chat.id, rxCursor.current ? back10(rxCursor.current) : undefined),
        messenger.members(chat.id),
      ]);
      if (!alive.current) return;
      if (!mem.some((m) => m.user_id === me.id)) {
        toast.info("You're no longer in this chat.");
        onLeft();
        return;
      }
      if (fresh.length) {
        cursor.current = latest(fresh.map((m) => m.updatedAt), cursor.current);
        const newFromOthers = fresh.some((f) => f.senderId !== me.id && !messages.some((m) => m.id === f.id));
        if (newFromOthers && !atBottom.current) setBelow(true);
        setMessages((list) => {
          const oldest = list[0]?.createdAt;
          const keep = fresh.filter((f) => !oldest || Date.parse(f.createdAt) >= Date.parse(oldest) || list.some((m) => m.id === f.id));
          return mergeById(list, keep);
        });
        setOutbox((o) => (o.some((x) => fresh.some((f) => f.id === x.id)) ? o.filter((x) => !fresh.some((f) => f.id === x.id)) : o));
      }
      if (rx.length) {
        rxCursor.current = latest(rx.map((r) => r.updatedAt), rxCursor.current ?? EPOCH);
        setReactions((list) => mergeReactions(list, rx));
      }
      const k = JSON.stringify(mem);
      let joinedNow = false;
      if (k !== memberKey.current) {
        const before = new Set(JSON.parse(memberKey.current || "[]").map((m: ChatMember) => m.user_id));
        const joined = mem.some((m) => !before.has(m.user_id)) || mem.length !== before.size;
        memberKey.current = k;
        setMembers(mem);
        if (joined) {
          joinedNow = true;
          void checkKeys(mem).catch(() => undefined);
        }
      }
      ticks.current += 1;
      // Every 20 seconds, share the chat key with anyone who has just set up
      // Messages (and notice changed security codes).
      if (ticks.current % 8 === 0 && !joinedNow) void checkKeys(mem).catch(() => undefined);
      // Every 10 seconds, try again to open messages waiting for their key.
      if (ticks.current % 4 === 0) {
        const waiting = messages.filter((m) => m.problem === "waiting-for-key").map((m) => m.id);
        if (waiting.length) {
          const reopened = (await messenger.byIds(waiting)).filter((m) => m.body);
          if (reopened.length && alive.current) setMessages((list) => mergeById(list, reopened));
        }
      }
    } catch {
      // Offline for a moment: try again next time.
    } finally {
      polling.current = false;
    }
  });
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void poll();
    }, POLL_MS);
    const visible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  // ---- marking read ----
  const markRead = useEffectEvent(() => {
    const last = messages[messages.length - 1];
    const mine = members.find((m) => m.user_id === me.id);
    if (!last || !mine || document.hidden) return;
    if (Date.parse(last.createdAt) <= Math.max(Date.parse(mine.last_read_at), Date.parse(marked.current))) return;
    marked.current = last.createdAt;
    void messenger.markRead(chat.id, last.createdAt).then(() => {
      activityChanged();
      onListChanged();
    });
  });
  useEffect(() => {
    if (status === "ready") markRead();
  }, [status, messages, members]);

  // ---- scrolling ----
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepFrom.current !== null) {
      el.scrollTop += el.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    } else if (atBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, outbox, status]);

  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`message-${highlight}`)?.scrollIntoView({ block: "center" });
    const t = window.setTimeout(() => setHighlight(null), 3000);
    return () => window.clearTimeout(t);
  }, [highlight]);

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current && below) setBelow(false);
  }

  function toBottom() {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    atBottom.current = true;
    setBelow(false);
  }

  async function loadEarlier() {
    if (!messages.length || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await messenger.page(chat.id, messages[0].createdAt);
      keepFrom.current = listRef.current?.scrollHeight ?? null;
      setMessages((list) => mergeById(list, page.messages));
      setMore(page.more);
    } catch {
      toast.error("Couldn't load earlier messages. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  function jumpTo(id: string) {
    if (document.getElementById(`message-${id}`)) setHighlight(id);
    else toast.info(more ? "That message is further back. Load earlier messages to see it." : "That message has been deleted.");
  }

  // ---- sending ----
  async function deliver(entry: Outgoing, retry: boolean) {
    setOutbox((o) => o.map((x) => (x.id === entry.id ? { ...x, state: "sending", problem: undefined } : x)));
    try {
      if (retry) {
        const already = await messenger.byIds([entry.id]);
        if (already.length) {
          setMessages((list) => mergeById(list, already));
          setOutbox((o) => o.filter((x) => x.id !== entry.id));
          return;
        }
      }
      const current = await messenger.info(chat.id);
      for (const f of entry.files.slice(entry.uploaded.length)) entry.uploaded.push(await messenger.upload(chat.id, entry.id, f));
      const body: MessageBody = {
        text: entry.text,
        ...(entry.uploaded.length ? { attachments: entry.uploaded } : {}),
        ...(entry.task ? { task: entry.task } : {}),
      };
      const sent = await messenger.send(current, body, { id: entry.id, replyTo: entry.replyTo, mentions: entry.mentions });
      if (!alive.current) return;
      setMessages((list) => mergeById(list, [sent]));
      setOutbox((o) => o.filter((x) => x.id !== entry.id));
      onListChanged();
    } catch (e) {
      if (!alive.current) return;
      const problem = e instanceof Error && !e.message.startsWith("offline") ? e.message : "Couldn't send.";
      setOutbox((o) => o.map((x) => (x.id === entry.id ? { ...x, state: "failed", problem } : x)));
    }
  }

  function queue(entry: Omit<Outgoing, "id" | "state" | "uploaded">) {
    const full: Outgoing = { ...entry, id: newId(), uploaded: [], state: "sending" };
    atBottom.current = true;
    setOutbox((o) => [...o, full]);
    void deliver(full, false);
  }

  async function onSend(text: string, files: File[]) {
    if (editing) {
      const target = editing;
      const body: MessageBody = { ...(target.body ?? { text: "" }), text };
      if (!text && !body.attachments?.length) {
        toast.error("A message needs some text. To remove it, use Delete.");
        return;
      }
      setEditing(null);
      setMessages((list) => list.map((m) => (m.id === target.id ? { ...m, body, editedAt: new Date().toISOString() } : m)));
      try {
        await messenger.edit(await messenger.info(chat.id), target, body);
      } catch (e) {
        setMessages((list) => list.map((m) => (m.id === target.id ? target : m)));
        toast.error(e instanceof Error ? e.message : "Couldn't save the change.");
      }
      return;
    }
    queue({ text, files, replyTo: replyTo?.id ?? null, mentions: mentionedIn(text, memberOptions) });
    setReplyTo(null);
  }

  async function react(m: Message, emoji: string) {
    const mineNow = reactions.find((r) => r.messageId === m.id && r.userId === me.id)?.emoji ?? "";
    const next = mineNow === emoji ? "" : emoji;
    const before = reactions;
    setReactions((list) => mergeReactions(list, [{ messageId: m.id, userId: me.id, emoji: next, updatedAt: new Date().toISOString() }]));
    try {
      await messenger.react(await messenger.info(chat.id), m.id, next);
    } catch {
      setReactions(before);
      toast.error("Couldn't add that reaction. Try again.");
    }
  }

  async function remove(m: Message) {
    const before = m;
    setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, deletedAt: new Date().toISOString(), body: null } : x)));
    try {
      await messenger.remove(m);
    } catch (e) {
      setMessages((list) => list.map((x) => (x.id === m.id ? before : x)));
      toast.error(e instanceof Error ? e.message : "Couldn't delete that message.");
    }
  }

  async function toggleMute(next: boolean) {
    setMuted(next);
    try {
      await messenger.setMuted(chat.id, next);
      activityChanged();
      onListChanged();
    } catch {
      setMuted(!next);
      toast.error("Couldn't change that. Try again.");
    }
  }

  // ---- what to show ----
  const events = useMemo(() => (chat.kind === "direct" ? [] : joinEvents(members)), [chat.kind, members]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const reactionGroups = useMemo(() => {
    const out = new Map<string, ReactionGroup[]>();
    for (const r of reactions) {
      if (!r.emoji) continue;
      const groups = out.get(r.messageId) ?? [];
      let g = groups.find((x) => x.emoji === r.emoji);
      if (!g) {
        g = { emoji: r.emoji, users: [], mine: false };
        groups.push(g);
      }
      g.users.push(r.userId);
      if (r.userId === me.id) g.mine = true;
      out.set(r.messageId, groups);
    }
    return out;
  }, [reactions, me.id]);

  const hits = useMemo(
    () => (search && search.trim() ? messages.filter((m) => m.body && matches(m.body.text, search)).map((m) => m.id) : []),
    [messages, search],
  );
  const hitId = hits.length ? hits[Math.min(hit, hits.length - 1)] : null;
  useEffect(() => {
    if (hitId) document.getElementById(`message-${hitId}`)?.scrollIntoView({ block: "center" });
  }, [hitId]);

  const lastMine = [...messages].reverse().find((m) => m.senderId === me.id && !m.deletedAt);
  let seen: string | null = null;
  if (lastMine) {
    const readers = others.filter((m) => Date.parse(m.last_read_at) >= Date.parse(lastMine.createdAt)).map((m) => m.user_id);
    if (readers.length) {
      seen = chat.kind === "direct" ? "Seen" : readers.length === others.length ? "Seen by everyone" : `Seen by ${readers.map((u) => nameOf(u)).join(", ")}`;
    }
  }

  const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  const subtitle =
    chat.kind === "direct" ? "End-to-end encrypted" : `${members.length || chat.members} people · end-to-end encrypted`;

  return (
    <FileOpenerContext value={openFile}>
      <div
        className="relative flex h-full min-h-0 flex-col"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          composer.current?.addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Back to chats" onClick={onBack}>
            <ArrowLeft className="size-4" />
          </Button>
          <ChatAvatar chat={chat} projects={projects} className="size-8" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{chatName(chat)}</h2>
            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
              <ShieldCheck className="size-3 text-emerald-600 dark:text-emerald-400" /> {subtitle}
              {muted && " · muted"}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Search this chat"
              aria-pressed={search !== null}
              onClick={() => {
                setSearch((s) => (s === null ? "" : null));
                setHit(0);
              }}
            >
              <Search className="size-4" />
            </Button>
            {directOther && (
              <Button variant="ghost" size="icon" aria-label="Security code" title="Security code" onClick={() => setCodeFor(directOther)}>
                <ShieldCheck className="size-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label="Chat details" title="Chat details" onClick={() => setDetails(true)}>
              <Info className="size-4" />
            </Button>
          </div>
        </header>

        {search !== null && (
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
            <label className="sr-only" htmlFor="chat-search">
              Search this chat
            </label>
            <input
              id="chat-search"
              autoFocus
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setHit(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && hits.length) setHit((h) => (h + 1) % hits.length);
                if (e.key === "Escape") setSearch(null);
              }}
              placeholder="Search messages (searched on this device, they stay encrypted)"
              className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
            <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
              {search.trim() ? (hits.length ? `${Math.min(hit, hits.length - 1) + 1} of ${hits.length}` : "No matches") : ""}
            </span>
            <Button variant="ghost" size="icon" aria-label="Previous match" disabled={!hits.length} onClick={() => setHit((h) => (h - 1 + hits.length) % hits.length)}>
              <ChevronUp className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Next match" disabled={!hits.length} onClick={() => setHit((h) => (h + 1) % hits.length)}>
              <ChevronDown className="size-4" />
            </Button>
            {more && (
              <Button variant="outline" size="sm" disabled={loadingMore} onClick={() => void loadEarlier()}>
                Search further back
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label="Close search" onClick={() => setSearch(null)}>
              <X className="size-4" />
            </Button>
          </div>
        )}

        {keyChanged.length > 0 && (
          <KeyChangedBanner
            names={keyChanged.map((u) => nameOf(u))}
            onCheck={() => setCodeFor(keyChanged[0])}
            onOk={async () => {
              await Promise.all(keyChanged.map((u) => messenger.acceptKeyChange(u)));
              setKeyChanged([]);
            }}
          />
        )}
        {noKey.length > 0 && hiddenNoKey !== noKeyId && (
          <div className="flex shrink-0 items-start gap-2 border-b border-border bg-muted/50 px-4 py-1.5 text-xs text-muted-foreground">
            <p className="min-w-0 flex-1">
              {noKey.map((u) => nameOf(u)).join(", ")} {noKey.length === 1 ? "hasn't" : "haven't"} opened Messages yet. They&apos;ll be able to read the whole chat once they do.
            </p>
            <button
              type="button"
              aria-label="Hide this message"
              title="Hide"
              onClick={() => {
                setHiddenNoKey(noKeyId);
                remember(`ph:hide-nokey:${chat.id}`, noKeyId);
              }}
              className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-background hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto py-3" role="log" aria-label="Messages" aria-live="polite">
          {status === "loading" && (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Decrypting messages…
            </p>
          )}
          {status === "failed" && (
            <div className="py-10 text-center text-sm">
              <p>Couldn&apos;t load this chat.</p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setStatus("loading");
                  setAttempt((a) => a + 1);
                }}
              >
                Try again
              </Button>
            </div>
          )}
          {status === "ready" && (
            <>
              {more ? (
                <div className="flex justify-center pb-2">
                  <Button variant="outline" size="sm" disabled={loadingMore} onClick={() => void loadEarlier()}>
                    {loadingMore && <Loader2 className="size-4 animate-spin" />} Load earlier messages
                  </Button>
                </div>
              ) : (
                !hideNote && (
                  <div className="mx-auto mb-3 flex max-w-md items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <p className="min-w-0 flex-1">Messages and files in this chat are end-to-end encrypted. Only the people in it can read them.</p>
                    <button
                      type="button"
                      aria-label="Hide this note"
                      title="Hide (for all chats)"
                      onClick={() => {
                        setHideNote(true);
                        remember("ph:hide-e2ee-note", "1");
                      }}
                      className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-background hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )
              )}
              {messages.length === 0 && outbox.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages yet. Say hello.</p>}
              {messages.map((m, i) => {
                const prev = messages[i - 1];
                const joins = events.filter(
                  (e) => Date.parse(e.at) <= Date.parse(m.createdAt) && (!prev || Date.parse(e.at) > Date.parse(prev.createdAt)) && (i > 0 || !more),
                );
                const day = dayFmt.format(new Date(m.createdAt));
                const newDay = !prev || dayFmt.format(new Date(prev.createdAt)) !== day;
                const first = newDay || !prev || !sameGroup(prev, m) || !!m.replyTo;
                const replied = m.replyTo ? byId.get(m.replyTo) : null;
                return (
                  <Fragment key={m.id}>
                    {newDay && (
                      <div className="my-3 flex items-center gap-3 px-4 text-xs text-muted-foreground" role="separator" aria-label={day}>
                        <span className="h-px flex-1 bg-border" />
                        <span suppressHydrationWarning>{day}</span>
                        <span className="h-px flex-1 bg-border" />
                      </div>
                    )}
                    {joins.map((e) => (
                      <JoinLine key={`${e.at}-${e.by}`} event={e} meId={me.id} nameOf={nameOf} />
                    ))}
                    <MessageRow
                      message={m}
                      mine={m.senderId === me.id}
                      first={first}
                      senderName={m.senderId === me.id ? me.name : nameOf(m.senderId)}
                      replied={m.replyTo ? (replied ?? undefined) : null}
                      repliedName={replied ? (replied.senderId === me.id ? "You" : nameOf(replied.senderId)) : ""}
                      nameOf={(id) => (id === me.id ? "You" : nameOf(id))}
                      mentionName={(id) => (id === me.id ? me.name : nameOf(id))}
                      reactions={reactionGroups.get(m.id) ?? []}
                      time={timeFmt.format(new Date(m.createdAt))}
                      seen={m.id === lastMine?.id ? seen : null}
                      highlight={highlight === m.id}
                      searchHit={hitId === m.id}
                      onReply={() => {
                        setEditing(null);
                        setReplyTo(m);
                        composer.current?.focus();
                      }}
                      onReact={(e) => void react(m, e)}
                      onEdit={() => {
                        setReplyTo(null);
                        setEditing(m);
                        composer.current?.focus();
                      }}
                      onDelete={() => setDeleting(m)}
                      onMakeTodo={() => setTodoFrom(m)}
                      onJump={jumpTo}
                      onCopy={() => {
                        void navigator.clipboard?.writeText(m.body?.text ?? "").then(
                          () => toast.success("Copied."),
                          () => toast.error("Couldn't copy."),
                        );
                      }}
                    />
                  </Fragment>
                );
              })}
              {events
                .filter((e) => !messages.length || Date.parse(e.at) > Date.parse(messages[messages.length - 1].createdAt))
                .map((e) => (
                  <JoinLine key={`${e.at}-${e.by}`} event={e} meId={me.id} nameOf={nameOf} />
                ))}
              {outbox.map((o) => (
                <div key={o.id} className="flex gap-3 px-3 py-1 opacity-80" data-outgoing>
                  <div className="w-9 shrink-0" />
                  <div className="min-w-0 flex-1">
                    {o.text && <p className="text-sm break-words whitespace-pre-wrap">{o.text}</p>}
                    {o.task && <p className="text-sm">To-do: {o.task.title}</p>}
                    {o.files.length > 0 && <p className="text-xs text-muted-foreground">{o.files.map((f) => f.name).join(", ")}</p>}
                    {o.state === "sending" ? (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Loader2 className="size-3 animate-spin" /> {o.files.length ? "Encrypting and sending…" : "Sending…"}
                      </p>
                    ) : (
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-destructive">
                        <TriangleAlert className="size-3" /> Not sent{o.problem ? `: ${o.problem}` : ""}
                        <button type="button" className="font-medium underline" onClick={() => void deliver(o, true)}>
                          Retry
                        </button>
                        <button type="button" className="text-muted-foreground underline" onClick={() => setOutbox((list) => list.filter((x) => x.id !== o.id))}>
                          Discard
                        </button>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {below && (
          <button
            type="button"
            onClick={toBottom}
            className="absolute bottom-24 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-lg"
          >
            <ArrowDown className="size-3.5" /> New messages
          </button>
        )}
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/10 text-sm font-medium">
            Drop files to attach (encrypted before upload)
          </div>
        )}

        <Composer
          ref={composer}
          draftKey={chat.id}
          members={memberOptions}
          replyTo={replyTo}
          replyName={replyTo ? (replyTo.senderId === me.id ? "yourself" : nameOf(replyTo.senderId)) : ""}
          editing={editing}
          onCancel={() => {
            setReplyTo(null);
            setEditing(null);
          }}
          onSend={(t, f) => void onSend(t, f)}
          disabled={status !== "ready" ? "Loading…" : null}
        />

        <ChatDetailsDialog
          open={details}
          onOpenChange={setDetails}
          chat={chat}
          members={members}
          meId={me.id}
          nameOf={nameOf}
          contacts={contacts}
          muted={muted}
          onMute={(m) => void toggleMute(m)}
          onShowCode={(u) => setCodeFor(u)}
          onChanged={() => {
            onListChanged();
            void messenger.members(chat.id).then((mem) => {
              memberKey.current = JSON.stringify(mem);
              setMembers(mem);
            });
          }}
          onLeft={onLeft}
        />
        <SecurityCodeDialog
          messenger={messenger}
          userId={codeFor}
          name={codeFor ? nameOf(codeFor) : ""}
          onClose={() => setCodeFor(null)}
          onVerified={() => setKeyChanged((k) => k.filter((u) => u !== codeFor))}
        />
        <MakeTodoDialog
          from={todoFrom}
          onClose={() => setTodoFrom(null)}
          chat={chat}
          members={members}
          meId={me.id}
          nameOf={nameOf}
          projects={projects}
          onMade={(task) => {
            toast.success(`To-do made: ${preview(task.title, 40)}`);
            queue({ text: "", files: [], task, replyTo: todoFrom?.id ?? null, mentions: [] });
          }}
        />
        <DeleteMessageDialog message={deleting} onClose={() => setDeleting(null)} onDelete={(m) => void remove(m)} />
      </div>
    </FileOpenerContext>
  );
}

function JoinLine({ event, meId, nameOf }: { event: JoinEvent; meId: string; nameOf: (id: string | null) => string }) {
  const by = event.by === meId ? "You" : nameOf(event.by);
  const names = event.who.map((u) => (u === meId ? "you" : nameOf(u)));
  const shown = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return (
    <p className="my-2 flex items-center justify-center gap-1.5 px-4 text-center text-xs text-muted-foreground" data-join-line>
      <UserPlus className="size-3.5 shrink-0" />
      <span>
        <b className="font-medium text-foreground">{by}</b> added {shown}
      </span>
    </p>
  );
}
