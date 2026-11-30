import type { Metadata } from "next";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { getAccountNames, getCrmPeople, getIssueHistory, listIssues, requireCrm } from "@/lib/crm/data";
import { ISSUE_SOURCES, ISSUE_STATUSES, SEVERITIES } from "@/lib/crm/options";
import { Card, Details, Empty, PageHeader, Pager, SeverityBadge, fmtDate, hrefWith, tableClass, tdClass, thClass } from "@/components/crm/ui";
import { DeleteButton, EditButton, Filters, NewButton } from "@/components/crm/controls";
import { DiscussButton } from "@/components/crm/record-parts";
import { Timeline, nameFinder } from "@/components/crm/sections";

export const metadata: Metadata = { title: "Issues · CRM" };

export default async function IssuesPage(props: PageProps<"/crm/issues">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const [list, people, accounts] = await Promise.all([listIssues(params), getCrmPeople(), getAccountNames()]);
  const nameOf = nameFinder(people);
  const tz = user.timezone;
  const openId = typeof params.open === "string" && /^[0-9a-f-]{36}$/i.test(params.open) ? params.open : null;

  // The issue picked from the list (or a link): its details and history.
  let picked = null;
  if (openId) {
    const supabase = await createClient();
    const { data: issue } = await supabase.from("crm_issues").select("*").eq("id", openId).maybeSingle();
    if (issue) {
      const [{ data: account }, history, { data: chats }] = await Promise.all([
        supabase.from("crm_accounts").select("id, name").eq("id", issue.account_id).maybeSingle(),
        getIssueHistory(openId),
        supabase.from("crm_discussions").select("id, conversation_id").eq("issue_id", openId),
      ]);
      picked = { issue, account, history, discussions: (chats ?? []).map((c) => ({ ...c, title: "Discussion" })) };
    }
  }

  return (
    <>
      <PageHeader title="Issues" description="Customer and delivery issues, most serious first." actions={<NewButton kind="issue" label="Log an issue" go={false} />} />

      {picked && (
        <Card
          className={cn("mb-5", picked.issue.severity === "Critical" && "border-red-500/60", picked.issue.severity === "High" && "border-orange-500/50")}
          title={
            <span className="flex items-center gap-2">
              <SeverityBadge severity={picked.issue.severity} /> Issue at {picked.account?.name ?? "—"}
            </span>
          }
          action={
            <>
              <EditButton kind="issue" id={picked.issue.id} />
              <DiscussButton record={{ type: "issue", id: picked.issue.id, label: picked.account?.name ?? "issue", path: `/crm/issues?open=${picked.issue.id}` }} suggested={[picked.issue.assigned_to, picked.issue.created_by]} existing={picked.discussions} />
              {(user.role === "admin" || picked.issue.created_by === user.id) && <DeleteButton kind="issue" id={picked.issue.id} label="this issue" then="/crm/issues" />}
              <Link href={hrefWith("/crm/issues", params, { open: null })} aria-label="Close" className="ml-1 rounded p-1 text-muted-foreground hover:bg-accent">
                <X className="size-4" />
              </Link>
            </>
          }
        >
          <p className="mb-4 text-sm whitespace-pre-line">{picked.issue.description}</p>
          <Details
            items={[
              ["Status", picked.issue.status],
              ["Source", picked.issue.source],
              ["Assigned to", nameOf(picked.issue.assigned_to)],
              ["Logged", fmtDate(picked.issue.logged_on, tz)],
              ["Account", picked.account ? <Link href={`/crm/accounts/${picked.account.id}`} className="text-primary hover:underline">{picked.account.name}</Link> : null],
              ["Deal", picked.issue.opportunity_id ? <Link href={`/crm/opportunities/${picked.issue.opportunity_id}`} className="text-primary hover:underline">Open the deal</Link> : null],
              ["Resolved on", picked.issue.resolved_on ? fmtDate(picked.issue.resolved_on, tz) : null],
              ["Resolution notes", picked.issue.resolution_notes ? <span className="whitespace-pre-line">{picked.issue.resolution_notes}</span> : null],
            ]}
          />
          <h3 className="mt-5 mb-2 text-sm font-semibold">History</h3>
          <Timeline rows={picked.history} people={people} tz={tz} />
        </Card>
      )}

      <Filters
        search="Search descriptions"
        selects={[
          { name: "status", label: "Status", options: [...ISSUE_STATUSES, { value: "all", label: "All statuses" }], all: "Unresolved" },
          { name: "severity", label: "Severity", options: [{ value: "serious", label: "Critical + High" }, ...SEVERITIES], all: "Any severity" },
          { name: "source", label: "Source", options: ISSUE_SOURCES, all: "Any source" },
          { name: "account", label: "Account", options: accounts.map((a) => ({ value: a.id, label: a.name })), all: "Any account" },
          { name: "who", label: "Assigned to", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Anyone" },
        ]}
      />
      {list.rows.length === 0 ? (
        <Empty>No issues match.</Empty>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Severity</th>
                <th className={thClass}>Issue</th>
                <th className={thClass}>Account</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Assigned to</th>
                <th className={thClass}>Logged</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((i) => (
                <tr key={i.id} className={cn("hover:bg-accent/40", i.status !== "Resolved" && i.severity === "Critical" && "bg-red-500/10", i.status !== "Resolved" && i.severity === "High" && "bg-orange-500/5", openId === i.id && "outline-2 outline-primary")}>
                  <td className={tdClass}>
                    <SeverityBadge severity={i.severity} />
                  </td>
                  <td className={`${tdClass} max-w-md`}>
                    <Link href={hrefWith("/crm/issues", params, { open: i.id, page: String(list.page) })} scroll={false} className="font-medium hover:underline">
                      {i.description.length > 120 ? `${i.description.slice(0, 120)}…` : i.description}
                    </Link>
                    {i.source && <p className="text-xs text-muted-foreground">{i.source}</p>}
                  </td>
                  <td className={tdClass}>
                    <Link href={`/crm/accounts/${i.account_id}`} className="hover:underline">
                      {i.accountName}
                    </Link>
                  </td>
                  <td className={tdClass}>{i.status}</td>
                  <td className={tdClass}>{nameOf(i.assigned_to)}</td>
                  <td className={tdClass}>{fmtDate(i.logged_on, tz)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base="/crm/issues" params={params} page={list.page} pages={list.pages} total={list.total} />
    </>
  );
}
