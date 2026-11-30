"use client";

// The Messages tab: your chats on the left, the open chat on the right (one at
// a time on a phone). Unlocks your messages key first.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, LockKeyhole, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Messenger, type ChatSummary, type KeyState } from "@/lib/e2ee/messenger";
import type { ChatProject, Contact, Person } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useActivity } from "@/components/notifications/activity-context";
import { KeyGate } from "@/components/messages/key-gate";
import { ChatList } from "@/components/messages/chat-list";
import { NewChatDialog } from "@/components/messages/new-chat-dialog";
import { Thread } from "@/components/messages/thread";
import { PassphraseDialog } from "@/components/messages/passphrase-dialog";

const LIST_POLL_MS = 4_000;
const SHARE_EVERY_MS = 30_000;
const SHARE_CHATS = 10;

export type MessagesProps = {
  me: { id: string; name: string };
  timezone: string;
  initialChats: ChatSummary[];
  contacts: Contact[];
  people: Person[];
  projects: ChatProject[];
  openChat: string | null;
  openMessage: string | null;
};

function setAddress(chatId: string | null) {
  const url = new URL(window.location.href);
  url.searchParams.delete("message");
  if (chatId) url.searchParams.set("chat", chatId);
  else url.searchParams.delete("chat");
  window.history.replaceState(window.history.state, "", url.pathname + url.search);
}

export function MessagesApp({ me, timezone, initialChats, contacts, people, projects, openChat, openMessage }: MessagesProps) {
  const supabase = useMemo(() => createClient(), []);
  const messenger = useMemo(() => new Messenger(supabase, me.id), [supabase, me.id]);
  const { counts } = useActivity();
  const [keyState, setKeyState] = useState<KeyState | "checking" | "unsupported">("checking");
  const [chats, setChats] = useState(initialChats);
  const [selected, setSelected] = useState<string | null>(openChat && initialChats.some((c) => c.id === openChat) ? openChat : null);
  const [focusMessage, setFocusMessage] = useState<string | null>(openMessage);
  const [newOpen, setNewOpen] = useState(false);
  const [passOpen, setPassOpen] = useState(false);

  const nameOf = useCallback((id: string | null) => people.find((p) => p.id === id)?.name ?? "Someone", [people]);

  // Is this browser ready (key unlocked here)?
  useEffect(() => {
    let alive = true;
    if (typeof crypto === "undefined" || !crypto.subtle) {
      queueMicrotask(() => alive && setKeyState("unsupported"));
      return;
    }
    messenger.status().then(
      (s) => alive && setKeyState(s),
      () => alive && setKeyState("unsupported"),
    );
    return () => {
      alive = false;
    };
  }, [messenger]);

  const reloadChats = useCallback(async () => {
    const { data } = await supabase.rpc("chat_list");
    if (data) setChats(data);
  }, [supabase]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) void reloadChats();
    }, LIST_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reloadChats]);
  // In the background, share your newest chat keys with anyone in your recent
  // chats who has just set up Messages, so they can read straight away (not
  // only once someone opens that chat).
  const latestChats = useRef(chats);
  useEffect(() => {
    latestChats.current = chats;
  }, [chats]);
  useEffect(() => {
    if (keyState !== "ready") return;
    let alive = true;
    const share = async () => {
      const recent = latestChats.current.filter((c) => c.last_message_at).slice(0, SHARE_CHATS);
      for (const c of recent) {
        if (!alive || document.hidden) return;
        try {
          await messenger.shareWithNewcomers(await messenger.info(c.id));
        } catch {
          // Try again next round.
        }
      }
    };
    const first = window.setTimeout(() => void share(), 2000);
    const timer = window.setInterval(() => void share(), SHARE_EVERY_MS);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [keyState, messenger]);

  // The sidebar's count changed: something arrived in one of your chats.
  useEffect(() => {
    const t = window.setTimeout(() => void reloadChats(), 0);
    return () => window.clearTimeout(t);
  }, [counts.messages, reloadChats]);

  // A link to a chat you aren't in (yet) or that's new since the page loaded.
  useEffect(() => {
    if (openChat && !initialChats.some((c) => c.id === openChat)) {
      toast.info("That chat isn't available. You may have left it or been taken off it.");
      setAddress(null);
    }
  }, [openChat, initialChats]);

  function select(id: string | null, messageId: string | null = null) {
    setSelected(id);
    setFocusMessage(messageId);
    setAddress(id);
  }

  async function started(chatId: string) {
    setNewOpen(false);
    await reloadChats();
    select(chatId);
  }

  const chat = chats.find((c) => c.id === selected) ?? null;

  if (keyState === "checking") {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground" role="status">
        <Loader2 className="mr-2 size-4 animate-spin" /> Opening your messages…
      </div>
    );
  }
  if (keyState === "unsupported") {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="text-xl font-semibold">Messages can&apos;t open here</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Secure messages need an up-to-date browser on the https site, with site storage allowed. Private windows in some browsers block it.
        </p>
      </div>
    );
  }
  if (keyState !== "ready") {
    return <KeyGate messenger={messenger} state={keyState} onReady={() => setKeyState("ready")} />;
  }

  return (
    <div className="flex h-full min-h-0">
      <aside
        aria-label="Chats"
        className={cn("flex w-full min-w-0 flex-col border-r border-border md:w-80 md:shrink-0", chat && "max-md:hidden")}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
          <h1 className="text-lg font-semibold tracking-tight">Messages</h1>
          <span title="End-to-end encrypted" className="text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="size-4" aria-label="End-to-end encrypted" />
          </span>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Messages security" title="Passphrase and lock" onClick={() => setPassOpen(true)}>
              <LockKeyhole className="size-4" />
            </Button>
            <Button size="sm" onClick={() => setNewOpen(true)}>
              <MessageSquarePlus className="size-4" /> New
            </Button>
          </div>
        </div>
        <ChatList chats={chats} selected={selected} onSelect={(id) => select(id)} projects={projects} timezone={timezone} onNew={() => setNewOpen(true)} />
      </aside>

      <section aria-label={chat ? `Chat: ${chat.title ?? "chat"}` : "No chat open"} className={cn("min-w-0 flex-1", !chat && "max-md:hidden")}>
        {chat ? (
          <Thread
            key={chat.id}
            messenger={messenger}
            chat={chat}
            me={me}
            people={people}
            contacts={contacts}
            projects={projects}
            timezone={timezone}
            nameOf={nameOf}
            focusMessage={focusMessage}
            onBack={() => select(null)}
            onListChanged={() => void reloadChats()}
            onLeft={() => {
              select(null);
              void reloadChats();
            }}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-10 text-center">
            <ShieldCheck className="size-10 text-emerald-600 dark:text-emerald-400" />
            <p className="mt-3 font-medium">Pick a chat, or start a new one</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Everything here is end-to-end encrypted. Only the people in a chat can read its messages and files.
            </p>
            <Button className="mt-4" onClick={() => setNewOpen(true)}>
              <MessageSquarePlus className="size-4" /> New chat
            </Button>
          </div>
        )}
      </section>

      <NewChatDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        contacts={contacts}
        projects={projects}
        chats={chats}
        onStarted={(id) => void started(id)}
      />
      <PassphraseDialog
        open={passOpen}
        onOpenChange={setPassOpen}
        messenger={messenger}
        onLocked={() => {
          setPassOpen(false);
          select(null);
          setKeyState("locked");
        }}
      />
    </div>
  );
}
