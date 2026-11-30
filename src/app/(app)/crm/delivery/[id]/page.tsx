import type { Metadata } from "next";
import Link from "next/link";
import { getCrmPeople, getDelivery, requireCrm } from "@/lib/crm/data";
import { DELIVERY_STAGES, daysSince, isHardware, isStaleDelivery } from "@/lib/crm/options";
import { valueLabel } from "@/lib/crm/values";
import { cn } from "@/lib/utils";
import { Badge, Card, Details, Empty, SeverityBadge, StaleBadge, StageBadge, fmtDate } from "@/components/crm/ui";
import { DeleteButton, EditButton, NewButton } from "@/components/crm/controls";
import { DiscussButton, MessagePersonButton, OpenIssue, ProjectLinks } from "@/components/crm/record-parts";
import { ActivityList, Timeline, nameFinder } from "@/components/crm/sections";

export const metadata: Metadata = { title: "Delivery · CRM" };

export default async function DeliveryRecordPage(props: PageProps<"/crm/delivery/[id]">) {
  const user = await requireCrm();
  const { id } = await props.params;
  const [d, people] = await Promise.all([getDelivery(id), getCrmPeople()]);
  const { delivery, account, opportunity } = d;
  const nameOf = nameFinder(people);
  const tz = user.timezone;
  const label = `${account.name}${delivery.engagement_type ? ` – ${delivery.engagement_type}` : ""}`;
  const record = { type: "delivery" as const, id: delivery.id, label, path: `/crm/delivery/${delivery.id}` };
  const canDelete = user.role === "admin" || delivery.owner_id === user.id || delivery.created_by === user.id;
  const at = DELIVERY_STAGES.indexOf(delivery.stage);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted-foreground">
        <Link href="/crm/delivery" className="hover:underline">
          Delivery
        </Link>{" "}
        / {account.name}
      </nav>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
            {account.name} <Badge>{delivery.stage}</Badge>
            {isStaleDelivery(delivery) && <StaleBadge days={daysSince(delivery.updated_at)} />}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {delivery.engagement_type ?? "Engagement type not set"} · Owner: {nameOf(delivery.owner_id)}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <EditButton kind="delivery" id={delivery.id} />
          <DiscussButton record={record} suggested={[delivery.owner_id, opportunity?.owner_id ?? null]} existing={d.discussions} />
          {opportunity && <MessagePersonButton person={opportunity.owner_id} record={record} label="Message salesperson" />}
          {canDelete && <DeleteButton kind="delivery" id={delivery.id} label={label} then="/crm/delivery" />}
        </div>
      </div>

      <ol aria-label="Delivery stages" className="mb-4 flex flex-wrap gap-1.5">
        {DELIVERY_STAGES.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className={cn("rounded-full border px-3 py-1 text-xs", i === at ? "border-primary bg-primary/10 font-semibold" : i < at ? "border-border text-foreground" : "border-dashed border-border text-muted-foreground")}>
            {i < at ? "✓ " : ""}
            {s}
          </li>
        ))}
      </ol>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Delivery">
            <Details
              items={[
                ["Customer", <Link key="a" href={`/crm/accounts/${account.id}`} className="text-primary hover:underline">{account.name}</Link>],
                ["Won deal", opportunity ? <Link key="o" href={`/crm/opportunities/${opportunity.id}`} className="text-primary hover:underline">{opportunity.title || "The deal"} · {valueLabel(opportunity)}</Link> : null],
                ["Handoff complete", delivery.handoff_date ? fmtDate(delivery.handoff_date, tz) : <span className="text-amber-700 dark:text-amber-400">Not yet</span>],
                ["Kickoff call", delivery.kickoff_date ? fmtDate(delivery.kickoff_date, tz) : null],
                ["Retainer review", delivery.retainer_review_date ? fmtDate(delivery.retainer_review_date, tz) : null],
                ["Proposal template", delivery.proposal_template_ver],
                ["SOW template", delivery.sow_template_ver],
                ["Last updated", `${fmtDate(delivery.updated_at, tz)} (${daysSince(delivery.updated_at)} days ago)`],
              ]}
            />
            {delivery.notes && <p className="mt-4 border-t border-border pt-3 text-sm whitespace-pre-line">{delivery.notes}</p>}
          </Card>

          {isHardware(delivery.engagement_type) && (
            <Card title="Hardware">
              <Details
                items={[
                  ["Distributor", delivery.distributor],
                  ["Order date", delivery.order_date ? fmtDate(delivery.order_date, tz) : null],
                  ["Confirmed lead time", delivery.confirmed_lead_time],
                  ["Installer", delivery.installer],
                  ["Install date", delivery.install_date ? fmtDate(delivery.install_date, tz) : null],
                  ["Warranty commissioned", delivery.warranty_commissioned],
                ]}
              />
            </Card>
          )}

          <Card title="Activities" action={<NewButton kind="activity" label="Add" variant="ghost" go={false} initial={{ delivery_id: delivery.id, account_id: account.id }} />}>
            <ActivityList rows={d.activities} people={people} tz={tz} />
          </Card>

          <Card title={`Issues (${d.issues.length})`} action={<NewButton kind="issue" label="Log" variant="ghost" go={false} initial={{ account_id: account.id, delivery_id: delivery.id, opportunity_id: delivery.opportunity_id ?? undefined, source: "Delivery-Phase" }} />}>
            {d.issues.length === 0 ? (
              <Empty>No issues.</Empty>
            ) : (
              <ul className="space-y-2">
                {d.issues.map((i) => (
                  <li key={i.id} className="text-sm">
                    <OpenIssue id={i.id} className="font-medium">
                      {i.description.length > 100 ? `${i.description.slice(0, 100)}…` : i.description}
                    </OpenIssue>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <SeverityBadge severity={i.severity} /> {i.status} · {fmtDate(i.logged_on, tz)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Projects">
            <ProjectLinks table="crm_delivery_projects" recordId={delivery.id} linked={d.projects} canCreate={{ name: label }} />
          </Card>
          {opportunity && (
            <Card title="From the sale">
              <p className="text-sm">
                <StageBadge stage={opportunity.stage} /> sold by {nameOf(opportunity.owner_id)}
              </p>
              {opportunity.notes && <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">{opportunity.notes}</p>}
            </Card>
          )}
          <Card title="Timeline">
            <Timeline rows={d.history} people={people} tz={tz} />
          </Card>
        </div>
      </div>
    </>
  );
}
