import type { Metadata } from "next";
import Link from "next/link";
import { getAccount, getCrmPeople, requireCrm } from "@/lib/crm/data";
import { daysSince, isClosed, isStaleDeal, isStaleDelivery } from "@/lib/crm/options";
import { money, valueLabel } from "@/lib/crm/values";
import { Badge, Card, Details, Empty, SeverityBadge, StaleBadge, StageBadge, StatusBadge, fmtDate } from "@/components/crm/ui";
import { DeleteButton, EditButton, NewButton } from "@/components/crm/controls";
import { ArchiveButton, DiscussButton, EmailButton, LinkEmailButton, OpenIssue, ProjectLinks } from "@/components/crm/record-parts";
import { ActivityList, EmailList, MeetingList, Timeline, nameFinder } from "@/components/crm/sections";

export const metadata: Metadata = { title: "Account · CRM" };

export default async function AccountPage(props: PageProps<"/crm/accounts/[id]">) {
  const user = await requireCrm();
  const { id } = await props.params;
  const [a, people] = await Promise.all([getAccount(id), getCrmPeople()]);
  const { account } = a;
  const nameOf = nameFinder(people);
  const tz = user.timezone;
  const open = a.opportunities.filter((o) => !isClosed(o.stage));
  const won = a.opportunities.filter((o) => o.stage === "Closed Won");
  const record = { type: "account" as const, id: account.id, label: account.name, path: `/crm/accounts/${account.id}` };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted-foreground">
        <Link href="/crm/accounts" className="hover:underline">
          Accounts
        </Link>{" "}
        / {account.name}
      </nav>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
            {account.name} <StatusBadge status={account.status} />
            {account.archived_at && <Badge>Archived</Badge>}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Owner: {nameOf(account.owner_id)}
            {account.vertical ? ` · ${account.vertical}` : ""}
            {account.last_interaction_at ? ` · Last interaction ${fmtDate(account.last_interaction_at, tz)}` : ""}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <EditButton kind="account" id={account.id} />
          <DiscussButton record={record} suggested={[account.owner_id, ...open.map((o) => o.owner_id)]} existing={a.discussions} />
          <EmailButton to={account.email} subject={account.name} />
          <ArchiveButton id={account.id} archived={!!account.archived_at} />
          {user.role === "admin" && <DeleteButton kind="account" id={account.id} label={account.name} then="/crm/accounts" />}
        </div>
      </div>

      <section aria-label="Summary" className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Mini label="Open deals" value={String(open.length)} />
        <Mini label="Open value" value={money(open.reduce((s, o) => s + Number(o.est_value ?? 0), 0), true)} />
        <Mini label="Won" value={money(won.reduce((s, o) => s + Number(o.est_value ?? 0), 0), true)} />
        <Mini label="Open issues" value={String(a.issues.filter((i) => i.status !== "Resolved").length)} />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <Details
              items={[
                ["Website", account.website ? <a href={/^https?:\/\//.test(account.website) ? account.website : `https://${account.website}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{account.website}</a> : null],
                ["Email", account.email],
                ["Phone", account.phone],
                ["Vertical", account.vertical],
                ["Address", account.address ? <span className="whitespace-pre-line">{account.address}</span> : null],
                ["Added", fmtDate(account.created_at, tz)],
              ]}
            />
            {account.notes && <p className="mt-4 border-t border-border pt-3 text-sm whitespace-pre-line">{account.notes}</p>}
          </Card>

          <Card title={`Contacts (${a.contacts.length})`} action={<NewButton kind="contact" label="Add" variant="ghost" go={false} initial={{ account_id: account.id }} />}>
            {a.contacts.length === 0 ? (
              <Empty>No contacts yet.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {a.contacts.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm">
                    <Link href={`/crm/contacts/${c.id}`} className="font-medium hover:underline">
                      {`${c.first_name} ${c.last_name}`.trim()}
                    </Link>
                    {c.decision_maker && <Badge className="bg-primary/10 text-primary">Decision-maker</Badge>}
                    <span className="text-muted-foreground">{[c.job_title, c.role].filter(Boolean).join(" · ")}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{[c.email, c.phone].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={`Opportunities (${a.opportunities.length})`} action={<NewButton kind="opportunity" label="Add" variant="ghost" go={false} initial={{ account_id: account.id, vertical: account.vertical ?? undefined }} />}>
            {a.opportunities.length === 0 ? (
              <Empty>No deals yet.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {a.opportunities.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                    <Link href={`/crm/opportunities/${o.id}`} className="font-medium hover:underline">
                      {o.title || "Untitled deal"}
                    </Link>
                    <StageBadge stage={o.stage} />
                    {isStaleDeal(o) && <StaleBadge days={daysSince(o.updated_at)} />}
                    <span className="ml-auto tabular-nums">{valueLabel(o)}</span>
                    <span className="w-full text-xs text-muted-foreground">
                      {nameOf(o.owner_id)}
                      {o.next_action ? ` · Next: ${o.next_action}${o.next_action_date ? ` (${fmtDate(o.next_action_date, tz)})` : ""}` : !isClosed(o.stage) ? " · No next action" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title={`Delivery (${a.deliveries.length})`}>
              {a.deliveries.length === 0 ? (
                <Empty>Nothing in delivery.</Empty>
              ) : (
                <ul className="space-y-2">
                  {a.deliveries.map((d) => (
                    <li key={d.id} className="text-sm">
                      <Link href={`/crm/delivery/${d.id}`} className="font-medium hover:underline">
                        {d.engagement_type ?? "Delivery"}
                      </Link>{" "}
                      <Badge>{d.stage}</Badge> {isStaleDelivery(d) && <StaleBadge days={daysSince(d.updated_at)} />}
                      <p className="text-xs text-muted-foreground">{nameOf(d.owner_id)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={`Issues (${a.issues.length})`} action={<NewButton kind="issue" label="Log" variant="ghost" go={false} initial={{ account_id: account.id }} />}>
              {a.issues.length === 0 ? (
                <Empty>No issues logged.</Empty>
              ) : (
                <ul className="space-y-2">
                  {a.issues.map((i) => (
                    <li key={i.id} className="text-sm">
                      <OpenIssue id={i.id} className="font-medium">
                        {i.description.length > 80 ? `${i.description.slice(0, 80)}…` : i.description}
                      </OpenIssue>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <SeverityBadge severity={i.severity} /> {i.status} · {fmtDate(i.logged_on, tz)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Activities" action={<NewButton kind="activity" label="Add" variant="ghost" go={false} initial={{ account_id: account.id }} />}>
            <ActivityList rows={a.activities} people={people} tz={tz} empty="No calls, meetings or tasks recorded." />
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Projects">
            <ProjectLinks table="crm_account_projects" recordId={account.id} linked={a.projects} canCreate={{ name: account.name }} />
          </Card>
          <Card title="Your upcoming meetings">
            <MeetingList rows={a.meetings} tz={tz} />
          </Card>
          <Card title="Emails" action={<LinkEmailButton link={{ account_id: account.id }} />}>
            <EmailList rows={a.emails} tz={tz} />
          </Card>
          <Card title="Timeline">
            <Timeline rows={a.history} people={people} tz={tz} showEntity />
          </Card>
        </div>
      </div>
    </>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}
