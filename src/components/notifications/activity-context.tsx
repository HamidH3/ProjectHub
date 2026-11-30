"use client";

// Keeps the sidebar's Messages and Notifications counts up to date (every 15
// seconds, and straight away when you come back to the tab), and pops up a
// notice when something new arrives: a to-do given to you, a mention, a new
// message. If you've switched desktop alerts on, they also appear as system
// notifications while ProjectHub is in the background.
import { createContext, use, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { notificationHref, notificationSentence, type NotificationRow } from "@/lib/notification-links";
import { personName } from "@/lib/schedule";
import { Messenger } from "@/lib/e2ee/messenger";

export type Counts = { messages: number; notifications: number };

type ActivityValue = {
  counts: Counts;
  /** Check again now (e.g. after reading a chat or a notification). */
  refresh: () => void;
};

const ActivityContext = createContext<ActivityValue | null>(null);

export function useActivity(): ActivityValue {
  return use(ActivityContext) ?? { counts: { messages: 0, notifications: 0 }, refresh: () => undefined };
}

const POLL_MS = 15_000;
export const ACTIVITY_EVENT = "projecthub:activity";
export const MESSAGES_LOCKED_EVENT = "projecthub:messages-locked";
const ALERTS_KEY = "projecthub:desktop-alerts";

/** Tell the sidebar something was read (any component can call this). */
export function activityChanged() {
  window.dispatchEvent(new Event(ACTIVITY_EVENT));
}

export function desktopAlertsOn(): boolean {
  try {
    return typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem(ALERTS_KEY) !== "off";
  } catch {
    return false;
  }
}

export function setDesktopAlerts(on: boolean) {
  try {
    localStorage.setItem(ALERTS_KEY, on ? "on" : "off");
  } catch {
    // Private browsing: the setting lasts until the tab closes.
  }
}

function showDesktop(title: string, body: string, href: string, tag: string, go: (href: string) => void) {
  if (!desktopAlertsOn() || !document.hidden) return;
  try {
    const n = new Notification(title, { body, tag, icon: "/favicon.ico" });
    n.onclick = () => {
      window.focus();
      go(href);
      n.close();
    };
  } catch {
    // Some phones only allow notifications from an installed app.
  }
}

export function ActivityProvider({ meId, crm = false, initial, children }: { meId: string; crm?: boolean; initial: Counts; children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const messenger = useMemo(() => new Messenger(supabase, meId), [supabase, meId]);
  const router = useRouter();
  const pathname = usePathname();
  const [counts, setCounts] = useState(initial);
  const last = useRef(initial);
  // Notifications newer than this are announced. Starts at "now" by the
  // server's clock (the newest one already there), so old ones don't pop up.
  const since = useRef<string | null>(null);
  const busy = useRef(false);

  const check = useEffectEvent(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data } = await supabase.rpc("unread_counts");
      const next = data?.[0];
      if (!next) return;

      if (since.current === null) {
        const { data: newest } = await supabase
          .from("notifications")
          .select("created_at")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        since.current = newest?.created_at ?? "1970-01-01T00:00:00Z";
      } else if (next.notifications > 0) {
        const { data: fresh } = await supabase
          .from("notifications")
          .select("id, kind, actor_id, project_id, task_id, conversation_id, message_id, crm_type, crm_id, title, created_at, read_at")
          .is("read_at", null)
          .gt("created_at", since.current)
          .order("created_at", { ascending: true })
          .limit(5);
        if (fresh?.length) {
          since.current = fresh[fresh.length - 1].created_at;
          const actors = Array.from(new Set(fresh.map((n) => n.actor_id).filter((a): a is string => !!a)));
          const { data: people } = actors.length
            ? await supabase.from("profiles").select("id, full_name, username").in("id", actors)
            : { data: [] };
          const nameOf = (id: string | null) => {
            const p = people?.find((x) => x.id === id);
            return p ? personName(p) : null;
          };
          for (const n of fresh as NotificationRow[]) {
            const href = notificationHref(n);
            const text = notificationSentence(n, nameOf(n.actor_id));
            const read = () => {
              void supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id).then(() => activityChanged());
            };
            toast(text, {
              id: `notification-${n.id}`,
              duration: 8000,
              action: {
                label: n.kind.startsWith("task") ? "Open to-do" : n.kind.startsWith("crm_") ? "Open in CRM" : "Open",
                onClick: () => {
                  read();
                  router.push(href);
                },
              },
            });
            showDesktop("ProjectHub", text, href, n.id, (h) => {
              read();
              router.push(h);
            });
          }
        }
      }

      // New messages while you're elsewhere (their text is encrypted, so the
      // notice only says there's something new).
      const onMessages = pathname === "/messages";
      if (next.messages > last.current.messages && !(onMessages && !document.hidden)) {
        const extra = next.messages - last.current.messages;
        // Which chat (the newest with unread messages, not muted), so "Open" goes straight to it.
        const { data: chats } = await supabase.rpc("chat_list");
        const chat = chats?.find((c) => c.unread > 0 && !c.muted);
        const where = chat?.title ? ` in ${chat.title}` : "";
        const text = extra === 1 ? `New message${where}` : `${extra} new messages${where ? `, latest${where}` : ""}`;
        const href = chat ? `/messages?chat=${chat.id}` : "/messages";
        if (!onMessages) {
          toast(text, { id: "new-messages", duration: 8000, action: { label: "Open", onClick: () => router.push(href) } });
        }
        showDesktop("ProjectHub", text, href, "messages", (h) => router.push(h));
      }

      last.current = next;
      setCounts((c) => (c.messages === next.messages && c.notifications === next.notifications ? c : next));
    } catch {
      // Offline for a moment: the next check catches up.
    } finally {
      busy.current = false;
    }
  });

  useEffect(() => {
    const first = window.setTimeout(() => void check(), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden || desktopAlertsOn()) void check();
    }, POLL_MS);
    const now = () => void check();
    const visible = () => {
      if (!document.hidden) void check();
    };
    window.addEventListener(ACTIVITY_EVENT, now);
    window.addEventListener("focus", now);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener(ACTIVITY_EVENT, now);
      window.removeEventListener("focus", now);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  // On any page: if Messages is unlocked in this browser, share chat keys with
  // people who are missing them (someone just added to a project chat, or just
  // set up Messages), so they can read the whole chat without waiting for
  // anyone to open it. Nothing is shared if this browser isn't unlocked.
  useEffect(() => {
    let checkedAt = 0;
    const share = async () => {
      if (document.hidden) return;
      try {
        if (!messenger.ready && Date.now() - checkedAt > 5 * 60_000) {
          checkedAt = Date.now();
          await messenger.status();
        }
        if (messenger.ready) await messenger.shareMissing();
      } catch {
        // Try again next time.
      }
    };
    const locked = () => void messenger.lock();
    window.addEventListener(MESSAGES_LOCKED_EVENT, locked);
    const first = window.setTimeout(() => void share(), 3000);
    const timer = window.setInterval(() => void share(), 30_000);
    return () => {
      window.removeEventListener(MESSAGES_LOCKED_EVENT, locked);
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [messenger]);

  // CRM reminders (activities and next actions due, retainer reviews): made
  // when you use the app, each sent once, so no scheduled job is needed.
  useEffect(() => {
    if (!crm) return;
    const remind = async () => {
      if (document.hidden) return;
      const { data } = await supabase.rpc("crm_remind_me");
      if (data) activityChanged();
    };
    const first = window.setTimeout(() => void remind(), 2000);
    const timer = window.setInterval(() => void remind(), 5 * 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [crm, supabase]);

  const refresh = useCallback(() => activityChanged(), []);
  const value = useMemo(() => ({ counts, refresh }), [counts, refresh]);
  return <ActivityContext value={value}>{children}</ActivityContext>;
}
