import "server-only";

// The CRM through the Claude connector. Offered only to admins and to people an admin has given
// both "CRM" and "CRM in Claude" (People page). The database enforces the same rule
// (private.crm_user(), migration 28): without the switch, a connector token can't read or change
// a single CRM row, whatever is asked here.
//
// Every tool runs as the signed-in person through their own token, so the CRM's normal rules
// apply (who may own a deal, one delivery per won deal, history, notifications).
// Deliberately left out: deleting anything, importing, changing who can use the CRM.
import { addDays, type Day } from "@/lib/days";
import { personName } from "@/lib/schedule";
import {
  ACCOUNT_STATUSES,
  ACTIVITY_STATUSES,
  ACTIVITY_TYPES,
  CLOSE_REASONS,
  DELIVERY_STAGES,
  ENGAGEMENT_TYPES,
  ISSUE_SOURCES,
  ISSUE_STATUSES,
  QUALIFICATIONS,
  SEVERITIES,
  SOURCES,
  STAGES,
  STAGE_NUMBER,
  VERTICALS,
  WEDGE_FITS,
  daysSince,
  isClosed,
  isHardware,
  isStaleDeal,
  isStaleDelivery,
  type Stage,
} from "@/lib/crm/options";
import { money, parseDealValue, valueLabel } from "@/lib/crm/values";
import { parseDay, parseTime, pickByName } from "@/lib/mcp/words";
import { appendNote, cleanText, isUuid, likeText, matchOption, matchStage } from "@/lib/mcp/crm-words";
import type { ToolDefinition, ToolResult } from "@/lib/mcp/protocol";
import type { ToolContext } from "@/lib/mcp/tools";

type Args = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const fail = (text: string): ToolResult => ({ text, isError: true });
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const LIMIT = 50;

// ---------------------------------------------------------------- the list

const s = (description: string) => ({ type: "string", description });
const opt = (options: readonly string[], description: string) => ({ type: "string", description: `${description} One of: ${options.join(", ")}.` });
const account = s("The company: its name (or part of it) or id.");
const deal = s("The deal: its id, or the company and/or deal title (e.g. 'Northwind FG-40F renewal').");
const person = s("'me', 'nobody', or the name of someone who can use the CRM.");
const day = s("A date: YYYY-MM-DD, today, tomorrow or a weekday.");
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object" as const, properties, required, additionalProperties: false });

export const CRM_TOOLS: ToolDefinition[] = [
  {
    name: "crm_overview",
    title: "CRM overview",
    description: "The sales pipeline at a glance: open deals and value by stage, and what needs attention (stale deals, deals with no next action, overdue activities, serious open issues, stale deliveries).",
    inputSchema: obj({ owner: { ...person, description: "Optional: only this person's deals and activities ('me' or a name)." } }),
    annotations: { title: "CRM overview", ...read },
  },
  {
    name: "crm_find",
    title: "Find in the CRM",
    description: "Finds companies (accounts), contacts and deals by name, email or deal title. Use it to get ids before reading or changing a record.",
    inputSchema: obj({ query: s("Words to look for.") }, ["query"]),
    annotations: { title: "Find in the CRM", ...read },
  },
  {
    name: "crm_get_account",
    title: "Read an account",
    description: "Everything about one company: details, contacts, deals, delivery, issues, open activities and recent history.",
    inputSchema: obj({ account }, ["account"]),
    annotations: { title: "Read an account", ...read },
  },
  {
    name: "crm_list_deals",
    title: "List deals",
    description: "Deals (leads and opportunities), filtered by stage, owner, company, wedge fit or staleness. Open deals by default.",
    inputSchema: obj({
      stage: opt(STAGES, "Only this stage (or 'open', 'won', 'lost', 'all')."),
      owner: { ...person, description: "Only this person's deals." },
      account: { ...account, description: "Only this company's deals." },
      wedge_fit: opt(WEDGE_FITS, "Only this wedge fit."),
      stale: { type: "boolean", description: "Only deals not updated for 14+ days." },
    }),
    annotations: { title: "List deals", ...read },
  },
  {
    name: "crm_get_deal",
    title: "Read a deal",
    description: "One deal in full: values, stage, next action, contacts, delivery, issues, activities and its history.",
    inputSchema: obj({ deal }, ["deal"]),
    annotations: { title: "Read a deal", ...read },
  },
  {
    name: "crm_list_activities",
    title: "List CRM activities",
    description: "Calls, meetings, emails, follow-ups and tasks. Default: your open ones.",
    inputSchema: obj({
      which: { type: "string", enum: ["open", "overdue", "today", "upcoming", "completed"], description: "Default: open." },
      for: { ...person, description: "Whose: 'me' (default), 'everyone', or a name." },
      account: { ...account, description: "Only this company's." },
    }),
    annotations: { title: "List CRM activities", ...read },
  },
  {
    name: "crm_list_issues",
    title: "List issues",
    description: "Customer and delivery issues, most serious first. Default: unresolved.",
    inputSchema: obj({
      status: { type: "string", enum: ["unresolved", "Open", "In Progress", "Resolved", "all"], description: "Default: unresolved." },
      severity: opt(SEVERITIES, "Only this severity."),
      account: { ...account, description: "Only this company's." },
    }),
    annotations: { title: "List issues", ...read },
  },
  {
    name: "crm_list_deliveries",
    title: "List deliveries",
    description: "Won work being delivered. Default: not complete.",
    inputSchema: obj({
      stage: opt(DELIVERY_STAGES, "Only this stage (or 'all')."),
      stale: { type: "boolean", description: "Only deliveries not updated for 21+ days." },
      account: { ...account, description: "Only this company's." },
    }),
    annotations: { title: "List deliveries", ...read },
  },
  {
    name: "crm_add_account",
    title: "Add an account",
    description: "Adds a company. If a similar company already exists it stops and says so; add it anyway only if the user confirms (allow_similar: true).",
    inputSchema: obj(
      {
        name: s("Company name."),
        status: opt(ACCOUNT_STATUSES, "Default: Prospect."),
        vertical: opt(VERTICALS, "Optional."),
        website: s("Optional."),
        email: s("Optional general email."),
        phone: s("Optional."),
        address: s("Optional."),
        owner: { ...person, description: "Account owner. Default: me." },
        notes: s("Optional."),
        allow_similar: { type: "boolean", description: "true only after the user confirmed it's a different company." },
      },
      ["name"],
    ),
    annotations: { title: "Add an account", ...write },
  },
  {
    name: "crm_add_contact",
    title: "Add a contact",
    description: "Adds a person at a company.",
    inputSchema: obj(
      {
        account,
        first_name: s("First name."),
        last_name: s("Last name."),
        job_title: s("Optional."),
        role: s("Optional role in the organisation, e.g. Owner, Practice Manager."),
        email: s("Optional."),
        phone: s("Optional."),
        decision_maker: { type: "boolean", description: "Optional." },
        notes: s("Optional."),
      },
      ["account", "first_name"],
    ),
    annotations: { title: "Add a contact", ...write },
  },
  {
    name: "crm_add_deal",
    title: "Add a deal",
    description: "Adds a lead or opportunity for a company. Value can be written naturally, e.g. '£2,500 one-off + £250/month'.",
    inputSchema: obj(
      {
        account,
        title: s("What the deal is, e.g. 'FG-40F renewal'."),
        stage: opt(STAGES, "Default: Lead Sourced."),
        value: s("Optional, e.g. '£4,000', '£250/month', '£2,500 + £250/month'."),
        source: opt(SOURCES, "Optional."),
        vertical: opt(VERTICALS, "Optional (default: the company's)."),
        wedge_fit: opt(WEDGE_FITS, "Optional."),
        qualification: opt(QUALIFICATIONS, "Optional."),
        owner: { ...person, description: "Sales owner. Default: me." },
        contact: s("Optional main contact's name (at that company)."),
        next_action: s("Optional next step."),
        next_action_date: day,
        expected_close_date: day,
        notes: s("Optional."),
      },
      ["account", "title"],
    ),
    annotations: { title: "Add a deal", ...write },
  },
  {
    name: "crm_update_deal",
    title: "Update a deal",
    description: "Moves a deal to another stage or changes its value, owner, next action, dates or details. Closed Lost needs a close_reason. Notes are added to, never replaced.",
    inputSchema: obj(
      {
        deal,
        stage: opt(STAGES, "New stage."),
        close_reason: opt(CLOSE_REASONS, "Needed when moving to Closed Lost."),
        title: s("New title."),
        value: s("New value, e.g. '£3,000 + £300/month'."),
        source: opt(SOURCES, "New source."),
        wedge_fit: opt(WEDGE_FITS, "New wedge fit."),
        qualification: opt(QUALIFICATIONS, "New qualification."),
        owner: { ...person, description: "New owner." },
        next_action: s("New next step ('none' to clear)."),
        next_action_date: day,
        expected_close_date: day,
        add_note: s("A line to add to the deal's notes."),
      },
      ["deal"],
    ),
    annotations: { title: "Update a deal", ...write },
  },
  {
    name: "crm_add_activity",
    title: "Add a CRM activity",
    description: "Logs a call, meeting, email or follow-up, or sets a task, on a company, deal or contact. Use done: true to log something that already happened.",
    inputSchema: obj(
      {
        title: s("What it is, e.g. 'Call Kay about the renewal'."),
        type: opt(ACTIVITY_TYPES, "Default: Task."),
        account: { ...account, description: "The company (or give a deal)." },
        deal: { ...deal, description: "Optional deal it's about." },
        contact: s("Optional contact's name at that company."),
        for: { ...person, description: "Who does it. Default: me." },
        due: day,
        time: s("Optional time, e.g. 14:30."),
        details: s("Optional details or what was said."),
        done: { type: "boolean", description: "true if it has already happened." },
      },
      ["title"],
    ),
    annotations: { title: "Add a CRM activity", ...write },
  },
  {
    name: "crm_update_activity",
    title: "Update a CRM activity",
    description: "Marks an activity done (or not done, or cancelled), or changes its due date, who does it or details. Find it by id or title.",
    inputSchema: obj(
      {
        activity: s("Its id, or its title (or part of it)."),
        status: opt(ACTIVITY_STATUSES, "New status."),
        due: day,
        for: { ...person, description: "New person." },
        add_details: s("A line to add to its details."),
      },
      ["activity"],
    ),
    annotations: { title: "Update a CRM activity", ...write },
  },
  {
    name: "crm_add_issue",
    title: "Log an issue",
    description: "Logs a customer or delivery issue. Critical and High issues notify the person it's routed to.",
    inputSchema: obj(
      {
        account,
        description: s("What's wrong."),
        severity: opt(SEVERITIES, "Default: Medium."),
        source: opt(ISSUE_SOURCES, "Optional."),
        routed_to: { ...person, description: "Who should handle it. Optional." },
        deal: { ...deal, description: "Optional deal it relates to." },
      },
      ["account", "description"],
    ),
    annotations: { title: "Log an issue", ...write },
  },
  {
    name: "crm_update_issue",
    title: "Update an issue",
    description: "Changes an issue's status, severity or who it's routed to, or adds resolution notes. Find it by id, or by company plus words from its description.",
    inputSchema: obj(
      {
        issue: s("Its id, or words from its description."),
        account: { ...account, description: "Optional: the company, to find it by description." },
        status: opt(ISSUE_STATUSES, "New status."),
        severity: opt(SEVERITIES, "New severity."),
        routed_to: { ...person, description: "New person." },
        resolution_notes: s("A line to add to the resolution notes."),
      },
      ["issue"],
    ),
    annotations: { title: "Update an issue", ...write },
  },
  {
    name: "crm_add_delivery",
    title: "Set up delivery",
    description: "Sets up the delivery record for a won deal (one per deal).",
    inputSchema: obj(
      {
        deal: { ...deal, description: "The won deal." },
        engagement_type: opt(ENGAGEMENT_TYPES, "Default: the deal's wedge fit."),
        owner: { ...person, description: "Delivery owner. Default: me." },
        handoff_date: day,
        kickoff_date: day,
        notes: s("Optional."),
      },
      ["deal"],
    ),
    annotations: { title: "Set up delivery", ...write },
  },
  {
    name: "crm_update_delivery",
    title: "Update a delivery",
    description: "Changes a delivery's stage, owner, dates (handoff, kickoff, retainer review, order, install) or notes. Find it by id or company.",
    inputSchema: obj(
      {
        delivery: s("Its id, or the company's name."),
        stage: opt(DELIVERY_STAGES, "New stage."),
        owner: { ...person, description: "New owner." },
        handoff_date: day,
        kickoff_date: day,
        retainer_review_date: day,
        order_date: { ...day, description: "Hardware order date." },
        install_date: { ...day, description: "Hardware install date." },
        add_note: s("A line to add to its notes."),
      },
      ["delivery"],
    ),
    annotations: { title: "Update a delivery", ...write },
  },
];

