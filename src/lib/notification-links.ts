// What a notification says, and where clicking it goes. Shared by the bell
// (pop-ups), the Notifications page and the tests.
export type NotificationKind = "task_assigned" | "task_done" | "mention" | "added_to_chat";

export type NotificationRow = {
  id: string;
  kind: string;
  actor_id: string | null;
  project_id: string | null;
  task_id: string | null;
  conversation_id: string | null;
  message_id: string | null;
  title: string;
  created_at: string;
  read_at: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: string | null) => (v && UUID.test(v) ? v : null);

/** Where clicking a notification takes you. */
export function notificationHref(n: Pick<NotificationRow, "kind" | "project_id" | "task_id" | "conversation_id" | "message_id">): string {
  const project = id(n.project_id);
  const task = id(n.task_id);
  const chat = id(n.conversation_id);
  const message = id(n.message_id);
  switch (n.kind) {
    case "task_assigned":
    case "task_done":
      if (project && task) return `/projects/${project}/tasks?task=${task}`;
      return project ? `/projects/${project}/tasks` : "/notifications";
    case "mention":
      if (chat && message) return `/messages?chat=${chat}&message=${message}`;
      return chat ? `/messages?chat=${chat}` : "/messages";
    case "added_to_chat":
      return chat ? `/messages?chat=${chat}` : "/messages";
    default:
      return "/notifications";
  }
}

/** One line describing it, e.g. "Sam gave you a to-do". The title is shown separately. */
export function notificationAction(kind: string, actor: string | null): string {
  const who = actor || "Someone";
  switch (kind) {
    case "task_assigned":
      return `${who} gave you a to-do`;
    case "task_done":
      return `${who} finished a to-do`;
    case "mention":
      return `${who} mentioned you`;
    case "added_to_chat":
      return `${who} added you to`;
    default:
      return `${who} did something`;
  }
}

/** What goes between the action and the title: "mentioned you in X", "added you to X", "gave you a to-do: X". */
export function notificationJoiner(kind: string): string {
  return kind === "mention" ? " in " : kind === "added_to_chat" ? " " : ": ";
}

/** The full sentence for pop-ups and desktop alerts. */
export function notificationSentence(n: Pick<NotificationRow, "kind" | "title">, actor: string | null): string {
  return `${notificationAction(n.kind, actor)}${notificationJoiner(n.kind)}${n.title}`;
}

/** "Today", "Yesterday" or a date, for grouping the list. */
export function dayGroup(iso: string, now: Date, timeZone?: string): string {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const key = (d: Date) => fmt.format(d);
  const d = new Date(iso);
  if (key(d) === key(now)) return "Today";
  if (key(d) === key(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(d);
}
