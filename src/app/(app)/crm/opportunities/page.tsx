import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";
import { getAccountNames, getBoard, getCrmPeople, listOpportunities, requireCrm } from "@/lib/crm/data";
import { QUALIFICATIONS, SOURCES, STAGES, VERTICALS, WEDGE_FITS, daysSince, isClosed, isStaleDeal } from "@/lib/crm/options";
import { valueLabel } from "@/lib/crm/values";
import { Empty, PageHeader, Pager, StaleBadge, StageBadge, fmtDate, hrefWith, tableClass, tdClass, thClass } from "@/components/crm/ui";
import { Filters, NewButton } from "@/components/crm/controls";
import { PipelineBoard } from "@/components/crm/pipeline-board";

export const metadata: Metadata = { title: "Leads & opportunities · CRM" };

export default async function OpportunitiesPage(props: PageProps<"/crm/opportunities">) {
  const user = await requireCrm();
  const params = await props.searchParams;
  const list = params.view === "list";
  const [people, accounts] = await Promise.all([getCrmPeople(), getAccountNames()]);
  const who = (id: string | null) => people.find((p) => p.id === id)?.name ?? "—";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: user.timezone }).format(new Date());

  const views = (
    <div role="group" aria-label="View" className="inline-flex rounded-md border border-border p-0.5">
      {[
        { v: null, label: "Board", Icon: LayoutGrid },
        { v: "list", label: "List", Icon: List },
      ].map(({ v, label, Icon }) => {
        const on = (v === "list") === list;
        return (
          <Link key={label} href={hrefWith("/crm/opportunities", params, { view: v, sort: null, page: null, open: null })} aria-current={on ? "page" : undefined} className={cn("inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-sm", on ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}>
            <Icon className="size-4" /> {label}
          </Link>
        );
      })}
    </div>
  );

  const filters = (
    <Filters
      search="Search deals or companies"
      selects={[
        { name: "owner", label: "Owner", options: people.map((p) => ({ value: p.id, label: p.name })), all: "Any owner" },
        { name: "account", label: "Account", options: accounts.map((a) => ({ value: a.id, label: a.name })), all: "Any account" },
        ...(list ? [{ name: "stage", label: "Stage", options: STAGES, all: "Any stage" }] : []),
        { name: "source", label: "Source", options: SOURCES, all: "Any source" },
        { name: "vertical", label: "Vertical", options: VERTICALS, all: "Any vertical" },
        { name: "wedge_fit", label: "Wedge fit", options: WEDGE_FITS, all: "Any wedge fit" },
        { name: "qualification", label: "Qualification", options: QUALIFICATIONS, all: "Any qualification" },
        ...(list ? [{ name: "sort", label: "Sort", options: [{ value: "value", label: "Highest value" }, { value: "next", label: "Next action date" }, { value: "entered", label: "Newest in pipeline" }, { value: "stale", label: "Least recently updated" }], all: "Recently updated" }] : []),
      ]}
      toggles={[...(list ? [{ name: "open", label: "Open only" }] : []), { name: "stale", label: "Stale (14+ days)" }]}
    />
  );

  if (!list) {
    const deals = await getBoard(params);
    return (
      <>
        <PageHeader title="Leads & opportunities" description="Drag a deal to change its stage. Closed columns show the last 90 days." actions={<>{views}<NewButton kind="opportunity" label="New deal" /></>} />
        {filters}
        <PipelineBoard deals={deals.map((d) => ({ ...d, one_off_value: d.one_off_value === null ? null : Number(d.one_off_value), recurring_value: d.recurring_value === null ? null : Number(d.recurring_value), est_value: d.est_value === null ? null : Number(d.est_value) }))} today={today} />
      </>
    );
  }

  const page = await listOpportunities(params);
  return (
    <>
      <PageHeader title="Leads & opportunities" actions={<>{views}<NewButton kind="opportunity" label="New deal" /></>} />
      {filters}
      {page.rows.length === 0 ? (
        <Empty>No deals match these filters.</Empty>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className={`${tableClass} min-w-[900px]`}>
            <thead>
              <tr>
                <th className={thClass}>Company / deal</th>
                <th className={thClass}>Stage</th>
                <th className={thClass}>Owner</th>
                <th className={`${thClass} text-right`}>Value</th>
                <th className={thClass}>Next action</th>
                <th className={thClass}>Est. close</th>
                <th className={thClass}>Source</th>
                <th className={thClass}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((o) => {
                const overdue = !isClosed(o.stage) && !!o.next_action_date && o.next_action_date < today;
                return (
                  <tr key={o.id} className="hover:bg-accent/40">
                    <td className={tdClass}>
                      <Link href={`/crm/opportunities/${o.id}`} className="font-medium hover:underline">
                        {o.accountName}
                      </Link>
                      {o.title && <p className="text-xs text-muted-foreground">{o.title}</p>}
                    </td>
                    <td className={tdClass}>
                      <div className="flex flex-wrap gap-1">
                        <StageBadge stage={o.stage} />
                        {isStaleDeal(o) && <StaleBadge days={daysSince(o.updated_at)} />}
                      </div>
                      {o.stage === "Closed Lost" && o.close_reason && <p className="mt-0.5 text-xs text-muted-foreground">{o.close_reason}</p>}
                    </td>
                    <td className={tdClass}>{who(o.owner_id)}</td>
                    <td className={`${tdClass} text-right tabular-nums`}>{valueLabel(o)}</td>
                    <td className={tdClass}>
                      {o.next_action ? (
                        <>
                          {o.next_action}
                          {o.next_action_date && <p className={cn("text-xs", overdue ? "font-medium text-red-700 dark:text-red-400" : "text-muted-foreground")}>{fmtDate(o.next_action_date, user.timezone)}</p>}
                        </>
                      ) : isClosed(o.stage) ? (
                        "—"
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400">None set</span>
                      )}
                    </td>
                    <td className={tdClass}>{fmtDate(o.expected_close_date, user.timezone)}</td>
                    <td className={tdClass}>{o.source ?? "—"}</td>
                    <td className={tdClass}>{fmtDate(o.updated_at, user.timezone)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager base="/crm/opportunities" params={params} page={page.page} pages={page.pages} total={page.total} />
    </>
  );
}
