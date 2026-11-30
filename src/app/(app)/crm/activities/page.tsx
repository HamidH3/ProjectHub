import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getCrmPeople, listActivities, requireCrm } from "@/lib/crm/data";
import { ACTIVITY_TYPES } from "@/lib/crm/options";
import { Badge, Empty, PageHeader, Pager, fmtDate, hrefWith } from "@/components/crm/ui";
import { Filters, NewButton } from "@/components/crm/controls";
import { ActivityTick, OpenActivity, OpenOnLoad } from "@/components/crm/record-parts";

export const metadata: Metadata = { title: "Activities · CRM" };

const VIEWS = [
  { v: "mine", label: "My open" },
  { v: "team", label: "Team open" },
  { v: "upcoming", label: "Upcoming" },
  { v: "overdue", label: "Overdue" },
  { v: "completed", label: "Completed" },
] as const;

export default async function ActivitiesPage(props: PageProps<"/crm/activities">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const view = typeof params.view === "string" && VIEWS.some((x) => x.v === params.view) ? params.view : "mine";
  const [list, people] = await Promise.all([listActivities({ ...params, view }, user.id), getCrmPeople()]);
  const who = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Nobody";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: user.timezone }).format(new Date());
  const openId = typeof params.open === "string" && /^[0-9a-f-]{36}$/i.test(params.open) ? params.open : null;

  return (
    <>
      <OpenOnLoad kind="activity" id={openId} />
      <PageHeader title="Activities" description="Calls, meetings, emails, follow-ups and tasks across the CRM." actions={<NewButton kind="activity" label="New activity" go={false} />} />
      <nav aria-label="Views" className="mb-3 flex flex-wrap gap-1">
        {VIEWS.map((x) => (
          <Link
            key={x.v}
            href={hrefWith("/crm/activities", params, { view: x.v === "mine" ? null : x.v, open: null })}
            aria-current={view === x.v ? "page" : undefined}
            className={cn("rounded-full border border-border px-3 py-1 text-sm", view === x.v ? "border-primary bg-primary/10 font-medium" : "hover:bg-accent")}
          >
            {x.label}
          </Link>
        ))}
      </nav>
      <Filters
        search="Search activities"
        selects={[
          { name: "type", label: "Type", options: ACTIVITY_TYPES, all: "Any type" },
          ...(view === "mine" ? [] : [{ name: "who", label: "Assigned to", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Anyone" }]),
        ]}
      />
      {list.rows.length === 0 ? (
        <Empty>{view === "mine" ? "Nothing assigned to you is outstanding." : view === "overdue" ? "Nothing is overdue." : "No activities here."}</Empty>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Activities">
          {list.rows.map((a) => {
            const overdue = a.status === "Pending" && !!a.due_date && a.due_date < today;
            const dueToday = a.status === "Pending" && a.due_date === today;
            return (
              <li key={a.id} className={cn("flex items-start gap-3 px-4 py-3", overdue && "bg-red-500/5")}>
                <ActivityTick id={a.id} status={a.status} title={a.title} />
                <div className="min-w-0 flex-1">
                  <OpenActivity id={a.id} className={cn("text-sm font-medium", a.status !== "Pending" && "text-muted-foreground line-through")}>
                    {a.title}
                  </OpenActivity>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    <Badge>{a.type}</Badge>
                    {view !== "mine" && <span>{who(a.assigned_to)}</span>}
                    {a.accountName && a.account_id && (
                      <Link href={`/crm/accounts/${a.account_id}`} className="hover:underline">
                        {a.accountName}
                      </Link>
                    )}
                    {a.opportunity_id && (
                      <Link href={`/crm/opportunities/${a.opportunity_id}`} className="hover:underline">
                        Deal: {a.opportunityTitle}
                      </Link>
                    )}
                    {a.contactName && a.contact_id && (
                      <Link href={`/crm/contacts/${a.contact_id}`} className="hover:underline">
                        {a.contactName}
                      </Link>
                    )}
                  </p>
                </div>
                <div className={cn("shrink-0 text-right text-xs", overdue ? "font-medium text-red-700 dark:text-red-400" : dueToday ? "font-medium" : "text-muted-foreground")}>
                  {a.status === "Completed" ? `Done ${fmtDate(a.completed_at, user.timezone)}` : a.due_date ? `${overdue ? "Overdue · " : dueToday ? "Today · " : ""}${fmtDate(a.due_date, user.timezone)}${a.due_time ? ` ${a.due_time.slice(0, 5)}` : ""}` : "No date"}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager base="/crm/activities" params={params} page={list.page} pages={list.pages} total={list.total} />
    </>
  );
}
