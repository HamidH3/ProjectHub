// What a notification says, and where clicking it goes. Shared by the bell
// (pop-ups), the Notifications page and the tests.
export type NotificationKind = "task_assigned" | "task_done" | "task_started" | "task_blocked" | "task_reopened" | "mention" | "added_to_chat" | "crm_assigned" | "crm_handoff" | "crm_issue" | "crm_due" | "crm_review";

export type NotificationRow = {
  id: string;
  kind: string;
  actor_id: string | null;
  project_id: string | null;
  task_id: string | null;
  conversation_id: string | null;
  message_id: string | null;
  crm_type?: string | null;
  crm_id?: string | null;
  title: string;
  created_at: string;
  read_at: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: string | null) => (v && UUID.test(v) ? v : null);

const CRM_PATH: Record<string, (id: string) => string> = {
  account: (x) => `/crm/accounts/${x}`,
  contact: (x) => `/crm/contacts/${x}`,
  opportunity: (x) => `/crm/opportunities/${x}`,
  activity: (x) => `/crm/activities?open=${x}`,
  delivery: (x) => `/crm/delivery/${x}`,
  issue: (x) => `/crm/issues?open=${x}`,
};
const CRM_NOUN: Record<string, string> = { account: "an account", contact: "a contact", opportunity: "a deal", activity: "an activity", delivery: "a delivery", issue: "an issue" };

/** Where clicking a notification takes you. */
export function notificationHref(n: Pick<NotificationRow, "kind" | "project_id" | "task_id" | "conversation_id" | "message_id"> & Partial<Pick<NotificationRow, "crm_type" | "crm_id">>): string {
  if (n.kind.startsWith("crm_")) {
    const crm = id(n.crm_id ?? null);
    const path = n.crm_type ? CRM_PATH[n.crm_type] : undefined;
    return crm && path ? path(crm) : "/crm";
  }
  const project = id(n.project_id);
  const task = id(n.task_id);
  const chat = id(n.conversation_id);
  const message = id(n.message_id);
  switch (n.kind) {
    case "task_assigned":
    case "task_done":
    case "task_started":
    case "task_blocked":
    case "task_reopened":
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
export function notificationAction(kind: string, actor: string | null, crmType?: string | null): string {
  const who = actor || "Someone";
  const noun = (crmType && CRM_NOUN[crmType]) || "a CRM record";
  switch (kind) {
    case "crm_assigned":
      return actor ? `${actor} assigned you ${noun}` : `You were assigned ${noun}`;
    case "crm_handoff":
      return actor ? `${actor} won a deal, ready for delivery handoff` : "Deal won, ready for delivery handoff";
    case "crm_issue":
      return actor ? `${actor} flagged a serious issue` : "Serious issue";
    case "crm_due":
      return crmType === "opportunity" ? "Next action due" : "Due soon";
    case "crm_review":
      return "Retainer review coming up";
    case "task_assigned":
      return `${who} gave you a to-do`;
    case "task_done":
      return `${who} finished a to-do`;
    case "task_started":
      return `${who} started a to-do`;
    case "task_blocked":
      return `${who} marked a to-do as blocked`;
    case "task_reopened":
      return `${who} reopened a to-do`;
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
export function notificationSentence(n: Pick<NotificationRow, "kind" | "title"> & Partial<Pick<NotificationRow, "crm_type">>, actor: string | null): string {
  return `${notificationAction(n.kind, actor, n.crm_type)}${notificationJoiner(n.kind)}${n.title}`;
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
