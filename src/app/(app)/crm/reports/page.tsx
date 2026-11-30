import type { Metadata } from "next";
import Link from "next/link";
import { getAccountNames, getCrmPeople, getReport, requireCrm, type Bucket } from "@/lib/crm/data";
import { money } from "@/lib/crm/values";
import { ACCOUNT_STATUSES, CLOSE_REASONS, DELIVERY_STAGES, ENGAGEMENT_TYPES, ISSUE_SOURCES, ISSUE_STATUSES, SEVERITIES, SOURCES, STAGES, VERTICALS } from "@/lib/crm/options";
import { BarList, MonthColumns, Stat, type BarItem } from "@/components/crm/charts";
import { Card, Empty, PageHeader, fmtDate } from "@/components/crm/ui";
import { Filters } from "@/components/crm/controls";

export const metadata: Metadata = { title: "Reports · CRM" };

const enc = encodeURIComponent;

/** Every option in its usual order (zeros included), then anything else the database returned. */
function ordered(buckets: Bucket[], order: readonly string[], href?: (key: string) => string): BarItem[] {
  const seen = new Set<string>();
  const items: BarItem[] = order.map((k) => {
    seen.add(k);
    const b = buckets.find((x) => x.key === k);
    return { label: k, count: b?.count ?? 0, value: b?.value, href: href?.(k) };
  });
  for (const b of buckets) if (!seen.has(b.key)) items.push({ label: b.key || "Not set", count: b.count, value: b.value });
  return items;
}

