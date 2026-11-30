import type { Metadata } from "next";
import Link from "next/link";
import { getContact, getCrmPeople, requireCrm } from "@/lib/crm/data";
import { valueLabel } from "@/lib/crm/values";
import { Badge, Card, Details, Empty, StageBadge, StatusBadge, fmtDate } from "@/components/crm/ui";
import { DeleteButton, EditButton, NewButton } from "@/components/crm/controls";
import { EmailButton, LinkEmailButton } from "@/components/crm/record-parts";
import { ActivityList, EmailList, Timeline, nameFinder } from "@/components/crm/sections";

export const metadata: Metadata = { title: "Contact · CRM" };

export default async function ContactPage(props: PageProps<"/crm/contacts/[id]">) {
  const user = await requireCrm();
  const { id } = await props.params;
  const [c, people] = await Promise.all([getContact(id), getCrmPeople()]);
  const { contact } = c;
  const name = `${contact.first_name} ${contact.last_name}`.trim();
  const nameOf = nameFinder(people);
  const tz = user.timezone;
  const canDelete = user.role === "admin" || contact.owner_id === user.id || contact.created_by === user.id;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-xs text-muted-foreground">
        <Link href="/crm/contacts" className="hover:underline">
          Contacts
        </Link>{" "}
        / {name}
      </nav>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
            {name} {contact.decision_maker && <Badge className="bg-primary/10 text-primary">Decision-maker</Badge>}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[contact.job_title, contact.role].filter(Boolean).join(" · ")}
            {c.account && (
              <>
                {contact.job_title || contact.role ? " at " : ""}
                <Link href={`/crm/accounts/${c.account.id}`} className="text-foreground hover:underline">
                  {c.account.name}
                </Link>{" "}
                <StatusBadge status={c.account.status} />
              </>
            )}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <EditButton kind="contact" id={contact.id} />
          <EmailButton to={contact.email} subject={c.account?.name ?? ""} />
          {canDelete && <DeleteButton kind="contact" id={contact.id} label={name} then="/crm/contacts" />}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Details">
            <Details
              items={[
                ["Email", contact.email ? <a href={`mailto:${contact.email}`} className="text-primary hover:underline">{contact.email}</a> : null],
                ["Phone", contact.phone ? <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="text-primary hover:underline">{contact.phone}</a> : null],
                ["Job title", contact.job_title],
                ["Role", contact.role],
                ["Owner", nameOf(contact.owner_id)],
                ["Last interaction", contact.last_interaction_at ? fmtDate(contact.last_interaction_at, tz) : null],
              ]}
            />
            {contact.notes && <p className="mt-4 border-t border-border pt-3 text-sm whitespace-pre-line">{contact.notes}</p>}
          </Card>
          <Card title={`Deals (${c.opportunities.length})`}>
            {c.opportunities.length === 0 ? (
              <Empty>Not on any deal yet. Add them from a deal&apos;s edit form.</Empty>
            ) : (
              <ul className="divide-y divide-border">
                {c.opportunities.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <Link href={`/crm/opportunities/${o.id}`} className="font-medium hover:underline">
                      {o.title || "Untitled deal"}
                    </Link>
                    <StageBadge stage={o.stage} />
                    {o.primary && <Badge>Primary contact</Badge>}
                    <span className="ml-auto tabular-nums">{valueLabel(o)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Activities" action={<NewButton kind="activity" label="Add" variant="ghost" go={false} initial={{ contact_id: contact.id, account_id: contact.account_id ?? undefined }} />}>
            <ActivityList rows={c.activities} people={people} tz={tz} />
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Emails" action={<LinkEmailButton link={{ contact_id: contact.id, account_id: contact.account_id }} />}>
            <EmailList rows={c.emails} tz={tz} />
          </Card>
          <Card title="Timeline">
            <Timeline rows={c.history} people={people} tz={tz} />
          </Card>
          <p className="text-xs text-muted-foreground">
            Personal data. Deleting this contact erases their name and details from the CRM&apos;s history too (UK GDPR right to erasure).
          </p>
        </div>
      </div>
    </>
  );
}