export const CRM_TOOL_NAMES = new Set(CRM_TOOLS.map((t) => t.name));

// ---------------------------------------------------------------- helpers

type Person = { id: string; name: string };
type Crm = ToolContext & { people: Person[] };

async function withPeople(ctx: ToolContext): Promise<Crm> {
  const { data, error } = await ctx.supabase.from("profiles").select("id, full_name, username, role, can_use_crm");
  if (error) throw new Error("Couldn't load people.");
  const people = data.filter((p) => p.role === "admin" || p.can_use_crm).map((p) => ({ id: p.id, name: personName(p) }));
  return { ...ctx, people };
}

const who = (c: Crm, id: string | null | undefined) => (!id ? "nobody" : id === c.me.id ? "you" : (c.people.find((p) => p.id === id)?.name ?? "a former user"));

/** 'me' / 'nobody' / a name → a CRM user (or null). undefined when not given. */
function findPerson(c: Crm, value: unknown): { id: string | null } | { error: string } | undefined {
  const q = str(value);
  if (q === undefined) return undefined;
  const l = q.toLowerCase();
  if (["me", "myself", "i", "you"].includes(l)) return { id: c.me.id };
  if (["nobody", "none", "no one", "noone", "unassigned"].includes(l)) return { id: null };
  const found = pickByName(c.people, q, "person who can use the CRM");
  return "error" in found ? found : { id: found.item.id };
}

/** A date argument: undefined when not given, null when cleared ('none'), or an error. */
function dateArg(c: Crm, value: unknown, label: string): { day: Day | null } | { error: string } | undefined {
  const q = str(value);
  if (q === undefined) return undefined;
  if (["none", "no date", "clear"].includes(q.toLowerCase())) return { day: null };
  const d = parseDay(q, c.today);
  return d ? { day: d } : { error: `Couldn't read the ${label} "${q}". Use YYYY-MM-DD, today, tomorrow or a weekday.` };
}

function optionArg<T extends string>(value: unknown, options: readonly T[], what: string): { value: T } | { error: string } | undefined {
  return str(value) === undefined ? undefined : matchOption(value, options, what);
}

type AccountRow = { id: string; name: string; status: string; vertical: string | null; archived_at: string | null };

async function findAccount(c: Crm, value: unknown): Promise<{ item: AccountRow } | { error: string }> {
  const q = str(value);
  if (!q) return { error: "Say which company." };
  const cols = "id, name, status, vertical, archived_at";
  const res = isUuid(q)
    ? await c.supabase.from("crm_accounts").select(cols).eq("id", q)
    : await c.supabase.from("crm_accounts").select(cols).ilike("name", likeText(q)).order("archived_at", { nullsFirst: true }).limit(25);
  if (res.error) throw new Error(res.error.message);
  if (!res.data.length) return { error: `No company in the CRM matches "${q}". Use crm_find, or crm_add_account to add it.` };
  return pickByName(res.data, q, "company");
}

