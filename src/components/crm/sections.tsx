// Sections shared by the account, contact, deal and delivery pages: the
// timeline, activities, linked emails and meetings. Rendered on the server;
// the buttons inside are small browser components.
import Link from "next/link";
import { CalendarClock, ExternalLink, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { describeChanges, historyTitle } from "@/lib/crm/history";
import type { Activity, CrmPerson, EmailLink, HistoryRow } from "@/lib/crm/data";
import { Badge, Empty, fmtDate, fmtDateTime } from "@/components/crm/ui";
import { ActivityTick, OpenActivity, RemoveEmailLink } from "@/components/crm/record-parts";

const today = () => new Date().toISOString().slice(0, 10);

export function nameFinder(people: CrmPerson[]) {
  return (id: string | null | undefined) => (id ? (people.find((p) => p.id === id)?.name ?? "Former user") : "Nobody");
}

export function Timeline({ rows, people, tz, showEntity = false }: { rows: HistoryRow[]; people: CrmPerson[]; tz: string; showEntity?: boolean }) {
  const nameOf = nameFinder(people);
  if (!rows.length) return <Empty>No changes recorded yet.</Empty>;
  return (
    <ol className="space-y-3" aria-label="Timeline">
      {rows.map((h) => {
        const changes = h.action === "updated" ? describeChanges(h.changes, (id) => nameOf(id)) : [];
        if (h.action === "updated" && changes.length === 0) return null;
        return (
          <li key={h.id} className="relative border-l border-border pl-4">
            <span aria-hidden className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-muted-foreground/50" />
            <p className="text-sm">
              <span className="font-medium">{nameOf(h.actor_id)}</span>{" "}
              <span className="text-muted-foreground">{showEntity || h.action !== "updated" ? historyTitle(h).replace(/^./, (c) => c.toLowerCase()) : "changed"}</span>
            </p>
            {changes.length > 0 && (
              <ul className="mt-0.5 space-y-0.5 text-xs text-muted-foreground">
                {changes.slice(0, 8).map((c) => (
                  <li key={c.field}>
                    {c.label}: <span className="line-through decoration-muted-foreground/40">{c.from}</span> → <span className="text-foreground">{c.to}</span>
                  </li>
                ))}
                {changes.length > 8 && <li>and {changes.length - 8} more</li>}
              </ul>
            )}
            <p className="mt-0.5 text-[11px] text-muted-foreground">{fmtDateTime(h.created_at, tz)}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function ActivityList({ rows, people, tz, empty = "No activities." }: { rows: Activity[]; people: CrmPerson[]; tz: string; empty?: string }) {
  const nameOf = nameFinder(people);
  if (!rows.length) return <Empty>{empty}</Empty>;
  const now = today();
  // Pending first (soonest due first), then the rest, newest first.
  const sorted = [...rows].sort((a, b) => {
    const pa = a.status === "Pending" ? 0 : 1;
    const pb = b.status === "Pending" ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (pa === 0) return (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    return (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at);
  });
  return (
    <ul className="space-y-2" aria-label="Activities">
      {sorted.map((a) => {
        const overdue = a.status === "Pending" && !!a.due_date && a.due_date < now;
        return (
          <li key={a.id} className="flex items-start gap-2.5">
            <ActivityTick id={a.id} status={a.status} title={a.title} />
            <div className="min-w-0 flex-1">
              <OpenActivity id={a.id} className={cn("text-sm font-medium", a.status !== "Pending" && "text-muted-foreground line-through")}>
                {a.title}
              </OpenActivity>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span>{a.type}</span>
                <span>· {nameOf(a.assigned_to)}</span>
                {a.due_date && (
                  <span className={cn(overdue && "font-medium text-red-700 dark:text-red-400")}>
                    · {overdue ? "Overdue: " : "Due "}
                    {fmtDate(a.due_date, tz)}
                    {a.due_time ? ` ${a.due_time.slice(0, 5)}` : ""}
                  </span>
                )}
                {a.status === "Cancelled" && <Badge>Cancelled</Badge>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function EmailList({ rows, tz }: { rows: EmailLink[]; tz: string }) {
  if (!rows.length) return <Empty>No emails linked. Use “Link an email” to keep an Outlook email with this record.</Empty>;
  return (
    <ul className="space-y-2" aria-label="Linked emails">
      {rows.map((e) => (
        <li key={e.id} className="flex items-start gap-2 text-sm">
          <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            {e.web_link ? (
              <a href={e.web_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
                {e.subject || "(no subject)"} <ExternalLink className="size-3" />
              </a>
            ) : (
              <span className="font-medium">{e.subject || "(no subject)"}</span>
            )}
            <p className="text-xs text-muted-foreground">
              {e.sender ?? "Unknown sender"}
              {e.sent_at ? ` · ${fmtDateTime(e.sent_at, tz)}` : ""}
            </p>
          </div>
          <RemoveEmailLink id={e.id} />
        </li>
      ))}
    </ul>
  );
}

type Meeting = { id: string; title: string | null; starts_at: string; ends_at: string; web_link: string | null; join_url: string | null };

export function MeetingList({ rows, tz }: { rows: Meeting[]; tz: string }) {
  if (!rows.length) return <Empty>No upcoming meetings in your Outlook calendar mention this company.</Empty>;
  return (
    <ul className="space-y-2" aria-label="Upcoming meetings">
      {rows.map((m) => (
        <li key={m.id} className="flex items-start gap-2 text-sm">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="font-medium">{m.title ?? "Meeting"}</p>
            <p className="text-xs text-muted-foreground">
              {fmtDateTime(m.starts_at, tz)}
              {m.join_url && (
                <>
                  {" · "}
                  <a href={m.join_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    Join
                  </a>
                </>
              )}
              {m.web_link && (
                <>
                  {" · "}
                  <a href={m.web_link} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    Open in Outlook
                  </a>
                </>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function RecordLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("font-medium hover:underline", className)}>
      {children}
    </Link>
  );
}
