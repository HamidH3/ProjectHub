"use client";

// The Notifications page: newest first, grouped by day. Click one to go to the
// to-do or message (it's marked read as you go). Filters, "Mark all read",
// "Clear read", and switching desktop alerts on or off.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, AtSign, Bell, BellOff, Briefcase, CalendarClock, CheckCheck, CircleCheck, ListTodo, MoreHorizontal, OctagonAlert, PlayCircle, RotateCcw, Trash2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { dayGroup, notificationAction, notificationHref, notificationJoiner } from "@/lib/notification-links";
import type { NotificationItem } from "@/lib/notifications";
import { ProjectDot } from "@/components/projects/project-dot";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { activityChanged, desktopAlertsOn, setDesktopAlerts, useActivity } from "@/components/notifications/activity-context";

type Filter = "all" | "unread" | "tasks" | "chat" | "crm";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "tasks", label: "To-dos" },
  { id: "chat", label: "Mentions & chats" },
  { id: "crm", label: "CRM" },
];

function KindIcon({ kind }: { kind: string }) {
  const cls = "size-4";
  if (kind === "task_assigned") return <ListTodo className={cls} />;
  if (kind === "task_done") return <CircleCheck className={cls} />;
  if (kind === "task_started") return <PlayCircle className={cls} />;
  if (kind === "task_blocked") return <OctagonAlert className={cls} />;
  if (kind === "task_reopened") return <RotateCcw className={cls} />;
  if (kind === "mention") return <AtSign className={cls} />;
  if (kind === "crm_due" || kind === "crm_review") return <CalendarClock className={cls} />;
  if (kind === "crm_issue") return <AlertTriangle className={cls} />;
  if (kind.startsWith("crm_")) return <Briefcase className={cls} />;
  return <Users className={cls} />;
}

// Desktop alert permission, read without effects.
const alertListeners = new Set<() => void>();
function subscribeAlerts(fn: () => void) {
  alertListeners.add(fn);
  return () => alertListeners.delete(fn);
}

