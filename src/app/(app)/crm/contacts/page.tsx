import type { Metadata } from "next";
import Link from "next/link";
import { getAccountNames, getCrmPeople, listContacts, requireCrm } from "@/lib/crm/data";
import { Badge, Empty, PageHeader, Pager, fmtDate, tableClass, tdClass, thClass } from "@/components/crm/ui";
import { Filters, NewButton } from "@/components/crm/controls";

export const metadata: Metadata = { title: "Contacts · CRM" };

export default async function ContactsPage(props: PageProps<"/crm/contacts">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const [list, people, accounts] = await Promise.all([listContacts(params), getCrmPeople(), getAccountNames()]);
  const filtered = Object.keys(params).some((k) => k !== "page" && k !== "sort");

  return (
    <>
      <PageHeader title="Contacts" description="People at the companies in the CRM." actions={<NewButton kind="contact" label="New contact" />} />
      <Filters
        search="Search name, email, phone or title"
        selects={[
          { name: "account", label: "Account", options: accounts.map((a) => ({ value: a.id, label: a.name })), all: "Any account" },
          { name: "owner", label: "Owner", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Any owner" },
          { name: "sort", label: "Sort", options: [{ value: "recent", label: "Latest interaction" }, { value: "created", label: "Newest" }], all: "Surname A–Z" },
        ]}
        toggles={[{ name: "dm", label: "Decision-makers" }]}
      />
      {list.rows.length === 0 ? (
        <Empty>{filtered ? "No contacts match these filters." : "No contacts yet."}</Empty>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Name</th>
                <th className={thClass}>Company</th>
                <th className={thClass}>Job title</th>
                <th className={thClass}>Email</th>
                <th className={thClass}>Phone</th>
                <th className={thClass}>Last interaction</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((c) => (
                <tr key={c.id} className="hover:bg-accent/40">
                  <td className={tdClass}>
                    <Link href={`/crm/contacts/${c.id}`} className="font-medium hover:underline">
                      {`${c.first_name} ${c.last_name}`.trim()}
                    </Link>
                    {c.decision_maker && <Badge className="ml-2 bg-primary/10 text-primary">DM</Badge>}
                  </td>
                  <td className={tdClass}>
                    {c.account_id ? (
                      <Link href={`/crm/accounts/${c.account_id}`} className="hover:underline">
                        {c.accountName}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={tdClass}>{c.job_title ?? "—"}</td>
                  <td className={tdClass}>{c.email ? <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> : "—"}</td>
                  <td className={tdClass}>{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="hover:underline">{c.phone}</a> : "—"}</td>
                  <td className={tdClass}>{fmtDate(c.last_interaction_at, user.timezone)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base="/crm/contacts" params={params} page={list.page} pages={list.pages} total={list.total} />
    </>
  );
}
