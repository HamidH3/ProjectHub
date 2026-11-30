import type { Metadata } from "next";
import Link from "next/link";
import { getAccountNames, getCrmPeople, listDeliveries, requireCrm } from "@/lib/crm/data";
import { DELIVERY_STAGES, ENGAGEMENT_TYPES, daysSince, isHardware, isStaleDelivery } from "@/lib/crm/options";
import { Badge, Empty, PageHeader, Pager, StaleBadge, fmtDate, tableClass, tdClass, thClass } from "@/components/crm/ui";
import { Filters, NewButton } from "@/components/crm/controls";

export const metadata: Metadata = { title: "Delivery · CRM" };

export default async function DeliveryPage(props: PageProps<"/crm/delivery">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const [list, people, accounts] = await Promise.all([listDeliveries(params), getCrmPeople(), getAccountNames()]);
  const who = (id: string | null) => people.find((p) => p.id === id)?.name ?? "—";
  const tz = user.timezone;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

  return (
    <>
      <PageHeader title="Delivery" description="Won work being delivered: handoff, kickoff, stages and hardware." actions={<NewButton kind="delivery" label="New delivery" />} />
      <Filters
        selects={[
          { name: "stage", label: "Stage", options: DELIVERY_STAGES, all: "Active (not complete)" },
          { name: "type", label: "Engagement", options: ENGAGEMENT_TYPES, all: "Any engagement" },
          { name: "owner", label: "Owner", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Any owner" },
          { name: "account", label: "Account", options: accounts.map((a) => ({ value: a.id, label: a.name })), all: "Any account" },
        ]}
        toggles={[
          { name: "all", label: "Include complete" },
          { name: "stale", label: "Stale (21+ days)" },
          { name: "reviews", label: "Retainer reviews" },
        ]}
      />
      {list.rows.length === 0 ? (
        <Empty>Nothing in delivery matches. Deals appear here once they&apos;re won and a delivery is set up.</Empty>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className={`${tableClass} min-w-[860px]`}>
            <thead>
              <tr>
                <th className={thClass}>Customer</th>
                <th className={thClass}>Engagement</th>
                <th className={thClass}>Stage</th>
                <th className={thClass}>Owner</th>
                <th className={thClass}>Handoff</th>
                <th className={thClass}>Kickoff</th>
                <th className={thClass}>Retainer review</th>
                <th className={thClass}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((d) => (
                <tr key={d.id} className="hover:bg-accent/40">
                  <td className={tdClass}>
                    <Link href={`/crm/delivery/${d.id}`} className="font-medium hover:underline">
                      {d.accountName}
                    </Link>
                    {d.opportunityTitle && <p className="text-xs text-muted-foreground">{d.opportunityTitle}</p>}
                  </td>
                  <td className={tdClass}>
                    {d.engagement_type ?? "—"}
                    {isHardware(d.engagement_type) && d.install_date && <p className="text-xs text-muted-foreground">Install {fmtDate(d.install_date, tz)}</p>}
                  </td>
                  <td className={tdClass}>
                    <div className="flex flex-wrap gap-1">
                      <Badge>{d.stage}</Badge>
                      {isStaleDelivery(d) && <StaleBadge days={daysSince(d.updated_at)} />}
                    </div>
                  </td>
                  <td className={tdClass}>{who(d.owner_id)}</td>
                  <td className={tdClass}>{d.handoff_date ? fmtDate(d.handoff_date, tz) : <span className="text-amber-700 dark:text-amber-400">Not done</span>}</td>
                  <td className={tdClass}>{fmtDate(d.kickoff_date, tz)}</td>
                  <td className={tdClass}>
                    {d.retainer_review_date ? <span className={d.retainer_review_date < today ? "font-medium text-red-700 dark:text-red-400" : undefined}>{fmtDate(d.retainer_review_date, tz)}</span> : "—"}
                  </td>
                  <td className={tdClass}>{fmtDate(d.updated_at, tz)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base="/crm/delivery" params={params} page={list.page} pages={list.pages} total={list.total} />
    </>
  );
}