export function NotificationsView({ initial, timezone }: { initial: NotificationItem[]; timezone: string }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { counts } = useActivity();
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const alertsOn = useSyncExternalStore(subscribeAlerts, desktopAlertsOn, () => false);

  // Fresh data from the server (after router.refresh below) replaces the list.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setItems(initial);
  }

  // Something new arrived (the sidebar count changed): reload the list.
  const lastCount = useRef(counts.notifications);
  useEffect(() => {
    if (lastCount.current === counts.notifications) return;
    lastCount.current = counts.notifications;
    router.refresh();
  }, [counts.notifications, router]);

  const shown = items.filter((n) =>
    filter === "unread" ? !n.read_at : filter === "tasks" ? n.kind.startsWith("task") : filter === "chat" ? !n.kind.startsWith("task") && !n.kind.startsWith("crm_") : filter === "crm" ? n.kind.startsWith("crm_") : true,
  );
  const now = new Date();
  const groups: { day: string; items: NotificationItem[] }[] = [];
  for (const n of shown) {
    const day = dayGroup(n.created_at, now, timezone);
    const g = groups[groups.length - 1];
    if (g?.day === day) g.items.push(n);
    else groups.push({ day, items: [n] });
  }
  const unread = items.filter((n) => !n.read_at).length;

  async function setRead(ids: string[], read: boolean) {
    if (!ids.length) return;
    const at = read ? new Date().toISOString() : null;
    const before = items;
    setItems((list) => list.map((n) => (ids.includes(n.id) ? { ...n, read_at: at } : n)));
    const { error } = await supabase.from("notifications").update({ read_at: at }).in("id", ids);
    if (error) {
      setItems(before);
      toast.error("Couldn't update your notifications. Try again.");
    }
    activityChanged();
  }

  async function remove(ids: string[]) {
    if (!ids.length) return;
    const before = items;
    setItems((list) => list.filter((n) => !ids.includes(n.id)));
    const { error } = await supabase.from("notifications").delete().in("id", ids);
    if (error) {
      setItems(before);
      toast.error("Couldn't clear those. Try again.");
    }
    activityChanged();
  }

  function open(n: NotificationItem) {
    if (!n.read_at) void setRead([n.id], true);
    router.push(notificationHref(n));
  }

  async function toggleAlerts() {
    if (typeof Notification === "undefined") {
      toast.error("This browser doesn't support desktop alerts.");
      return;
    }
    if (alertsOn) {
      setDesktopAlerts(false);
    } else {
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") {
        toast.error("Alerts are blocked for this site. Allow notifications in your browser's site settings, then try again.");
        return;
      }
      setDesktopAlerts(true);
      toast.success("Desktop alerts are on. You'll get them while ProjectHub is open in a tab.");
    }
    alertListeners.forEach((fn) => fn());
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        {unread > 0 && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">{unread} new</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void toggleAlerts()} aria-pressed={alertsOn}>
            {alertsOn ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            {alertsOn ? "Desktop alerts on" : "Desktop alerts off"}
          </Button>
          <Button variant="outline" size="sm" disabled={!unread} onClick={() => void setRead(items.filter((n) => !n.read_at).map((n) => n.id), true)}>
            <CheckCheck className="size-4" /> Mark all read
          </Button>
          <Button variant="outline" size="sm" disabled={items.every((n) => !n.read_at)} onClick={() => void remove(items.filter((n) => n.read_at).map((n) => n.id))}>
            <Trash2 className="size-4" /> Clear read
          </Button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">To-dos given to you, to-dos you set that are finished, @mentions and group chats you&apos;re added to.</p>

      <div role="group" aria-label="Show" className="mt-5 flex flex-wrap gap-1.5">
        {FILTERS.filter((f) => f.id !== "crm" || items.some((n) => n.kind.startsWith("crm_"))).map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "rounded-full border border-border px-3 py-1 text-sm transition hover:bg-accent",
              filter === f.id && "border-primary bg-primary/10 text-foreground",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-border p-10 text-center">
          <Bell className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-medium">{filter === "all" ? "Nothing yet" : "Nothing here"}</p>
          <p className="mt-1 text-sm text-muted-foreground">When someone gives you a to-do or mentions you, it shows up here.</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.day} className="mt-6" aria-label={g.day}>
            <h2 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{g.day}</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {g.items.map((n) => (
                <li key={n.id} className={cn("group relative flex items-start gap-3 px-4 py-3", !n.read_at && "bg-primary/[0.04]")}>
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full",
                      n.kind === "task_done" || n.kind === "crm_handoff" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : n.kind === "crm_issue" || n.kind === "task_blocked" ? "bg-red-500/15 text-red-600 dark:text-red-400" : "bg-primary/15 text-primary",
                    )}
                  >
                    <KindIcon kind={n.kind} />
                  </span>
                  <button type="button" onClick={() => open(n)} className="min-w-0 flex-1 text-left outline-none focus-visible:underline">
                    <span className="block text-sm">
                      <span className={cn(!n.read_at && "font-semibold")}>{notificationAction(n.kind, n.actor, n.crm_type)}</span>
                      {notificationJoiner(n.kind)}
                      <span className="font-medium">{n.title}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      {n.project && (
                        <span className="inline-flex items-center gap-1">
                          <ProjectDot color={n.project.color} /> {n.project.name}
                        </span>
                      )}
                      <time dateTime={n.created_at} suppressHydrationWarning>
                        {new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(n.created_at))}
                      </time>
                      <span className="text-primary">{n.kind.startsWith("task") ? "Open to-do →" : n.kind.startsWith("crm_") ? "Open in CRM →" : "Open chat →"}</span>
                    </span>
                  </button>
                  {!n.read_at && <span aria-label="Unread" className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={`More options for "${n.title}"`}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => void setRead([n.id], !n.read_at)}>{n.read_at ? "Mark as unread" : "Mark as read"}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void remove([n.id])}>Remove</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