export default async function ReportsPage(props: PageProps<"/crm/reports">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const [r, people, accounts] = await Promise.all([getReport(params), getCrmPeople(), getAccountNames()]);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? (id ? "Former user" : "Nobody");
  const byPerson = (b: Bucket[]) => b.map((x) => ({ label: nameOf(x.key), count: x.count, value: x.value })).sort((a, z) => (z.value ?? z.count) - (a.value ?? a.count));
  const tz = user.timezone;
  const from = typeof params.from === "string" ? params.from : null;
  const to = typeof params.to === "string" ? params.to : null;
  const owner = typeof params.owner === "string" ? `&owner=${params.owner}` : "";
  const account = typeof params.account === "string" ? `&account=${params.account}` : "";
  const scope = [from && `from ${fmtDate(from, tz)}`, to && `to ${fmtDate(to, tz)}`].filter(Boolean).join(" ");

  return (
    <>
      <PageHeader title="Reports" description={`Sales, delivery, customers and issues${scope ? `, ${scope}` : ", all time"}. Deals are counted by the date they entered the pipeline.`} />
      <Filters
        dates={[
          { name: "from", label: "From" },
          { name: "to", label: "To" },
        ]}
        selects={[
          { name: "owner", label: "Owner", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Everyone" },
          { name: "account", label: "Account", options: accounts.map((a) => ({ value: a.id, label: a.name })), all: "All accounts" },
        ]}
      />

      <h2 className="mt-2 mb-3 text-base font-semibold">Sales</h2>
      <section aria-label="Sales figures" className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Open pipeline" value={money(r.sales.open_value, true)} />
        <Stat label="Won" value={r.sales.won} sub={money(r.sales.won_value, true)} />
        <Stat label="Lost" value={r.sales.lost} />
        <Stat label="Win rate" value={r.sales.won + r.sales.lost ? `${Math.round((r.sales.won / (r.sales.won + r.sales.lost)) * 100)}%` : "—"} sub="of closed deals" />
        <Stat label="Average won deal" value={r.sales.won ? money(r.sales.avg_won_value, true) : "—"} />
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Pipeline by stage">
          <BarList label="Deals by stage" items={ordered(r.sales.by_stage, STAGES, (k) => `/crm/opportunities?view=list&stage=${enc(k)}${owner}${account}`)} />
        </Card>
        <Card title="Won and lost by month">
          <MonthColumns label="Won value by month" months={r.sales.monthly.map((m) => ({ month: m.month, value: m.won_value, won: m.won, lost: m.lost }))} />
        </Card>
        <Card title="By owner">
          <BarList label="Deals by owner" measure="value" items={byPerson(r.sales.by_owner)} empty="No deals." />
        </Card>
        <Card title="Why deals are lost">
          <BarList label="Lost deals by reason" items={ordered(r.sales.lost_reasons, CLOSE_REASONS)} empty="No lost deals." />
        </Card>
        <Card title="By lead source">
          <BarList label="Deals by source" items={ordered(r.sales.by_source, SOURCES, (k) => `/crm/opportunities?view=list&source=${enc(k)}${owner}${account}`)} />
        </Card>
        <Card title="By vertical">
          <BarList label="Deals by vertical" items={ordered(r.sales.by_vertical, VERTICALS, (k) => `/crm/opportunities?view=list&vertical=${enc(k)}${owner}${account}`)} />
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-base font-semibold">Delivery</h2>
      <section aria-label="Delivery figures" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Completed" value={r.delivery.completed} />
        <Stat label="Stale (21+ days)" value={r.delivery.stale} href="/crm/delivery?stale=1" tone={r.delivery.stale ? "warn" : undefined} />
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="By stage">
          <BarList label="Deliveries by stage" items={ordered(r.delivery.by_stage, DELIVERY_STAGES, (k) => `/crm/delivery?stage=${enc(k)}`)} />
        </Card>
        <Card title="By engagement type">
          <BarList label="Deliveries by engagement type" items={ordered(r.delivery.by_type, ENGAGEMENT_TYPES)} />
        </Card>
        <Card title="By owner">
          <BarList label="Deliveries by owner" items={byPerson(r.delivery.by_owner)} empty="No deliveries." />
        </Card>
      </div>
      <Card title="Upcoming retainer reviews" className="mt-4">
        {r.delivery.reviews.length === 0 ? (
          <Empty>None scheduled.</Empty>
        ) : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {r.delivery.reviews.map((v) => (
              <li key={v.id}>
                <Link href={`/crm/delivery/${v.id}`} className="hover:underline">
                  {v.account}
                </Link>{" "}
                <span className="text-muted-foreground">· {fmtDate(v.date, tz)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <h2 className="mt-8 mb-3 text-base font-semibold">Customers</h2>
      <section aria-label="Customer figures" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Accounts" value={r.customers.total} href="/crm/accounts" />
        <Stat label="New accounts" value={r.customers.new} sub={scope || "all time"} />
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="By status">
          <BarList label="Accounts by status" items={ordered(r.customers.by_status, ACCOUNT_STATUSES, (k) => `/crm/accounts?status=${enc(k)}`)} />
        </Card>
        <Card title="Most open business">
          {r.customers.most_active.length === 0 ? (
            <Empty>No open deals.</Empty>
          ) : (
            <BarList label="Accounts by open value" measure="value" items={r.customers.most_active.map((a) => ({ label: a.name, count: a.open, value: a.value, href: `/crm/accounts/${a.id}` }))} />
          )}
        </Card>
        <Card title="Least recent contact">
          {r.customers.engagement.length === 0 ? (
            <Empty>No accounts.</Empty>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {r.customers.engagement.map((a) => (
                <li key={a.id} className="flex gap-2">
                  <Link href={`/crm/accounts/${a.id}`} className="min-w-0 truncate hover:underline">
                    {a.name}
                  </Link>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">{a.last ? fmtDate(a.last, tz) : "Never"} · {a.activities} activities</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-base font-semibold">Issues</h2>
      <section aria-label="Issue figures" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Average days to resolve" value={r.issues.avg_days_to_resolve === null ? "—" : r.issues.avg_days_to_resolve.toFixed(1)} />
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="By severity">
          <BarList label="Issues by severity" items={ordered(r.issues.by_severity, SEVERITIES, (k) => `/crm/issues?status=all&severity=${enc(k)}`)} />
        </Card>
        <Card title="By status">
          <BarList label="Issues by status" items={ordered(r.issues.by_status, ISSUE_STATUSES, (k) => `/crm/issues?status=${enc(k)}`)} />
        </Card>
        <Card title="By source">
          <BarList label="Issues by source" items={ordered(r.issues.by_source, ISSUE_SOURCES)} />
        </Card>
        <Card title="Days to resolve, by severity">
          {r.issues.resolution_by_severity.length === 0 ? (
            <Empty>No resolved issues yet.</Empty>
          ) : (
            <ul className="space-y-1 text-sm">
              {SEVERITIES.map((s) => {
                const x = r.issues.resolution_by_severity.find((y) => y.key === s);
                return (
                  <li key={s} className="flex">
                    <span>{s}</span>
                    <span className="ml-auto tabular-nums text-muted-foreground">{x ? `${x.days.toFixed(1)} days (${x.count})` : "—"}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="By assignee">
          <BarList label="Issues by assignee" items={byPerson(r.issues.by_assignee)} empty="No issues." />
        </Card>
      </div>
    </>
  );
}
