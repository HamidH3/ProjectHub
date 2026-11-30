import type { Metadata } from "next";
import Link from "next/link";
import { getCrmPeople, getOpportunity, requireCrm } from "@/lib/crm/data";
import { PERIOD_LABEL, daysSince, isClosed, isStaleDeal, isStaleDelivery, type Period } from "@/lib/crm/options";
import { money, valueLabel } from "@/lib/crm/values";
import { Badge, Card, Details, Empty, SeverityBadge, StaleBadge, StageBadge, fmtDate } from "@/components/crm/ui";
import { DeleteButton, EditButton, NewButton } from "@/components/crm/controls";
import { DiscussButton, EmailButton, LinkEmailButton, MessagePersonButton, OpenIssue, ProjectLinks } from "@/components/crm/record-parts";
import { ActivityList, EmailList, Timeline, nameFinder } from "@/components/crm/sections";
import { SetUpDelivery } from "@/components/crm/set-up-delivery";

export const metadata: Metadata = { title: "Deal · CRM" };

export default async function OpportunityPage(props: PageProps<"/crm/opportunities/[id]">) {
  const user = await requireCrm();
  const { id } = await props.params;
  const [o, people] = await Promise.all([getOpportunity(id), getCrmPeople()]);
  const { opportunity: deal, account } = o;
  const nameOf = nameFinder(people);
  const tz = user.timezone;
  const label = deal.title ? `${account.name} – ${deal.title}` : account.name;
  const primary = o.contacts.find((c) => c.primary);
  const canDelete = user.role === "admin" || deal.owner_id === user.id || deal.created_by === user.id;
  const record = { type: "opportunity" as const, id: deal.id, label, path: `/crm/opportunities/${deal.id}` };
  const recurring = deal.recurring_value !== null ? `${money(Number(deal.recurring_value))} ${PERIOD_LABEL[(deal.recurring_period ?? "month") as Period]}` : null;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted-foreground">
        <Link href="/crm/opportunities" className="hover:underline">
          Leads &amp; opportunities
        </Link>{" "}
        / {label}
      </nav>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
            {deal.title || "Deal"} <StageBadge stage={deal.stage} />
            {isStaleDeal(deal) && <StaleBadge days={daysSince(deal.updated_at)} />}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <Link href={`/crm/accounts/${account.id}`} className="text-foreground hover:underline">
              {account.name}
            </Link>{" "}
            · Owner: {nameOf(deal.owner_id)} · <span className="font-medium text-foreground tabular-nums">{valueLabel(deal)}</span>
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <EditButton kind="opportunity" id={deal.id} />
          <DiscussButton record={record} suggested={[deal.owner_id, account.owner_id]} existing={o.discussions} />
          <MessagePersonButton person={deal.owner_id} record={record} label="Message owner" />
          <EmailButton to={primary?.email ?? account.email} subject={label} />
          {canDelete && <DeleteButton kind="opportunity" id={deal.id} label={label} then="/crm/opportunities" />}
        </div>
      </div>

      {!isClosed(deal.stage) && !deal.next_action && (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          This deal has no next action. Edit it to add one, so it doesn&apos;t go quiet.
        </p>
      )}
      {deal.stage === "Closed Won" && !o.delivery && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
          Won, but not in delivery yet.
          <SetUpDelivery opportunityId={deal.id} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Deal">
            <Details
              items={[
                ["One-off value", deal.one_off_value !== null ? money(Number(deal.one_off_value)) : null],
                ["Recurring value", recurring ? `${recurring}${deal.recurring_term_months ? ` for ${deal.recurring_term_months} months` : ""}` : null],
                ["Estimated total", money(Number(deal.est_value ?? 0))],
                ["Value as written in the tracker", deal.value_note],
                ["Source", deal.source],
                ["Vertical", deal.vertical],
                ["Wedge fit", deal.wedge_fit],
                ["Qualification", deal.qualification],
                ["Entered pipeline", fmtDate(deal.entered_on, tz)],
                ["Estimated close", deal.expected_close_date ? fmtDate(deal.expected_close_date, tz) : null],
                ["Next action", deal.next_action ? `${deal.next_action}${deal.next_action_date ? ` · ${fmtDate(deal.next_action_date, tz)}` : ""}` : null],
                ["Last updated", `${fmtDate(deal.updated_at, tz)} (${daysSince(deal.updated_at)} days ago)`],
                ...(deal.stage === "Closed Lost" ? ([["Close reason", deal.close_reason]] as [string, React.ReactNode][]) : []),
                ...(deal.closed_at ? ([["Closed", fmtDate(deal.closed_at, tz)]] as [string, React.ReactNode][]) : []),
              ]}
            />
            {deal.notes && <p className="mt-4 border-t border-border pt-3 text-sm whitespace-pre-line">{deal.notes}</p>}
          </Card>

          <Card title={`Contacts (${o.contacts.length})`}>
            {o.contacts.length === 0 ? (
              <Empty>No contact on this deal. Edit the deal to pick the main contact.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {o.contacts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <Link href={`/crm/contacts/${c.id}`} className="font-medium hover:underline">
                      {`${c.first_name} ${c.last_name}`.trim()}
                    </Link>
                    {c.primary && <Badge className="bg-primary/10 text-primary">Primary</Badge>}
                    <span className="text-muted-foreground">{c.job_title}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Activities" action={<NewButton kind="activity" label="Add" variant="ghost" go={false} initial={{ opportunity_id: deal.id, account_id: account.id, contact_id: primary?.id }} />}>
            <ActivityList rows={o.activities} people={people} tz={tz} />
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Delivery">
              {o.delivery ? (
                <div className="text-sm">
                  <Link href={`/crm/delivery/${o.delivery.id}`} className="font-medium hover:underline">
                    {o.delivery.engagement_type ?? "Delivery"}
                  </Link>{" "}
                  <Badge>{o.delivery.stage}</Badge> {isStaleDelivery(o.delivery) && <StaleBadge days={daysSince(o.delivery.updated_at)} />}
                  <p className="text-xs text-muted-foreground">Owner: {nameOf(o.delivery.owner_id)}</p>
                </div>
              ) : (
                <Empty>{deal.stage === "Closed Won" ? "Not set up yet." : "Set up once the deal is won."}</Empty>
              )}
            </Card>
            <Card title={`Issues (${o.issues.length})`} action={<NewButton kind="issue" label="Log" variant="ghost" go={false} initial={{ account_id: account.id, opportunity_id: deal.id }} />}>
              {o.issues.length === 0 ? (
                <Empty>No issues.</Empty>
              ) : (
                <ul className="space-y-2">
                  {o.issues.map((i) => (
                    <li key={i.id} className="text-sm">
                      <OpenIssue id={i.id} className="font-medium">
                        {i.description.length > 80 ? `${i.description.slice(0, 80)}…` : i.description}
                      </OpenIssue>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <SeverityBadge severity={i.severity} /> {i.status}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <Card title="Projects">
            <ProjectLinks table="crm_opportunity_projects" recordId={deal.id} linked={o.projects} canCreate={{ name: label }} />
          </Card>
          <Card title="Emails" action={<LinkEmailButton link={{ opportunity_id: deal.id, account_id: account.id }} />}>
            <EmailList rows={o.emails} tz={tz} />
          </Card>
          <Card title="Timeline">
            <Timeline rows={o.history} people={people} tz={tz} />
          </Card>
        </div>
      </div>
    </>
  );
}
