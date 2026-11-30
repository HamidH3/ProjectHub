import type { Metadata } from "next";
import Link from "next/link";
import { getCrmPeople, listAccounts, requireCrm } from "@/lib/crm/data";
import { ACCOUNT_STATUSES, VERTICALS } from "@/lib/crm/options";
import { money } from "@/lib/crm/values";
import { Empty, PageHeader, Pager, StatusBadge, fmtDate, tableClass, tdClass, thClass } from "@/components/crm/ui";
import { Filters, NewButton } from "@/components/crm/controls";

export const metadata: Metadata = { title: "Accounts · CRM" };

export default async function AccountsPage(props: PageProps<"/crm/accounts">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const [list, people] = await Promise.all([listAccounts(params), getCrmPeople()]);
  const who = (id: string | null) => people.find((p) => p.id === id)?.name ?? "—";
  const filtered = Object.keys(params).some((k) => k !== "page" && k !== "sort");

  return (
    <>
      <PageHeader title="Accounts" description="Every company Corvit works with or is pursuing." actions={<NewButton kind="account" label="New account" />} />
      <Filters
        search="Search name, email or website"
        selects={[
          { name: "status", label: "Status", options: ACCOUNT_STATUSES, all: "Any status" },
          { name: "vertical", label: "Vertical", options: VERTICALS, all: "Any vertical" },
          { name: "owner", label: "Owner", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Any owner" },
          { name: "sort", label: "Sort", options: [{ value: "recent", label: "Latest interaction" }, { value: "updated", label: "Recently changed" }, { value: "created", label: "Newest" }], all: "Name A–Z" },
        ]}
        toggles={[{ name: "archived", label: "Archived" }]}
      />
      {list.rows.length === 0 ? (
        <Empty>{filtered ? "No accounts match these filters." : "No accounts yet. Add one, or import the sales tracker from the overview page."}</Empty>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Company</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Vertical</th>
                <th className={thClass}>Owner</th>
                <th className={`${thClass} text-right`}>Open deals</th>
                <th className={`${thClass} text-right`}>Open value</th>
                <th className={thClass}>Last interaction</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((a) => (
                <tr key={a.id} className="hover:bg-accent/40">
                  <td className={tdClass}>
                    <Link href={`/crm/accounts/${a.id}`} className="font-medium hover:underline">
                      {a.name}
                    </Link>
                    {a.archived_at && <span className="ml-2 text-xs text-muted-foreground">(archived)</span>}
                  </td>
                  <td className={tdClass}>
                    <StatusBadge status={a.status} />
                  </td>
                  <td className={tdClass}>{a.vertical ?? "—"}</td>
                  <td className={tdClass}>{who(a.owner_id)}</td>
                  <td className={`${tdClass} text-right tabular-nums`}>{a.openDeals}</td>
                  <td className={`${tdClass} text-right tabular-nums`}>{a.openDeals ? money(a.openValue, true) : "—"}</td>
                  <td className={tdClass}>{fmtDate(a.last_interaction_at, user.timezone)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base="/crm/accounts" params={params} page={list.page} pages={list.pages} total={list.total} />
    </>
  );
}
