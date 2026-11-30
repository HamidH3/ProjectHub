import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarClock, FileSpreadsheet } from "lucide-react";
import { getCrmPeople, getDashboard, getUpcomingMeetings, requireCrm } from "@/lib/crm/data";
import { money } from "@/lib/crm/values";
import { SEVERITY_TONE, daysSince, type Severity } from "@/lib/crm/options";
import { BarList, MonthColumns, Stat } from "@/components/crm/charts";
import { Badge, Card, Empty, PageHeader, SeverityBadge, StageBadge, fmtDate, fmtDateTime } from "@/components/crm/ui";
import { NewButton } from "@/components/crm/controls";

export const metadata: Metadata = { title: "CRM" };

const enc = encodeURIComponent;

export default async function CrmOverviewPage() {
  const user = await requireCrm();
  const [d, people, meetings] = await Promise.all([getDashboard(), getCrmPeople(), getUpcomingMeetings()]);
  const who = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Nobody";
  const tz = user.timezone;
  const attention =
    d.stale_deals_count + d.no_next_action_count + d.stale_deliveries_count + d.overdue.length + d.serious_issues.length;

  return (
    <>
      <PageHeader
        title="CRM overview"
        description="Live figures for the whole company, from the CRM's own records."
        actions={
          <>
            <Link href="/crm/import" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-accent">
              <FileSpreadsheet className="size-4" /> Import tracker
            </Link>
            <NewButton kind="opportunity" label="New deal" />
          </>
        }
      />

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Accounts" value={d.accounts} href="/crm/accounts" />
        <Stat label="Active customers" value={d.customers} href={`/crm/accounts?status=${enc("Active Customer")}`} />
        <Stat label="Prospects" value={d.prospects} href="/crm/accounts?status=Prospect" />
        <Stat label="Open opportunities" value={d.open_deals} href="/crm/opportunities?view=list&open=1" />
        <Stat label="Open pipeline" value={money(d.open_value, true)} href="/crm/opportunities?view=list&open=1&sort=value" sub="one-off + 12 months recurring" />
        <Stat label="Closed won" value={money(d.won_value, true)} href={`/crm/opportunities?view=list&stage=${enc("Closed Won")}`} sub={`${d.won} deals`} />
        <Stat label="Closed lost" value={d.lost} href={`/crm/opportunities?view=list&stage=${enc("Closed Lost")}`} />
        <Stat label="Active deliveries" value={d.active_deliveries} href="/crm/delivery" />
        <Stat label="Overdue activities" value={d.overdue_activities} href="/crm/activities?view=overdue" tone={d.overdue_activities ? "warn" : undefined} />
        <Stat label="Outstanding issues" value={d.open_issues} href="/crm/issues" tone={d.serious_issues.length ? "bad" : undefined} />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title={`Needs attention${attention ? ` (${attention})` : ""}`} className="lg:col-span-2">
          {attention === 0 && d.reviews.length === 0 ? (
            <Empty>Nothing needs attention right now.</Empty>
          ) : (
            <div className="space-y-5">
              {d.serious_issues.length > 0 && (
                <Attention title="Critical and high issues" href="/crm/issues?severity=serious">
                  {d.serious_issues.map((i) => (
                    <li key={i.id} className={i.severity === "Critical" ? "rounded bg-red-500/10 px-1" : undefined}>
                      <Link href={`/crm/issues?open=${i.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <SeverityBadge severity={i.severity} /> <b className="font-medium">{i.account}</b>
                        <span className="min-w-0 truncate text-muted-foreground">{i.description}</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
              {d.stale_deals.length > 0 && (
                <Attention title={`Deals not updated for 14+ days (${d.stale_deals_count})`} href="/crm/opportunities?view=list&stale=1&sort=stale">
                  {d.stale_deals.map((o) => (
                    <li key={o.id}>
                      <Link href={`/crm/opportunities/${o.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <b className="font-medium">{o.account}</b>
                        {o.title && <span className="text-muted-foreground">{o.title}</span>}
                        <StageBadge stage={o.stage} />
                        <span className="text-xs text-amber-700 dark:text-amber-400">{daysSince(o.updated_at)} days · {who(o.owner_id)}</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
              {d.no_next_action.length > 0 && (
                <Attention title={`Open deals with no next action (${d.no_next_action_count})`}>
                  {d.no_next_action.map((o) => (
                    <li key={o.id}>
                      <Link href={`/crm/opportunities/${o.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <b className="font-medium">{o.account}</b>
                        {o.title && <span className="text-muted-foreground">{o.title}</span>}
                        <StageBadge stage={o.stage} />
                        <span className="text-xs text-muted-foreground">{who(o.owner_id)}</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
              {d.stale_deliveries.length > 0 && (
                <Attention title={`Deliveries not updated for 21+ days (${d.stale_deliveries_count})`} href="/crm/delivery?stale=1">
                  {d.stale_deliveries.map((x) => (
                    <li key={x.id}>
                      <Link href={`/crm/delivery/${x.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <b className="font-medium">{x.account}</b>
                        <span className="text-muted-foreground">{x.engagement_type ?? "Delivery"}</span>
                        <Badge>{x.stage}</Badge>
                        <span className="text-xs text-amber-700 dark:text-amber-400">{daysSince(x.updated_at)} days</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
              {d.overdue.length > 0 && (
                <Attention title="Overdue follow-ups and activities" href="/crm/activities?view=overdue">
                  {d.overdue.map((a) => (
                    <li key={a.id}>
                      <Link href={`/crm/activities?open=${a.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <span className="font-medium">{a.title}</span>
                        {a.account && <span className="text-muted-foreground">{a.account}</span>}
                        <span className="text-xs text-destructive">due {fmtDate(a.due_date, tz)} · {who(a.assigned_to)}</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
              {d.reviews.length > 0 && (
                <Attention title="Retainer reviews in the next 30 days" href="/crm/delivery?reviews=1">
                  {d.reviews.map((r) => (
                    <li key={r.id}>
                      <Link href={`/crm/delivery/${r.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
                        <b className="font-medium">{r.account}</b> <span className="text-muted-foreground">review {fmtDate(r.date, tz)}</span>
                        <span className="text-xs text-muted-foreground">{who(r.owner_id)}</span>
                      </Link>
                    </li>
                  ))}
                </Attention>
              )}
            </div>
          )}
        </Card>

        <Card title="Coming up (7 days)">
          {d.upcoming.length === 0 && meetings.length === 0 ? (
            <Empty>No customer activities or meetings this week.</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.upcoming.map((a) => (
                <li key={a.id}>
                  <Link href={`/crm/activities?open=${a.id}`} className="block hover:underline">
                    <span className="font-medium">{a.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {a.type} · {fmtDate(a.due_date, tz)}
                      {a.due_time ? ` ${a.due_time.slice(0, 5)}` : ""} · {who(a.assigned_to)}
                      {a.account ? ` · ${a.account}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
              {meetings.map((m) => (
                <li key={m.id} className="flex items-start gap-2">
                  <CalendarClock className="mt-0.5 size-4 shrink-0 text-[var(--outlook,#0078d4)]" />
                  <span>
                    {m.web_link ? (
                      <a href={m.web_link} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">
                        {m.title}
                      </a>
                    ) : (
                      <span className="font-medium">{m.title}</span>
                    )}
                    <span className="block text-xs text-muted-foreground">Your Outlook · {fmtDateTime(m.starts_at, tz)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Opportunities by stage">
          <BarList
            label="Opportunities by stage"
            items={d.by_stage.map((b) => ({ label: b.key, count: b.count, value: b.value, href: `/crm/opportunities?view=list&stage=${enc(b.key)}` }))}
          />
        </Card>
        <Card title="Pipeline value by stage">
          <BarList
            label="Pipeline value by stage"
            measure="value"
            items={d.by_stage.filter((b) => b.key !== "Closed Lost").map((b) => ({ label: b.key, count: b.count, value: b.value, href: `/crm/opportunities?view=list&stage=${enc(b.key)}` }))}
          />
        </Card>
        <Card title="Deals by lead source">
          <BarList label="Deals by lead source" items={d.by_source.map((b) => ({ label: b.key, count: b.count, value: b.value, href: b.key === "Not set" ? undefined : `/crm/opportunities?view=list&source=${enc(b.key)}` }))} />
        </Card>
        <Card title="Open opportunities by vertical">
          <BarList label="Open opportunities by vertical" items={d.by_vertical.map((b) => ({ label: b.key, count: b.count, value: b.value, href: b.key === "Not set" ? undefined : `/crm/opportunities?view=list&open=1&vertical=${enc(b.key)}` }))} />
        </Card>
        <Card title="Delivery engagements by stage">
          <BarList label="Delivery engagements by stage" items={d.by_delivery_stage.map((b) => ({ label: b.key, count: b.count, href: `/crm/delivery?stage=${enc(b.key)}` }))} />
        </Card>
        <Card title="Unresolved issues by severity">
          <BarList
            label="Unresolved issues by severity"
            empty="No unresolved issues."
            items={d.issues_by_severity.map((b) => ({ label: b.key, count: b.count, href: `/crm/issues?severity=${enc(b.key)}`, tone: SEVERITY_TONE[b.key as Severity].split(" ")[0] }))}
          />
        </Card>
        <Card title="Monthly sales (last 12 months)" className="lg:col-span-2">
          <MonthColumns label="Monthly sales" months={d.monthly.map((m) => ({ month: m.month, value: m.won_value, won: m.won, lost: m.lost }))} />
        </Card>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <AlertTriangle className="size-3.5" /> Stale means not updated for over 14 days (deals) or 21 days (deliveries), as in the tracker.
      </p>
    </>
  );
}

function Attention({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {href && (
          <Link href={href} className="ml-auto text-xs text-primary hover:underline">
            See all
          </Link>
        )}
      </div>
      <ul className="space-y-1.5 text-sm">{children}</ul>
    </div>
  );
}