type DealRow = {
  id: string;
  title: string | null;
  stage: Stage;
  account_id: string;
  owner_id: string | null;
  wedge_fit: string | null;
  vertical: string | null;
  notes: string | null;
  one_off_value: number | null;
  recurring_value: number | null;
  recurring_period: "month" | "quarter" | "year" | null;
  recurring_term_months: number | null;
  est_value: number | null;
  next_action: string | null;
  next_action_date: string | null;
  expected_close_date: string | null;
  close_reason: string | null;
  updated_at: string;
  crm_accounts: { name: string } | null;
};
const DEAL_COLS =
  "id, title, stage, account_id, owner_id, wedge_fit, vertical, notes, one_off_value, recurring_value, recurring_period, recurring_term_months, est_value, next_action, next_action_date, expected_close_date, close_reason, updated_at, crm_accounts(name)";
const dealName = (d: DealRow) => [d.crm_accounts?.name, d.title].filter(Boolean).join(" – ") || "Untitled deal";

async function findDeal(c: Crm, value: unknown): Promise<{ item: DealRow } | { error: string }> {
  const q = str(value);
  if (!q) return { error: "Say which deal." };
  if (isUuid(q)) {
    const { data } = await c.supabase.from("crm_opportunities").select(DEAL_COLS).eq("id", q).maybeSingle();
    return data ? { item: data as unknown as DealRow } : { error: `No deal with id ${q}.` };
  }
  const { data, error } = await c.supabase.from("crm_opportunities").select(DEAL_COLS).order("updated_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  const rows = (data as unknown as DealRow[]).map((d) => ({ ...d, name: dealName(d) }));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = rows.filter((d) => words.every((w) => d.name.toLowerCase().includes(w)));
  if (hits.length === 1) return { item: hits[0] };
  const open = hits.filter((d) => !isClosed(d.stage));
  if (open.length === 1) return { item: open[0] };
  if (hits.length > 1) return { error: `More than one deal matches "${q}": ${hits.slice(0, 10).map((d) => `${d.name} (${d.stage}, id ${d.id})`).join("; ")}. Which one?` };
  return { error: `No deal matches "${q}". Use crm_list_deals or crm_find.` };
}

async function findContact(c: Crm, accountId: string, value: unknown): Promise<{ id: string } | { error: string } | undefined> {
  const q = str(value);
  if (q === undefined) return undefined;
  const { data, error } = await c.supabase.from("crm_contacts").select("id, first_name, last_name").eq("account_id", accountId);
  if (error) throw new Error(error.message);
  const found = pickByName(data.map((x) => ({ id: x.id, name: `${x.first_name} ${x.last_name}`.trim() })), q, "contact at that company");
  return "error" in found ? found : { id: found.item.id };
}

function dealLine(c: Crm, d: DealRow) {
  const bits = [
    `${STAGE_NUMBER[d.stage]}. ${d.stage}`,
    valueLabel(d),
    `owner ${who(c, d.owner_id)}`,
    !isClosed(d.stage) ? (d.next_action ? `next: ${d.next_action}${d.next_action_date ? ` (${d.next_action_date})` : ""}` : "NO next action") : d.stage === "Closed Lost" && d.close_reason ? `lost: ${d.close_reason}` : null,
    isStaleDeal(d) ? `STALE ${daysSince(d.updated_at)} days` : null,
  ].filter(Boolean);
  return `- ${dealName(d)} · ${bits.join(" · ")} · id ${d.id}`;
}

function problem(e: { message: string; code?: string } | null, fallback: string): string {
  if (!e) return fallback;
  if (e.code === "42501" || /row-level security|permission/i.test(e.message)) return "ProjectHub didn't allow that (you may not be able to use the CRM through Claude). Ask an admin.";
  if (e.code === "23505") return "That already exists (a won deal has only one delivery record).";
  if (e.code === "P0001" || e.code === "23514" || e.code === "23503") return e.message.replace(/^.*?: /, "");
  return fallback;
}

/** Collects the changes from optional arguments, stopping at the first one that can't be read. */
class Changes {
  values: Record<string, unknown> = {};
  error: string | null = null;
  take<T>(field: string, r: { value: T } | { day: Day | null } | { id: string | null } | { error: string } | undefined) {
    if (!r || this.error) return;
    if ("error" in r) this.error = r.error;
    else this.values[field] = "value" in r ? r.value : "day" in r ? r.day : r.id;
  }
  get empty() {
    return Object.keys(this.values).length === 0;
  }
}

// ---------------------------------------------------------------- the tools

export async function callCrmTool(name: string, args: Args, ctx: ToolContext): Promise<ToolResult> {
  const c = await withPeople(ctx);
  const { supabase, today } = c;

  switch (name) {
    case "crm_overview": {
      const owner = findPerson(c, args.owner);
      if (owner && "error" in owner) return fail(owner.error);
      let dq = supabase.from("crm_opportunities").select(DEAL_COLS).not("stage", "in", '("Closed Won","Closed Lost")').limit(2000);
      let aq = supabase.from("crm_activities").select("id, title, due_date, assigned_to, account_id").eq("status", "Pending").lt("due_date", today).limit(200);
      if (owner) {
        dq = owner.id ? dq.eq("owner_id", owner.id) : dq.is("owner_id", null);
        aq = owner.id ? aq.eq("assigned_to", owner.id) : aq.is("assigned_to", null);
      }
      const [deals, overdue, issues, deliveries, won] = await Promise.all([
        dq,
        aq,
        supabase.from("crm_issues").select("id, description, severity, status, crm_accounts(name)").neq("status", "Resolved").in("severity", ["Critical", "High"]).limit(50),
        supabase.from("crm_deliveries").select("id, stage, updated_at, crm_accounts(name)").neq("stage", "Complete").limit(500),
        supabase.from("crm_opportunities").select("id").eq("stage", "Closed Won").gte("closed_at", addDays(today, -90)),
      ]);
      for (const r of [deals, overdue, issues, deliveries, won]) if (r.error) return fail(problem(r.error, "Couldn't read the CRM."));
      const open = deals.data as unknown as DealRow[];
      const lines = [`Open pipeline${owner ? ` for ${who(c, owner.id)}` : ""}: ${open.length} deals, ${money(open.reduce((t, d) => t + Number(d.est_value ?? 0), 0), true)} (estimated, recurring counted over the term).`, "", "By stage:"];
      for (const st of STAGES.filter((x) => !isClosed(x))) {
        const here = open.filter((d) => d.stage === st);
        lines.push(`- ${STAGE_NUMBER[st]}. ${st}: ${here.length} · ${money(here.reduce((t, d) => t + Number(d.est_value ?? 0), 0), true)}`);
      }
      lines.push(`Won in the last 90 days: ${won.data!.length}.`);
      const stale = open.filter((d) => isStaleDeal(d));
      const noNext = open.filter((d) => !d.next_action);
      const staleDel = (deliveries.data as unknown as { id: string; stage: string; updated_at: string; crm_accounts: { name: string } | null }[]).filter((d) => isStaleDelivery(d as never));
      lines.push("", "Needs attention:");
      lines.push(`- Stale deals (14+ days): ${stale.length ? stale.map((d) => `${dealName(d)} (${daysSince(d.updated_at)} days)`).join("; ") : "none"}`);
      lines.push(`- Deals with no next action: ${noNext.length ? noNext.map(dealName).join("; ") : "none"}`);
      lines.push(`- Overdue activities: ${overdue.data!.length ? overdue.data!.map((a) => `${a.title} (due ${a.due_date}, ${who(c, a.assigned_to)})`).join("; ") : "none"}`);
      const serious = issues.data as unknown as { severity: string; description: string; crm_accounts: { name: string } | null }[];
      lines.push(`- Serious open issues: ${serious.length ? serious.map((i) => `${i.severity} at ${i.crm_accounts?.name}: ${i.description.slice(0, 80)}`).join("; ") : "none"}`);
      lines.push(`- Stale deliveries (21+ days): ${staleDel.length ? staleDel.map((d) => d.crm_accounts?.name).join("; ") : "none"}`);
      return { text: lines.join("\n"), data: { open_deals: open.length, stale_deals: stale.length, no_next_action: noNext.length, overdue_activities: overdue.data!.length, serious_issues: serious.length, stale_deliveries: staleDel.length } };
    }

    case "crm_find": {
      const q = str(args.query);
      if (!q || q.length < 2) return fail("Give at least two letters to look for.");
      const like = likeText(q);
      const [acc, first, last, email, title] = await Promise.all([
        supabase.from("crm_accounts").select("id, name, status, archived_at").ilike("name", like).limit(10),
        supabase.from("crm_contacts").select("id, first_name, last_name, job_title, email, crm_accounts(name)").ilike("first_name", like).limit(10),
        supabase.from("crm_contacts").select("id, first_name, last_name, job_title, email, crm_accounts(name)").ilike("last_name", like).limit(10),
        supabase.from("crm_contacts").select("id, first_name, last_name, job_title, email, crm_accounts(name)").ilike("email", like).limit(10),
        supabase.from("crm_opportunities").select(DEAL_COLS).ilike("title", like).limit(10),
      ]);
      for (const r of [acc, first, last, email, title]) if (r.error) return fail(problem(r.error, "Couldn't search the CRM."));
      type C = { id: string; first_name: string; last_name: string; job_title: string | null; email: string | null; crm_accounts: { name: string } | null };
      const contacts = [...new Map(([...first.data!, ...last.data!, ...email.data!] as unknown as C[]).map((x) => [x.id, x])).values()];
      // Deals of the companies found, as well as deals whose title matches.
      const accIds = acc.data!.map((a) => a.id);
      const more = accIds.length ? await supabase.from("crm_opportunities").select(DEAL_COLS).in("account_id", accIds).limit(25) : { data: [] };
      const deals = [...new Map(([...(title.data ?? []), ...(more.data ?? [])] as unknown as DealRow[]).map((d) => [d.id, d])).values()];
      if (!acc.data!.length && !contacts.length && !deals.length) return { text: `Nothing in the CRM matches "${q}".`, data: { accounts: [], contacts: [], deals: [] } };
      const lines: string[] = [];
      if (acc.data!.length) lines.push("Companies:", ...acc.data!.map((a) => `- ${a.name} · ${a.status}${a.archived_at ? " · archived" : ""} · id ${a.id}`));
      if (contacts.length) lines.push("Contacts:", ...contacts.map((x) => `- ${`${x.first_name} ${x.last_name}`.trim()}${x.job_title ? `, ${x.job_title}` : ""} at ${x.crm_accounts?.name ?? "no company"}${x.email ? ` · ${x.email}` : ""} · id ${x.id}`));
      if (deals.length) lines.push("Deals:", ...deals.map((d) => dealLine(c, d)));
      return { text: lines.join("\n"), data: { accounts: acc.data, contacts: contacts.map((x) => ({ id: x.id, name: `${x.first_name} ${x.last_name}`.trim(), company: x.crm_accounts?.name })), deals: deals.map((d) => ({ id: d.id, name: dealName(d), stage: d.stage })) } };
    }

    case "crm_get_account": {
      const found = await findAccount(c, args.account);
      if ("error" in found) return fail(found.error);
      const id = found.item.id;
      const [a, contacts, deals, deliveries, issues, acts, history] = await Promise.all([
        supabase.from("crm_accounts").select("*").eq("id", id).single(),
        supabase.from("crm_contacts").select("id, first_name, last_name, job_title, role, email, phone, decision_maker").eq("account_id", id).order("last_name"),
        supabase.from("crm_opportunities").select(DEAL_COLS).eq("account_id", id).order("updated_at", { ascending: false }),
        supabase.from("crm_deliveries").select("id, engagement_type, stage, owner_id, kickoff_date, retainer_review_date, updated_at").eq("account_id", id),
        supabase.from("crm_issues").select("id, severity, status, description, logged_on").eq("account_id", id).order("logged_on", { ascending: false }).limit(20),
        supabase.from("crm_activities").select("id, title, type, due_date, assigned_to").eq("account_id", id).eq("status", "Pending").order("due_date", { nullsFirst: false }).limit(20),
        supabase.from("crm_history").select("action, entity_type, label, created_at, actor_id").eq("account_id", id).order("created_at", { ascending: false }).limit(10),
      ]);
      if (a.error) return fail(problem(a.error, "Couldn't read that company."));
      const acc = a.data;
      const L = [
        `${acc.name} · ${acc.status}${acc.archived_at ? " · ARCHIVED" : ""} · owner ${who(c, acc.owner_id)} · id ${acc.id}`,
        [acc.vertical, acc.website, acc.email, acc.phone].filter(Boolean).join(" · ") || "No contact details.",
        acc.address ? `Address: ${acc.address}` : "",
        acc.notes ? `Notes: ${acc.notes}` : "",
        acc.last_interaction_at ? `Last interaction: ${acc.last_interaction_at.slice(0, 10)}` : "",
        "",
        `Contacts (${contacts.data?.length ?? 0}):`,
        ...(contacts.data ?? []).map((x) => `- ${`${x.first_name} ${x.last_name}`.trim()}${x.decision_maker ? " (decision-maker)" : ""}${x.job_title ? `, ${x.job_title}` : ""}${x.email ? ` · ${x.email}` : ""}${x.phone ? ` · ${x.phone}` : ""} · id ${x.id}`),
        `Deals (${deals.data?.length ?? 0}):`,
        ...((deals.data ?? []) as unknown as DealRow[]).map((d) => dealLine(c, d)),
        `Delivery (${deliveries.data?.length ?? 0}):`,
        ...(deliveries.data ?? []).map((d) => `- ${d.engagement_type ?? "Engagement not set"} · ${d.stage} · owner ${who(c, d.owner_id)}${isStaleDelivery(d as never) ? ` · STALE ${daysSince(d.updated_at)} days` : ""} · id ${d.id}`),
        `Issues (${issues.data?.length ?? 0}):`,
        ...(issues.data ?? []).map((i) => `- ${i.severity} · ${i.status} · ${i.logged_on}: ${i.description.slice(0, 150)} · id ${i.id}`),
        `Open activities (${acts.data?.length ?? 0}):`,
        ...(acts.data ?? []).map((x) => `- ${x.type}: ${x.title} · ${x.due_date ? `due ${x.due_date}` : "no date"} · ${who(c, x.assigned_to)} · id ${x.id}`),
        "Recent changes:",
        ...(history.data ?? []).map((h) => `- ${h.created_at.slice(0, 10)} ${who(c, h.actor_id)} ${h.action} ${h.entity_type}${h.label ? ` "${h.label}"` : ""}`),
      ].filter((x) => x !== "");
      return { text: L.join("\n"), data: { account: acc, contacts: contacts.data, deals: (deals.data as unknown as DealRow[])?.map((d) => ({ id: d.id, name: dealName(d), stage: d.stage, est_value: d.est_value })), deliveries: deliveries.data, issues: issues.data, activities: acts.data } };
    }

    case "crm_list_deals": {
      let q = supabase.from("crm_opportunities").select(DEAL_COLS).order("updated_at", { ascending: true }).limit(LIMIT);
      const stageText = str(args.stage)?.toLowerCase();
      if (!stageText || stageText === "open") q = q.not("stage", "in", '("Closed Won","Closed Lost")');
      else if (stageText === "won") q = q.eq("stage", "Closed Won");
      else if (stageText === "lost") q = q.eq("stage", "Closed Lost");
      else if (stageText !== "all") {
        const st = matchStage(args.stage);
        if ("error" in st) return fail(st.error);
        q = q.eq("stage", st.value);
      }
      const owner = findPerson(c, args.owner);
      if (owner && "error" in owner) return fail(owner.error);
      if (owner) q = owner.id ? q.eq("owner_id", owner.id) : q.is("owner_id", null);
      if (str(args.account)) {
        const a = await findAccount(c, args.account);
        if ("error" in a) return fail(a.error);
        q = q.eq("account_id", a.item.id);
      }
      const wedge = optionArg(args.wedge_fit, WEDGE_FITS, "wedge fit");
      if (wedge && "error" in wedge) return fail(wedge.error);
      if (wedge) q = q.eq("wedge_fit", wedge.value);
      if (args.stale === true) q = q.lt("updated_at", new Date(Date.now() - 14 * 86_400_000).toISOString()).not("stage", "in", '("Closed Won","Closed Lost")');
      const { data, error } = await q;
      if (error) return fail(problem(error, "Couldn't list deals."));
      const rows = data as unknown as DealRow[];
      if (!rows.length) return { text: "No deals match.", data: [] };
      return {
        text: `${rows.length}${rows.length === LIMIT ? "+" : ""} deals (least recently updated first):\n${rows.map((d) => dealLine(c, d)).join("\n")}`,
        data: rows.map((d) => ({ id: d.id, name: dealName(d), stage: d.stage, value: valueLabel(d), est_value: d.est_value, owner: who(c, d.owner_id), next_action: d.next_action, next_action_date: d.next_action_date, stale: isStaleDeal(d) })),
      };
    }

    case "crm_get_deal": {
      const found = await findDeal(c, args.deal);
      if ("error" in found) return fail(found.error);
      const d = found.item;
      const [full, contacts, delivery, issues, acts, history] = await Promise.all([
        supabase.from("crm_opportunities").select("*").eq("id", d.id).single(),
        supabase.from("crm_opportunity_contacts").select("is_primary, crm_contacts(id, first_name, last_name, job_title, email, phone)").eq("opportunity_id", d.id),
        supabase.from("crm_deliveries").select("id, engagement_type, stage, owner_id").eq("opportunity_id", d.id).maybeSingle(),
        supabase.from("crm_issues").select("id, severity, status, description").eq("opportunity_id", d.id),
        supabase.from("crm_activities").select("id, title, type, status, due_date, assigned_to").eq("opportunity_id", d.id).order("due_date", { nullsFirst: false }).limit(30),
        supabase.from("crm_history").select("action, changes, created_at, actor_id").eq("entity_type", "opportunity").eq("entity_id", d.id).order("created_at", { ascending: false }).limit(15),
      ]);
      if (full.error) return fail(problem(full.error, "Couldn't read that deal."));
      const f = full.data;
      type CC = { is_primary: boolean; crm_contacts: { id: string; first_name: string; last_name: string; job_title: string | null; email: string | null; phone: string | null } | null };
      const L = [
        `${dealName(d)} · ${STAGE_NUMBER[d.stage]}. ${d.stage} · id ${d.id}`,
        `Value: ${valueLabel(d)} (estimated total ${money(Number(d.est_value ?? 0))})${f.value_note ? ` · as written: "${f.value_note}"` : ""}`,
        `Owner: ${who(c, d.owner_id)} · Source: ${f.source ?? "—"} · Vertical: ${f.vertical ?? "—"} · Wedge fit: ${f.wedge_fit ?? "—"} · Qualification: ${f.qualification ?? "—"}`,
        `Entered pipeline ${f.entered_on} · expected close ${f.expected_close_date ?? "—"} · last updated ${f.updated_at.slice(0, 10)} (${daysSince(f.updated_at)} days ago)${isStaleDeal(d) ? " · STALE" : ""}`,
        !isClosed(d.stage) ? `Next action: ${d.next_action ? `${d.next_action}${d.next_action_date ? ` (${d.next_action_date})` : ""}` : "NONE SET"}` : `Closed ${f.closed_at?.slice(0, 10) ?? ""}${f.close_reason ? ` · reason: ${f.close_reason}` : ""}`,
        f.notes ? `Notes: ${f.notes}` : "",
        "Contacts:",
        ...((contacts.data ?? []) as unknown as CC[]).filter((x) => x.crm_contacts).map((x) => `- ${`${x.crm_contacts!.first_name} ${x.crm_contacts!.last_name}`.trim()}${x.is_primary ? " (main)" : ""}${x.crm_contacts!.job_title ? `, ${x.crm_contacts!.job_title}` : ""}${x.crm_contacts!.email ? ` · ${x.crm_contacts!.email}` : ""}`),
        delivery.data ? `Delivery: ${delivery.data.engagement_type ?? "—"} · ${delivery.data.stage} · owner ${who(c, delivery.data.owner_id)} · id ${delivery.data.id}` : d.stage === "Closed Won" ? "Delivery: NOT SET UP (crm_add_delivery)" : "",
        ...(issues.data ?? []).map((i) => `Issue: ${i.severity} · ${i.status}: ${i.description.slice(0, 150)} · id ${i.id}`),
        "Activities:",
        ...(acts.data ?? []).map((x) => `- [${x.status === "Completed" ? "x" : " "}] ${x.type}: ${x.title} · ${x.due_date ?? "no date"} · ${who(c, x.assigned_to)} · id ${x.id}`),
        "History:",
        ...(history.data ?? []).map((h) => `- ${h.created_at.slice(0, 10)} ${who(c, h.actor_id)} ${h.action}${h.changes && typeof h.changes === "object" ? `: ${Object.keys(h.changes as object).join(", ")}` : ""}`),
      ].filter((x) => x !== "");
      return { text: L.join("\n"), data: { deal: f, delivery: delivery.data, issues: issues.data, activities: acts.data } };
    }

    case "crm_list_activities": {
      const which = str(args.which) ?? "open";
      let q = supabase.from("crm_activities").select("id, title, type, status, due_date, due_time, assigned_to, completed_at, crm_accounts(name)").limit(LIMIT);
      const forText = str(args.for)?.toLowerCase();
      if (forText !== "everyone" && forText !== "all" && forText !== "team") {
        const p = findPerson(c, args.for ?? "me");
        if (p && "error" in p) return fail(p.error);
        if (p) q = p.id ? q.eq("assigned_to", p.id) : q.is("assigned_to", null);
      }
      if (str(args.account)) {
        const a = await findAccount(c, args.account);
        if ("error" in a) return fail(a.error);
        q = q.eq("account_id", a.item.id);
      }
      if (which === "completed") q = q.eq("status", "Completed").order("completed_at", { ascending: false });
      else {
        q = q.eq("status", "Pending").order("due_date", { nullsFirst: false });
        if (which === "overdue") q = q.lt("due_date", today);
        if (which === "today") q = q.eq("due_date", today);
        if (which === "upcoming") q = q.gte("due_date", today).lte("due_date", addDays(today, 14));
      }
      const { data, error } = await q;
      if (error) return fail(problem(error, "Couldn't list activities."));
      if (!data.length) return { text: "No activities match.", data: [] };
      type A = (typeof data)[number] & { crm_accounts: { name: string } | null };
      return {
        text: (data as A[]).map((a) => `- [${a.status === "Completed" ? "x" : " "}] ${a.type}: ${a.title} · ${a.crm_accounts?.name ?? "no company"} · ${a.status === "Completed" ? `done ${a.completed_at?.slice(0, 10)}` : a.due_date ? `${a.due_date < today ? "OVERDUE " : ""}due ${a.due_date}${a.due_time ? ` ${a.due_time.slice(0, 5)}` : ""}` : "no date"} · ${who(c, a.assigned_to)} · id ${a.id}`).join("\n"),
        data,
      };
    }

    case "crm_list_issues": {
      const status = str(args.status) ?? "unresolved";
      let q = supabase.from("crm_issues").select("id, severity, status, description, source, assigned_to, logged_on, crm_accounts(name)").order("logged_on", { ascending: false }).limit(200);
      if (status === "unresolved") q = q.neq("status", "Resolved");
      else if (status !== "all") {
        const st = matchOption(status, ISSUE_STATUSES, "status");
        if ("error" in st) return fail(st.error);
        q = q.eq("status", st.value);
      }
      const sev = optionArg(args.severity, SEVERITIES, "severity");
      if (sev && "error" in sev) return fail(sev.error);
      if (sev) q = q.eq("severity", sev.value);
      if (str(args.account)) {
        const a = await findAccount(c, args.account);
        if ("error" in a) return fail(a.error);
        q = q.eq("account_id", a.item.id);
      }
      const { data, error } = await q;
      if (error) return fail(problem(error, "Couldn't list issues."));
      const rows = (data as unknown as { id: string; severity: string; status: string; description: string; source: string | null; assigned_to: string | null; logged_on: string; crm_accounts: { name: string } | null }[]).sort((x, y) => SEVERITIES.indexOf(x.severity as never) - SEVERITIES.indexOf(y.severity as never)).slice(0, LIMIT);
      if (!rows.length) return { text: "No issues match.", data: [] };
      return { text: rows.map((i) => `- ${i.severity} · ${i.status} · ${i.crm_accounts?.name} · logged ${i.logged_on} · ${who(c, i.assigned_to)}: ${i.description.slice(0, 200)} · id ${i.id}`).join("\n"), data: rows };
    }

    case "crm_list_deliveries": {
      let q = supabase.from("crm_deliveries").select("id, engagement_type, stage, owner_id, handoff_date, kickoff_date, retainer_review_date, install_date, updated_at, crm_accounts(name)").order("updated_at").limit(LIMIT);
      const stageText = str(args.stage);
      if (!stageText) q = q.neq("stage", "Complete");
      else if (stageText.toLowerCase() !== "all") {
        const st = matchOption(stageText, DELIVERY_STAGES, "delivery stage");
        if ("error" in st) return fail(st.error);
        q = q.eq("stage", st.value);
      }
      if (args.stale === true) q = q.lt("updated_at", new Date(Date.now() - 21 * 86_400_000).toISOString()).neq("stage", "Complete");
      if (str(args.account)) {
        const a = await findAccount(c, args.account);
        if ("error" in a) return fail(a.error);
        q = q.eq("account_id", a.item.id);
      }
      const { data, error } = await q;
      if (error) return fail(problem(error, "Couldn't list deliveries."));
      if (!data.length) return { text: "No deliveries match.", data: [] };
      type D = (typeof data)[number] & { crm_accounts: { name: string } | null };
      return {
        text: (data as D[]).map((d) => `- ${d.crm_accounts?.name} · ${d.engagement_type ?? "engagement not set"} · ${d.stage} · owner ${who(c, d.owner_id)} · handoff ${d.handoff_date ?? "not done"}${d.kickoff_date ? ` · kickoff ${d.kickoff_date}` : ""}${d.retainer_review_date ? ` · review ${d.retainer_review_date}` : ""}${isStaleDelivery(d as never) ? ` · STALE ${daysSince(d.updated_at)} days` : ""} · id ${d.id}`).join("\n"),
        data,
      };
    }

    case "crm_add_account": {
      const name = cleanText(args.name, 200);
      if (!name) return fail("Give the company's name.");
      if (args.allow_similar !== true) {
        const { data: similar } = await supabase.rpc("crm_similar_accounts", { p_name: name });
        if (similar?.length) {
          return fail(`Similar companies are already in the CRM: ${similar.map((x) => `${x.name} (${x.status}${x.archived ? ", archived" : ""}, id ${x.id})`).join("; ")}. Use one of those, or ask the user and add it with allow_similar: true if it really is a different company.`);
        }
      }
      const ch = new Changes();
      ch.take("status", optionArg(args.status, ACCOUNT_STATUSES, "account status"));
      ch.take("vertical", optionArg(args.vertical, VERTICALS, "vertical"));
      ch.take("owner_id", findPerson(c, args.owner ?? "me"));
      if (ch.error) return fail(ch.error);
      const { data, error } = await supabase
        .from("crm_accounts")
        .insert({ name, website: cleanText(args.website, 300), email: cleanText(args.email, 320), phone: cleanText(args.phone, 50), address: cleanText(args.address, 1000), notes: cleanText(args.notes, 20000), ...ch.values } as never)
        .select("id, name, status")
        .single();
      if (error) return fail(problem(error, "Couldn't add the company."));
      return { text: `Added ${data.name} (${data.status}) to the CRM. Id ${data.id}.`, data };
    }

    case "crm_add_contact": {
      const a = await findAccount(c, args.account);
      if ("error" in a) return fail(a.error);
      const first = cleanText(args.first_name, 100) ?? "";
      const last = cleanText(args.last_name, 100) ?? "";
      if (!first && !last) return fail("Give the contact's name.");
      const email = cleanText(args.email, 320);
      const { data: same } = await supabase.from("crm_contacts").select("id, first_name, last_name, email").eq("account_id", a.item.id);
      const twin = same?.find((x) => (email && x.email?.toLowerCase() === email.toLowerCase()) || `${x.first_name} ${x.last_name}`.trim().toLowerCase() === `${first} ${last}`.trim().toLowerCase());
      if (twin) return fail(`${`${twin.first_name} ${twin.last_name}`.trim()} is already a contact at ${a.item.name} (id ${twin.id}).`);
      const { data, error } = await supabase
        .from("crm_contacts")
        .insert({ account_id: a.item.id, first_name: first, last_name: last, job_title: cleanText(args.job_title, 150), role: cleanText(args.role, 150), email, phone: cleanText(args.phone, 50), decision_maker: args.decision_maker === true, notes: cleanText(args.notes, 20000), owner_id: c.me.id })
        .select("id")
        .single();
      if (error) return fail(problem(error, "Couldn't add the contact."));
      return { text: `Added ${`${first} ${last}`.trim()} as a contact at ${a.item.name}. Id ${data.id}.`, data: { id: data.id } };
    }

    case "crm_add_deal": {
      const a = await findAccount(c, args.account);
      if ("error" in a) return fail(a.error);
      const ch = new Changes();
      ch.take("stage", str(args.stage) ? matchStage(args.stage) : undefined);
      ch.take("source", optionArg(args.source, SOURCES, "source"));
      ch.take("vertical", optionArg(args.vertical, VERTICALS, "vertical"));
      ch.take("wedge_fit", optionArg(args.wedge_fit, WEDGE_FITS, "wedge fit"));
      ch.take("qualification", optionArg(args.qualification, QUALIFICATIONS, "qualification"));
      ch.take("owner_id", findPerson(c, args.owner ?? "me"));
      ch.take("next_action_date", dateArg(c, args.next_action_date, "next action date"));
      ch.take("expected_close_date", dateArg(c, args.expected_close_date, "close date"));
      if (ch.error) return fail(ch.error);
      if (ch.values.stage === "Closed Lost") return fail("Add the deal first, then move it to Closed Lost with a close_reason.");
      const contact = a.item.id ? await findContact(c, a.item.id, args.contact) : undefined;
      if (contact && "error" in contact) return fail(contact.error);
      const v = str(args.value) ? parseDealValue(args.value) : null;
      if (v && v.one_off_value === null && v.recurring_value === null) return fail(`Couldn't read the value "${String(args.value)}". Write it like '£4,000', '£250/month' or '£2,500 + £250/month'.`);
      const { data, error } = await supabase
        .from("crm_opportunities")
        .insert({
          account_id: a.item.id,
          title: cleanText(args.title, 200),
          vertical: (ch.values.vertical as never) ?? (a.item.vertical as never),
          next_action: cleanText(args.next_action, 500),
          notes: cleanText(args.notes, 20000),
          ...(v ? { one_off_value: v.one_off_value, recurring_value: v.recurring_value, recurring_period: v.recurring_period, value_note: v.warning ? v.value_note : null } : {}),
          ...ch.values,
        } as never)
        .select(DEAL_COLS)
        .single();
      if (error) return fail(problem(error, "Couldn't add the deal."));
      const d = data as unknown as DealRow;
      if (contact) await supabase.from("crm_opportunity_contacts").insert({ opportunity_id: d.id, contact_id: contact.id, is_primary: true });
      return { text: `Added the deal ${dealName(d)} at ${d.stage}, ${valueLabel(d)}.${v?.warning ? ` Note: ${v.warning}.` : ""}${!d.next_action && !isClosed(d.stage) ? " It has no next action yet." : ""} Id ${d.id}.`, data: { id: d.id } };
    }

    case "crm_update_deal": {
      const found = await findDeal(c, args.deal);
      if ("error" in found) return fail(found.error);
      const d = found.item;
      const ch = new Changes();
      ch.take("stage", str(args.stage) ? matchStage(args.stage) : undefined);
      ch.take("close_reason", optionArg(args.close_reason, CLOSE_REASONS, "close reason"));
      ch.take("source", optionArg(args.source, SOURCES, "source"));
      ch.take("wedge_fit", optionArg(args.wedge_fit, WEDGE_FITS, "wedge fit"));
      ch.take("qualification", optionArg(args.qualification, QUALIFICATIONS, "qualification"));
      ch.take("owner_id", findPerson(c, args.owner));
      ch.take("next_action_date", dateArg(c, args.next_action_date, "next action date"));
      ch.take("expected_close_date", dateArg(c, args.expected_close_date, "close date"));
      if (ch.error) return fail(ch.error);
      if (ch.values.stage === "Closed Lost" && !ch.values.close_reason && !d.close_reason) return fail(`A lost deal needs a close_reason: ${CLOSE_REASONS.join(", ")}. Ask the user why it was lost.`);
      if (str(args.title)) ch.values.title = cleanText(args.title, 200);
      const na = str(args.next_action);
      if (na !== undefined) ch.values.next_action = ["none", "clear"].includes(na.toLowerCase()) ? null : cleanText(na, 500);
      if (str(args.value)) {
        const v = parseDealValue(args.value);
        if (v.one_off_value === null && v.recurring_value === null) return fail(`Couldn't read the value "${String(args.value)}".`);
        Object.assign(ch.values, { one_off_value: v.one_off_value, recurring_value: v.recurring_value, recurring_period: v.recurring_period, value_note: v.warning ? v.value_note : null });
      }
      if (str(args.add_note)) ch.values.notes = appendNote(d.notes, String(args.add_note), today);
      if (ch.empty) return fail("Say what to change.");
      const { data, error } = await supabase.from("crm_opportunities").update(ch.values as never).eq("id", d.id).select(DEAL_COLS);
      if (error) return fail(problem(error, "Couldn't change the deal."));
      if (!data?.length) return fail("ProjectHub didn't allow that change.");
      const u = data[0] as unknown as DealRow;
      let extra = "";
      if (u.stage === "Closed Won" && d.stage !== "Closed Won") {
        const { data: del } = await supabase.from("crm_deliveries").select("id").eq("opportunity_id", u.id).maybeSingle();
        extra = del ? "" : " Won! The owners have been told. Its delivery record isn't set up yet: offer to do it with crm_add_delivery.";
      }
      return { text: `Updated ${dealName(u)}: ${Object.keys(ch.values).map((k) => k.replace(/_id$/, "").replace(/_/g, " ")).join(", ")}. Now ${u.stage}, ${valueLabel(u)}, owner ${who(c, u.owner_id)}${!isClosed(u.stage) ? `, next: ${u.next_action ?? "none"}` : ""}.${extra}`, data: { id: u.id, stage: u.stage } };
    }

    case "crm_add_activity": {
      const title = cleanText(args.title, 300);
      if (!title) return fail("Say what the activity is.");
      let accountId: string | null = null;
      let dealId: string | null = null;
      if (str(args.deal)) {
        const d = await findDeal(c, args.deal);
        if ("error" in d) return fail(d.error);
        dealId = d.item.id;
        accountId = d.item.account_id;
      }
      if (str(args.account)) {
        const a = await findAccount(c, args.account);
        if ("error" in a) return fail(a.error);
        if (accountId && accountId !== a.item.id) return fail("That deal belongs to a different company.");
        accountId = a.item.id;
      }
      if (!accountId) return fail("Say which company (or deal) it's for.");
      const contact = await findContact(c, accountId, args.contact);
      if (contact && "error" in contact) return fail(contact.error);
      const ch = new Changes();
      ch.take("type", optionArg(args.type, ACTIVITY_TYPES, "activity type"));
      ch.take("assigned_to", findPerson(c, args.for ?? "me"));
      ch.take("due_date", dateArg(c, args.due, "due date"));
      if (ch.error) return fail(ch.error);
      const time = str(args.time) ? parseTime(String(args.time)) : null;
      if (str(args.time) && !time) return fail(`Couldn't read the time "${String(args.time)}".`);
      const done = args.done === true;
      const { data, error } = await supabase
        .from("crm_activities")
        .insert({ title, description: cleanText(args.details, 10000), account_id: accountId, opportunity_id: dealId, contact_id: contact?.id ?? null, due_time: time, status: done ? "Completed" : "Pending", ...(done && !ch.values.due_date ? { due_date: today } : {}), ...ch.values } as never)
        .select("id, type, due_date, assigned_to")
        .single();
      if (error) return fail(problem(error, "Couldn't add the activity."));
      return { text: `${done ? "Logged" : "Added"} ${data.type.toLowerCase()} "${title}"${done ? "" : ` for ${who(c, data.assigned_to)}${data.due_date ? `, due ${data.due_date}` : ""}`}. Id ${data.id}.`, data };
    }

    case "crm_update_activity": {
      const q = str(args.activity);
      if (!q) return fail("Say which activity.");
      const cols = "id, title, status, description, due_date, assigned_to";
      const res = isUuid(q) ? await supabase.from("crm_activities").select(cols).eq("id", q) : await supabase.from("crm_activities").select(cols).ilike("title", likeText(q)).order("status").limit(25);
      if (res.error) return fail(problem(res.error, "Couldn't find it."));
      const found = pickByName(res.data.map((x) => ({ ...x, name: x.title })), q, "activity");
      if ("error" in found) return fail(found.error);
      const a = found.item;
      const ch = new Changes();
      ch.take("status", optionArg(args.status, ACTIVITY_STATUSES, "status"));
      ch.take("due_date", dateArg(c, args.due, "due date"));
      ch.take("assigned_to", findPerson(c, args.for));
      if (ch.error) return fail(ch.error);
      if (str(args.add_details)) ch.values.description = appendNote(a.description, String(args.add_details), today, 10000);
      if (ch.empty) return fail("Say what to change.");
      const { data, error } = await supabase.from("crm_activities").update(ch.values as never).eq("id", a.id).select("id, title, status, due_date, assigned_to");
      if (error) return fail(problem(error, "Couldn't change the activity."));
      if (!data?.length) return fail("ProjectHub didn't allow that change.");
      const u = data[0];
      return { text: `"${u.title}" is now ${u.status}${u.due_date ? `, due ${u.due_date}` : ""}, for ${who(c, u.assigned_to)}.`, data: u };
    }

    case "crm_add_issue": {
      const a = await findAccount(c, args.account);
      if ("error" in a) return fail(a.error);
      const description = cleanText(args.description, 5000);
      if (!description) return fail("Describe the issue.");
      let dealId: string | null = null;
      if (str(args.deal)) {
        const d = await findDeal(c, args.deal);
        if ("error" in d) return fail(d.error);
        if (d.item.account_id !== a.item.id) return fail("That deal belongs to a different company.");
        dealId = d.item.id;
      }
      const ch = new Changes();
      ch.take("severity", optionArg(args.severity, SEVERITIES, "severity"));
      ch.take("source", optionArg(args.source, ISSUE_SOURCES, "issue source"));
      ch.take("assigned_to", findPerson(c, args.routed_to));
      if (ch.error) return fail(ch.error);
      const { data, error } = await supabase
        .from("crm_issues")
        .insert({ account_id: a.item.id, opportunity_id: dealId, description, ...ch.values } as never)
        .select("id, severity, assigned_to")
        .single();
      if (error) return fail(problem(error, "Couldn't log the issue."));
      const told = (data.severity === "Critical" || data.severity === "High") && data.assigned_to && data.assigned_to !== c.me.id;
      return { text: `Logged a ${data.severity} issue at ${a.item.name}${data.assigned_to ? `, routed to ${who(c, data.assigned_to)}` : ""}.${told ? " They've been notified." : ""} Id ${data.id}.`, data };
    }

    case "crm_update_issue": {
      const q = str(args.issue);
      if (!q) return fail("Say which issue.");
      const cols = "id, description, status, severity, assigned_to, resolution_notes, crm_accounts(name)";
      let res;
      if (isUuid(q)) res = await supabase.from("crm_issues").select(cols).eq("id", q);
      else {
        let iq = supabase.from("crm_issues").select(cols).ilike("description", likeText(q)).limit(25);
        if (str(args.account)) {
          const a = await findAccount(c, args.account);
          if ("error" in a) return fail(a.error);
          iq = iq.eq("account_id", a.item.id);
        }
        res = await iq;
      }
      if (res.error) return fail(problem(res.error, "Couldn't find it."));
      type I = { id: string; description: string; status: string; resolution_notes: string | null; crm_accounts: { name: string } | null };
      const rows = res.data as unknown as I[];
      if (rows.length !== 1) return fail(rows.length ? `More than one issue matches: ${rows.map((i) => `${i.crm_accounts?.name}: ${i.description.slice(0, 60)} (id ${i.id})`).join("; ")}. Which one?` : `No issue matches "${q}".`);
      const i = rows[0];
      const ch = new Changes();
      ch.take("status", optionArg(args.status, ISSUE_STATUSES, "status"));
      ch.take("severity", optionArg(args.severity, SEVERITIES, "severity"));
      ch.take("assigned_to", findPerson(c, args.routed_to));
      if (ch.error) return fail(ch.error);
      if (str(args.resolution_notes)) ch.values.resolution_notes = appendNote(i.resolution_notes, String(args.resolution_notes), today, 10000);
      if (ch.empty) return fail("Say what to change.");
      const { data, error } = await supabase.from("crm_issues").update(ch.values as never).eq("id", i.id).select("id, status, severity, assigned_to");
      if (error) return fail(problem(error, "Couldn't change the issue."));
      if (!data?.length) return fail("ProjectHub didn't allow that change.");
      return { text: `Issue at ${i.crm_accounts?.name} is now ${data[0].severity}, ${data[0].status}, routed to ${who(c, data[0].assigned_to)}.`, data: data[0] };
    }

    case "crm_add_delivery": {
      const found = await findDeal(c, args.deal);
      if ("error" in found) return fail(found.error);
      const d = found.item;
      if (d.stage !== "Closed Won") return fail(`${dealName(d)} is at ${d.stage}. Delivery is set up once a deal is won (move it to Closed Won first, if the user confirms).`);
      const ch = new Changes();
      ch.take("engagement_type", str(args.engagement_type) ? matchOption(args.engagement_type, ENGAGEMENT_TYPES, "engagement type") : d.wedge_fit ? { value: d.wedge_fit } : undefined);
      ch.take("owner_id", findPerson(c, args.owner ?? "me"));
      ch.take("handoff_date", dateArg(c, args.handoff_date, "handoff date"));
      ch.take("kickoff_date", dateArg(c, args.kickoff_date, "kickoff date"));
      if (ch.error) return fail(ch.error);
      const { data, error } = await supabase
        .from("crm_deliveries")
        .insert({ account_id: d.account_id, opportunity_id: d.id, notes: cleanText(args.notes, 20000), ...ch.values } as never)
        .select("id, engagement_type, stage, owner_id")
        .single();
      if (error) return fail(problem(error, "Couldn't set up the delivery."));
      return { text: `Delivery set up for ${dealName(d)}: ${data.engagement_type ?? "engagement type not set"}, ${data.stage}, owner ${who(c, data.owner_id)}.${isHardware(data.engagement_type) ? " Hardware details (distributor, order, installer, warranty) can be added on the website." : ""} Id ${data.id}.`, data };
    }

    case "crm_update_delivery": {
      const q = str(args.delivery);
      if (!q) return fail("Say which delivery.");
      const cols = "id, stage, notes, engagement_type, account_id, crm_accounts(name)";
      let rows: { id: string; stage: string; notes: string | null; engagement_type: string | null; crm_accounts: { name: string } | null }[];
      if (isUuid(q)) {
        const { data, error } = await supabase.from("crm_deliveries").select(cols).eq("id", q);
        if (error) return fail(problem(error, "Couldn't find it."));
        rows = data as never;
      } else {
        const a = await findAccount(c, q);
        if ("error" in a) return fail(a.error);
        const { data, error } = await supabase.from("crm_deliveries").select(cols).eq("account_id", a.item.id);
        if (error) return fail(problem(error, "Couldn't find it."));
        rows = data as never;
        if (rows.length > 1) {
          const active = rows.filter((r) => r.stage !== "Complete");
          if (active.length === 1) rows = active;
        }
      }
      if (rows.length !== 1) return fail(rows.length ? `${rows.length} deliveries match: ${rows.map((r) => `${r.engagement_type ?? "—"} · ${r.stage} (id ${r.id})`).join("; ")}. Which one?` : `No delivery matches "${q}".`);
      const del = rows[0];
      const ch = new Changes();
      ch.take("stage", optionArg(args.stage, DELIVERY_STAGES, "delivery stage"));
      ch.take("owner_id", findPerson(c, args.owner));
      for (const [field, label] of [["handoff_date", "handoff date"], ["kickoff_date", "kickoff date"], ["retainer_review_date", "retainer review date"], ["order_date", "order date"], ["install_date", "install date"]] as const) {
        ch.take(field, dateArg(c, args[field], label));
      }
      if (ch.error) return fail(ch.error);
      if ((ch.values.order_date !== undefined || ch.values.install_date !== undefined) && !isHardware(del.engagement_type)) return fail("Order and install dates are for Hardware-Bundled engagements.");
      if (str(args.add_note)) ch.values.notes = appendNote(del.notes, String(args.add_note), today);
      if (ch.empty) return fail("Say what to change.");
      const { data, error } = await supabase.from("crm_deliveries").update(ch.values as never).eq("id", del.id).select("id, stage, owner_id");
      if (error) return fail(problem(error, "Couldn't change the delivery."));
      if (!data?.length) return fail("ProjectHub didn't allow that change.");
      return { text: `Delivery for ${del.crm_accounts?.name} updated: ${Object.keys(ch.values).map((k) => k.replace(/_id$/, "").replace(/_/g, " ")).join(", ")}. Now ${data[0].stage}, owner ${who(c, data[0].owner_id)}.`, data: data[0] };
    }
  }
  return fail(`Unknown tool: ${name}`);
}
