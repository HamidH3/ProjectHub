// Turning the CRM's history rows into plain sentences ("Stage: Proposal Sent → Negotiation").

const LABELS: Record<string, string> = {
  name: "Name", status: "Status", vertical: "Vertical", owner_id: "Owner", website: "Website", email: "Email", phone: "Phone",
  address: "Address", notes: "Notes", archived_at: "Archived", first_name: "First name", last_name: "Last name", job_title: "Job title",
  role: "Role", decision_maker: "Decision-maker", account_id: "Account", title: "Title", source: "Source", wedge_fit: "Wedge fit",
  qualification: "Qualification", stage: "Stage", one_off_value: "One-off value", recurring_value: "Recurring value",
  recurring_period: "Recurring every", recurring_term_months: "Term (months)", value_note: "Value as written", entered_on: "Entered pipeline",
  expected_close_date: "Estimated close", next_action: "Next action", next_action_date: "Next action date", close_reason: "Close reason",
  description: "Description", type: "Type", assigned_to: "Assigned to", contact_id: "Contact", opportunity_id: "Deal", delivery_id: "Delivery",
  issue_id: "Issue", due_date: "Due date", due_time: "Due time", engagement_type: "Engagement type", handoff_date: "Handoff complete",
  kickoff_date: "Kickoff call", retainer_review_date: "Retainer review", proposal_template_ver: "Proposal template", sow_template_ver: "SOW template",
  distributor: "Distributor", order_date: "Order date", confirmed_lead_time: "Lead time", installer: "Installer", install_date: "Install date",
  warranty_commissioned: "Warranty commissioned", severity: "Severity", resolution_notes: "Resolution notes", resolved_on: "Resolved on",
  logged_on: "Logged on", project_id: "Project", created_by: "Added by",
};
const PEOPLE = new Set(["owner_id", "assigned_to", "created_by"]);
const SKIP = new Set(["id", "created_by"]);
const LONG = new Set(["notes", "description", "resolution_notes", "address"]);

export type Change = { field: string; label: string; from: string; to: string };

function show(field: string, v: unknown, nameOf: (id: string) => string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (PEOPLE.has(field)) return nameOf(String(v));
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (field === "archived_at") return "archived";
  if (/_id$/.test(field)) return "changed";
  if (/(_value)$/.test(field)) return `£${Number(v).toLocaleString("en-GB")}`;
  const t = String(v);
  return LONG.has(field) ? (t.length > 60 ? `${t.slice(0, 60)}…` : t) : t;
}

export function describeChanges(changes: unknown, nameOf: (id: string) => string): Change[] {
  if (!changes || typeof changes !== "object") return [];
  return Object.entries(changes as Record<string, [unknown, unknown]>)
    .filter(([k]) => !SKIP.has(k))
    .map(([k, pair]) => ({
      field: k,
      label: LABELS[k] ?? k.replace(/_/g, " "),
      from: show(k, Array.isArray(pair) ? pair[0] : null, nameOf),
      to: show(k, Array.isArray(pair) ? pair[1] : null, nameOf),
    }));
}

const NOUNS: Record<string, string> = { account: "account", contact: "contact", opportunity: "deal", activity: "activity", delivery: "delivery", issue: "issue" };

export function historyTitle(row: { entity_type: string; action: string; label: string | null }): string {
  const noun = NOUNS[row.entity_type] ?? row.entity_type;
  const what = row.label ? `${noun} “${row.label}”` : noun;
  switch (row.action) {
    case "created":
      return `Added ${what}`;
    case "updated":
      return `Changed ${what}`;
    case "deleted":
      return `Deleted ${what}`;
    case "erased":
      return "A contact's details were erased";
    default:
      return `${row.action} ${what}`;
  }
}
