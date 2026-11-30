// Loading CRM data on the server, as the signed-in person (the database's
// rules decide what they see: nothing at all without CRM access). Lists are
// paged and filtered in the database; nothing loads whole tables.
import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { personName } from "@/lib/schedule";
import type { Database } from "@/types/database";

type T = Database["public"]["Tables"];
export type Account = T["crm_accounts"]["Row"];
export type Contact = T["crm_contacts"]["Row"];
export type Opportunity = T["crm_opportunities"]["Row"];
export type Activity = T["crm_activities"]["Row"];
export type Delivery = T["crm_deliveries"]["Row"];
export type Issue = T["crm_issues"]["Row"];
export type HistoryRow = T["crm_history"]["Row"];
export type EmailLink = T["crm_email_links"]["Row"];
export type CrmPerson = { id: string; name: string };
export type LinkedProject = { id: string; name: string; color: string; canOpen: true } | { id: string; name: null; color: null; canOpen: false };
export type Discussion = { id: string; conversation_id: string; title: string };
export type Page<R> = { rows: R[]; total: number; page: number; pages: number };

export const PAGE_SIZE = 50;

/** The CRM pages call this first: the signed-in person, or a 404 for anyone without CRM access. */
export const requireCrm = cache(async () => {
  const user = await getCurrentUser();
  if (!user.canUseCrm) notFound();
  return user;
});

/** People who can own and be assigned CRM records. */
export const getCrmPeople = cache(async (): Promise<CrmPerson[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name, username, role, can_use_crm").or("role.eq.admin,can_use_crm.eq.true");
  return (data ?? []).map((p) => ({ id: p.id, name: personName(p) })).sort((a, b) => a.name.localeCompare(b.name));
});

export const getAccountNames = cache(async (): Promise<{ id: string; name: string }[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("crm_accounts").select("id, name").is("archived_at", null).order("name").limit(1000);
  return data ?? [];
});

function pageOf(n: unknown): number {
  const p = Number(n);
  return Number.isInteger(p) && p > 0 && p < 10_000 ? p : 1;
}
const like = (q: string) => `%${q.replace(/[%_\\,()]/g, " ").trim()}%`;
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
export type Params = Record<string, string | string[] | undefined>;
const one = (p: Params, k: string) => (Array.isArray(p[k]) ? p[k]![0] : p[k]);

function paged<R>(rows: R[] | null, count: number | null, page: number): Page<R> {
  const total = count ?? 0;
  return { rows: rows ?? [], total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export type AccountRow = Account & { openDeals: number; openValue: number };

export async function listAccounts(params: Params): Promise<Page<AccountRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  const q = str(one(params, "q"));
  const sort = one(params, "sort") ?? "name";
  let query = supabase.from("crm_accounts").select("*", { count: "exact" });
  query = one(params, "archived") === "1" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (q) query = query.or(`name.ilike.${like(q)},email.ilike.${like(q)},website.ilike.${like(q)}`);
  const status = str(one(params, "status"));
  if (status) query = query.eq("status", status as Account["status"]);
  const vertical = str(one(params, "vertical"));
  if (vertical) query = query.eq("vertical", vertical as NonNullable<Account["vertical"]>);
  const owner = one(params, "owner");
  if (isId(owner)) query = query.eq("owner_id", owner);
  query =
    sort === "recent" ? query.order("last_interaction_at", { ascending: false, nullsFirst: false })
    : sort === "updated" ? query.order("updated_at", { ascending: false })
    : sort === "created" ? query.order("created_at", { ascending: false })
    : query.order("name");
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load accounts.");
  const ids = (data ?? []).map((a) => a.id);
  const { data: opps } = ids.length
    ? await supabase.from("crm_opportunities").select("account_id, est_value").in("account_id", ids).not("stage", "in", '("Closed Won","Closed Lost")')
    : { data: [] };
  const rows = (data ?? []).map((a) => {
    const mine = (opps ?? []).filter((o) => o.account_id === a.id);
    return { ...a, openDeals: mine.length, openValue: mine.reduce((s, o) => s + Number(o.est_value ?? 0), 0) };
  });
  return paged(rows, count, page);
}

async function projectsFor(ids: string[]): Promise<LinkedProject[]> {
  if (!ids.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id, name, color").in("id", ids);
  return ids.map((id) => {
    const p = data?.find((x) => x.id === id);
    return p ? { id, name: p.name, color: p.color, canOpen: true as const } : { id, name: null, color: null, canOpen: false as const };
  });
}

async function discussionsFor(column: "account_id" | "opportunity_id" | "delivery_id" | "issue_id", id: string): Promise<Discussion[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("crm_discussions").select("id, conversation_id").eq(column, id);
  if (!data?.length) return [];
  const { data: chats } = await supabase.rpc("chat_list");
  return data.map((d) => ({ id: d.id, conversation_id: d.conversation_id, title: chats?.find((c) => c.id === d.conversation_id)?.title ?? "Discussion" }));
}

export async function getAccount(id: string) {
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const { data: account } = await supabase.from("crm_accounts").select("*").eq("id", id).maybeSingle();
  if (!account) notFound();
  const [contacts, opportunities, deliveries, issues, activities, links, emails, history, meetings] = await Promise.all([
    supabase.from("crm_contacts").select("*").eq("account_id", id).order("last_name"),
    supabase.from("crm_opportunities").select("*").eq("account_id", id).order("updated_at", { ascending: false }),
    supabase.from("crm_deliveries").select("*").eq("account_id", id).order("created_at", { ascending: false }),
    supabase.from("crm_issues").select("*").eq("account_id", id).order("logged_on", { ascending: false }),
    supabase.from("crm_activities").select("*").eq("account_id", id).order("due_date", { ascending: true, nullsFirst: false }).limit(100),
    supabase.from("crm_account_projects").select("project_id").eq("account_id", id),
    supabase.from("crm_email_links").select("*").eq("account_id", id).order("sent_at", { ascending: false }).limit(50),
    supabase.from("crm_history").select("*").eq("account_id", id).order("created_at", { ascending: false }).limit(100),
    // Your own upcoming Outlook meetings that mention the company.
    supabase.from("outlook_events").select("id, title, starts_at, ends_at, web_link, join_url").ilike("title", like(account.name.split(/\s+/)[0] ?? account.name)).gte("ends_at", new Date().toISOString()).order("starts_at").limit(5),
  ]);
  // Projects linked directly, or through the account's deals and deliveries.
  const oppIds = (opportunities.data ?? []).map((o) => o.id);
  const delIds = (deliveries.data ?? []).map((d) => d.id);
  const [oppLinks, delLinks] = await Promise.all([
    oppIds.length ? supabase.from("crm_opportunity_projects").select("project_id, opportunity_id").in("opportunity_id", oppIds) : Promise.resolve({ data: [] as { project_id: string; opportunity_id: string }[] }),
    delIds.length ? supabase.from("crm_delivery_projects").select("project_id, delivery_id").in("delivery_id", delIds) : Promise.resolve({ data: [] as { project_id: string; delivery_id: string }[] }),
  ]);
  const direct = (links.data ?? []).map((l) => l.project_id);
  const via = [...(oppLinks.data ?? []).map((l) => l.project_id), ...(delLinks.data ?? []).map((l) => l.project_id)];
  const projects = await projectsFor(Array.from(new Set([...direct, ...via])));
  return {
    account,
    contacts: contacts.data ?? [],
    opportunities: opportunities.data ?? [],
    deliveries: deliveries.data ?? [],
    issues: issues.data ?? [],
    activities: activities.data ?? [],
    projects: projects.map((p) => ({ ...p, direct: direct.includes(p.id) })),
    emails: emails.data ?? [],
    history: history.data ?? [],
    meetings: meetings.data ?? [],
    discussions: await discussionsFor("account_id", id),
  };
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
export type ContactRow = Contact & { accountName: string | null };

export async function listContacts(params: Params): Promise<Page<ContactRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  const q = str(one(params, "q"));
  let query = supabase.from("crm_contacts").select("*", { count: "exact" });
  if (q) query = query.or(`first_name.ilike.${like(q)},last_name.ilike.${like(q)},email.ilike.${like(q)},job_title.ilike.${like(q)},phone.ilike.${like(q)}`);
  const account = one(params, "account");
  if (isId(account)) query = query.eq("account_id", account);
  const owner = one(params, "owner");
  if (isId(owner)) query = query.eq("owner_id", owner);
  if (one(params, "dm") === "1") query = query.eq("decision_maker", true);
  const sort = one(params, "sort") ?? "name";
  query =
    sort === "recent" ? query.order("last_interaction_at", { ascending: false, nullsFirst: false })
    : sort === "created" ? query.order("created_at", { ascending: false })
    : query.order("last_name").order("first_name");
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load contacts.");
  const accountIds = Array.from(new Set((data ?? []).map((c) => c.account_id).filter((x): x is string => !!x)));
  const { data: accounts } = accountIds.length ? await supabase.from("crm_accounts").select("id, name").in("id", accountIds) : { data: [] };
  return paged((data ?? []).map((c) => ({ ...c, accountName: accounts?.find((a) => a.id === c.account_id)?.name ?? null })), count, page);
}

export async function getContact(id: string) {
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const { data: contact } = await supabase.from("crm_contacts").select("*").eq("id", id).maybeSingle();
  if (!contact) notFound();
  const [account, links, activities, emails, history] = await Promise.all([
    contact.account_id ? supabase.from("crm_accounts").select("id, name, status").eq("id", contact.account_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("crm_opportunity_contacts").select("opportunity_id, is_primary").eq("contact_id", id),
    supabase.from("crm_activities").select("*").eq("contact_id", id).order("due_date", { ascending: true, nullsFirst: false }).limit(100),
    supabase.from("crm_email_links").select("*").eq("contact_id", id).order("sent_at", { ascending: false }).limit(50),
    supabase.from("crm_history").select("*").eq("entity_type", "contact").eq("entity_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  const oppIds = (links.data ?? []).map((l) => l.opportunity_id);
  const { data: opportunities } = oppIds.length ? await supabase.from("crm_opportunities").select("*").in("id", oppIds) : { data: [] };
  return {
    contact,
    account: account.data,
    opportunities: (opportunities ?? []).map((o) => ({ ...o, primary: !!links.data?.find((l) => l.opportunity_id === o.id)?.is_primary })),
    activities: activities.data ?? [],
    emails: emails.data ?? [],
    history: history.data ?? [],
  };
}

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------
export type OpportunityRow = Opportunity & { accountName: string; contactName: string | null };

async function withNames(rows: Opportunity[]): Promise<OpportunityRow[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  const accountIds = Array.from(new Set(rows.map((o) => o.account_id)));
  const [accounts, primaries] = await Promise.all([
    supabase.from("crm_accounts").select("id, name").in("id", accountIds),
    supabase.from("crm_opportunity_contacts").select("opportunity_id, contact_id").in("opportunity_id", rows.map((o) => o.id)).eq("is_primary", true),
  ]);
  const contactIds = (primaries.data ?? []).map((p) => p.contact_id);
  const { data: contacts } = contactIds.length ? await supabase.from("crm_contacts").select("id, first_name, last_name").in("id", contactIds) : { data: [] };
  return rows.map((o) => {
    const pc = primaries.data?.find((p) => p.opportunity_id === o.id);
    const c = pc ? contacts?.find((x) => x.id === pc.contact_id) : null;
    return { ...o, accountName: accounts.data?.find((a) => a.id === o.account_id)?.name ?? "—", contactName: c ? `${c.first_name} ${c.last_name}`.trim() : null };
  });
}

function filterOpps<Q extends { eq: (c: never, v: never) => Q; ilike: (c: never, v: never) => Q; in: (c: never, v: never) => Q; lt: (c: never, v: never) => Q; not: (c: never, o: never, v: never) => Q }>(query: Q, params: Params): Q {
  let q = query;
  const owner = one(params, "owner");
  if (isId(owner)) q = q.eq("owner_id" as never, owner as never);
  const account = one(params, "account");
  if (isId(account)) q = q.eq("account_id" as never, account as never);
  for (const k of ["source", "vertical", "stage", "wedge_fit", "qualification"] as const) {
    const v = str(one(params, k));
    if (v) q = q.eq(k as never, v as never);
  }
  const text = str(one(params, "q"));
  if (text) q = q.ilike("title" as never, like(text) as never);
  if (one(params, "stale") === "1") {
    q = q.lt("updated_at" as never, new Date(Date.now() - 14 * 86_400_000).toISOString() as never).not("stage" as never, "in" as never, '("Closed Won","Closed Lost")' as never);
  }
  return q;
}

export async function listOpportunities(params: Params): Promise<Page<OpportunityRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  let query = filterOpps(supabase.from("crm_opportunities").select("*", { count: "exact" }), params);
  if (one(params, "open") === "1") query = query.not("stage", "in", '("Closed Won","Closed Lost")');
  // Search also matches company names.
  const text = str(one(params, "q"));
  if (text) {
    const { data: acc } = await supabase.from("crm_accounts").select("id").ilike("name", like(text)).limit(200);
    query = filterOpps(supabase.from("crm_opportunities").select("*", { count: "exact" }), { ...params, q: undefined });
    if (one(params, "open") === "1") query = query.not("stage", "in", '("Closed Won","Closed Lost")');
    const ids = (acc ?? []).map((a) => a.id);
    query = ids.length ? query.or(`title.ilike.${like(text)},notes.ilike.${like(text)},account_id.in.(${ids.join(",")})`) : query.or(`title.ilike.${like(text)},notes.ilike.${like(text)}`);
  }
  const sort = one(params, "sort") ?? "updated";
  query =
    sort === "value" ? query.order("est_value", { ascending: false })
    : sort === "next" ? query.order("next_action_date", { ascending: true, nullsFirst: false })
    : sort === "entered" ? query.order("entered_on", { ascending: false })
    : sort === "stale" ? query.order("updated_at", { ascending: true })
    : query.order("updated_at", { ascending: false });
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load deals.");
  return paged(await withNames(data ?? []), count, page);
}

/** The board: every open deal, plus deals closed in the last 90 days (most recent 50 each). */
export async function getBoard(params: Params): Promise<OpportunityRow[]> {
  const supabase = await createClient();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const base = () => filterOpps(supabase.from("crm_opportunities").select("*"), { ...params, stage: undefined });
  const [open, won, lost] = await Promise.all([
    base().not("stage", "in", '("Closed Won","Closed Lost")').order("updated_at", { ascending: false }).limit(500),
    base().eq("stage", "Closed Won").gte("closed_at", since).order("closed_at", { ascending: false }).limit(50),
    base().eq("stage", "Closed Lost").gte("closed_at", since).order("closed_at", { ascending: false }).limit(50),
  ]);
  if (open.error || won.error || lost.error) throw new Error("Couldn't load the pipeline.");
  return withNames([...(open.data ?? []), ...(won.data ?? []), ...(lost.data ?? [])]);
}

export async function getOpportunity(id: string) {
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const { data: opportunity } = await supabase.from("crm_opportunities").select("*").eq("id", id).maybeSingle();
  if (!opportunity) notFound();
  const [account, links, activities, delivery, issues, projects, emails, history] = await Promise.all([
    supabase.from("crm_accounts").select("*").eq("id", opportunity.account_id).maybeSingle(),
    supabase.from("crm_opportunity_contacts").select("contact_id, is_primary").eq("opportunity_id", id),
    supabase.from("crm_activities").select("*").eq("opportunity_id", id).order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("crm_deliveries").select("*").eq("opportunity_id", id).maybeSingle(),
    supabase.from("crm_issues").select("*").eq("opportunity_id", id).order("logged_on", { ascending: false }),
    supabase.from("crm_opportunity_projects").select("project_id").eq("opportunity_id", id),
    supabase.from("crm_email_links").select("*").eq("opportunity_id", id).order("sent_at", { ascending: false }),
    supabase.from("crm_history").select("*").eq("entity_type", "opportunity").eq("entity_id", id).order("created_at", { ascending: false }).limit(100),
  ]);
  const contactIds = (links.data ?? []).map((l) => l.contact_id);
  const { data: contacts } = contactIds.length ? await supabase.from("crm_contacts").select("*").in("id", contactIds) : { data: [] };
  return {
    opportunity,
    account: account.data!,
    contacts: (contacts ?? []).map((c) => ({ ...c, primary: !!links.data?.find((l) => l.contact_id === c.id)?.is_primary })),
    activities: activities.data ?? [],
    delivery: delivery.data,
    issues: issues.data ?? [],
    projects: await projectsFor((projects.data ?? []).map((p) => p.project_id)),
    emails: emails.data ?? [],
    history: history.data ?? [],
    discussions: await discussionsFor("opportunity_id", id),
  };
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------
export type ActivityRow = Activity & { accountName: string | null; opportunityTitle: string | null; contactName: string | null };

export async function withActivityNames(rows: Activity[]): Promise<ActivityRow[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  const acc = Array.from(new Set(rows.map((r) => r.account_id).filter((x): x is string => !!x)));
  const opp = Array.from(new Set(rows.map((r) => r.opportunity_id).filter((x): x is string => !!x)));
  const con = Array.from(new Set(rows.map((r) => r.contact_id).filter((x): x is string => !!x)));
  const [a, o, c] = await Promise.all([
    acc.length ? supabase.from("crm_accounts").select("id, name").in("id", acc) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    opp.length ? supabase.from("crm_opportunities").select("id, title").in("id", opp) : Promise.resolve({ data: [] as { id: string; title: string | null }[] }),
    con.length ? supabase.from("crm_contacts").select("id, first_name, last_name").in("id", con) : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string }[] }),
  ]);
  return rows.map((r) => {
    const ct = c.data?.find((x) => x.id === r.contact_id);
    return {
      ...r,
      accountName: a.data?.find((x) => x.id === r.account_id)?.name ?? null,
      opportunityTitle: o.data?.find((x) => x.id === r.opportunity_id)?.title ?? (r.opportunity_id ? "Deal" : null),
      contactName: ct ? `${ct.first_name} ${ct.last_name}`.trim() : null,
    };
  });
}

export async function listActivities(params: Params, meId: string): Promise<Page<ActivityRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  const view = one(params, "view") ?? "mine";
  const today = new Date().toISOString().slice(0, 10);
  let query = supabase.from("crm_activities").select("*", { count: "exact" });
  if (view === "mine") query = query.eq("assigned_to", meId).eq("status", "Pending");
  else if (view === "team") query = query.eq("status", "Pending");
  else if (view === "upcoming") query = query.eq("status", "Pending").gte("due_date", today);
  else if (view === "overdue") query = query.eq("status", "Pending").lt("due_date", today);
  else if (view === "completed") query = query.eq("status", "Completed");
  const type = str(one(params, "type"));
  if (type) query = query.eq("type", type as Activity["type"]);
  const who = one(params, "who");
  if (isId(who)) query = query.eq("assigned_to", who);
  const q = str(one(params, "q"));
  if (q) query = query.ilike("title", like(q));
  query = view === "completed" ? query.order("completed_at", { ascending: false }) : query.order("due_date", { ascending: true, nullsFirst: false }).order("due_time", { ascending: true, nullsFirst: false });
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load activities.");
  return paged(await withActivityNames(data ?? []), count, page);
}

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------
export type DeliveryRow = Delivery & { accountName: string; opportunityTitle: string | null };

export async function listDeliveries(params: Params): Promise<Page<DeliveryRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  let query = supabase.from("crm_deliveries").select("*", { count: "exact" });
  const stage = str(one(params, "stage"));
  if (stage) query = query.eq("stage", stage as Delivery["stage"]);
  else if (one(params, "all") !== "1") query = query.neq("stage", "Complete");
  const type = str(one(params, "type"));
  if (type) query = query.eq("engagement_type", type as NonNullable<Delivery["engagement_type"]>);
  const owner = one(params, "owner");
  if (isId(owner)) query = query.eq("owner_id", owner);
  const account = one(params, "account");
  if (isId(account)) query = query.eq("account_id", account);
  if (one(params, "stale") === "1") query = query.neq("stage", "Complete").lt("updated_at", new Date(Date.now() - 21 * 86_400_000).toISOString());
  if (one(params, "reviews") === "1") query = query.not("retainer_review_date", "is", null).order("retainer_review_date");
  query = query.order("updated_at", { ascending: one(params, "sort") === "stale" });
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load deliveries.");
  const rows = data ?? [];
  const [acc, opp] = await Promise.all([
    rows.length ? supabase.from("crm_accounts").select("id, name").in("id", Array.from(new Set(rows.map((r) => r.account_id)))) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    rows.some((r) => r.opportunity_id) ? supabase.from("crm_opportunities").select("id, title").in("id", rows.map((r) => r.opportunity_id).filter((x): x is string => !!x)) : Promise.resolve({ data: [] as { id: string; title: string | null }[] }),
  ]);
  return paged(rows.map((r) => ({ ...r, accountName: acc.data?.find((a) => a.id === r.account_id)?.name ?? "—", opportunityTitle: opp.data?.find((o) => o.id === r.opportunity_id)?.title ?? null })), count, page);
}

export async function getDelivery(id: string) {
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const { data: delivery } = await supabase.from("crm_deliveries").select("*").eq("id", id).maybeSingle();
  if (!delivery) notFound();
  const [account, opportunity, activities, issues, projects, history] = await Promise.all([
    supabase.from("crm_accounts").select("*").eq("id", delivery.account_id).maybeSingle(),
    delivery.opportunity_id ? supabase.from("crm_opportunities").select("*").eq("id", delivery.opportunity_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("crm_activities").select("*").eq("delivery_id", id).order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("crm_issues").select("*").eq("delivery_id", id).order("logged_on", { ascending: false }),
    supabase.from("crm_delivery_projects").select("project_id").eq("delivery_id", id),
    supabase.from("crm_history").select("*").eq("entity_type", "delivery").eq("entity_id", id).order("created_at", { ascending: false }).limit(100),
  ]);
  return {
    delivery,
    account: account.data!,
    opportunity: opportunity.data,
    activities: activities.data ?? [],
    issues: issues.data ?? [],
    projects: await projectsFor((projects.data ?? []).map((p) => p.project_id)),
    history: history.data ?? [],
    discussions: await discussionsFor("delivery_id", id),
  };
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------
export type IssueRow = Issue & { accountName: string };

export async function listIssues(params: Params): Promise<Page<IssueRow>> {
  const supabase = await createClient();
  const page = pageOf(one(params, "page"));
  let query = supabase.from("crm_issues").select("*", { count: "exact" });
  const status = str(one(params, "status"));
  if (status === "unresolved" || !status) query = query.neq("status", "Resolved");
  else if (status !== "all") query = query.eq("status", status as Issue["status"]);
  const severity = str(one(params, "severity"));
  if (severity === "serious") query = query.in("severity", ["Critical", "High"]);
  else if (severity) query = query.eq("severity", severity as Issue["severity"]);
  const account = one(params, "account");
  if (isId(account)) query = query.eq("account_id", account);
  const who = one(params, "who");
  if (isId(who)) query = query.eq("assigned_to", who);
  const source = str(one(params, "source"));
  if (source) query = query.eq("source", source as NonNullable<Issue["source"]>);
  const q = str(one(params, "q"));
  if (q) query = query.ilike("description", like(q));
  // Most serious first (the enum is ordered Critical → Low), then newest.
  query = query.order("severity").order("logged_on", { ascending: false });
  const { data, count, error } = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw new Error("Couldn't load issues.");
  const rows = data ?? [];
  const { data: acc } = rows.length ? await supabase.from("crm_accounts").select("id, name").in("id", Array.from(new Set(rows.map((r) => r.account_id)))) : { data: [] };
  return paged(rows.map((r) => ({ ...r, accountName: acc?.find((a) => a.id === r.account_id)?.name ?? "—" })), count, page);
}

export async function getIssueHistory(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("crm_history").select("*").eq("entity_type", "issue").eq("entity_id", id).order("created_at", { ascending: false }).limit(50);
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Overview and reports
// ---------------------------------------------------------------------------
export type Bucket = { key: string; count: number; value?: number; won?: number; open?: number; active?: number };
export type Dashboard = {
  accounts: number; customers: number; prospects: number; open_deals: number; open_value: number; won_value: number;
  won: number; lost: number; active_deliveries: number; overdue_activities: number; open_issues: number;
  by_stage: Bucket[]; by_source: Bucket[]; by_vertical: Bucket[]; by_delivery_stage: Bucket[]; issues_by_severity: Bucket[];
  monthly: { month: string; won: number; won_value: number; lost: number; new: number }[];
  stale_deals: { id: string; account: string; title: string | null; stage: string; updated_at: string; owner_id: string | null }[];
  stale_deals_count: number;
  no_next_action: { id: string; account: string; title: string | null; stage: string; owner_id: string | null }[];
  no_next_action_count: number;
  stale_deliveries: { id: string; account: string; engagement_type: string | null; stage: string; updated_at: string }[];
  stale_deliveries_count: number;
  overdue: { id: string; title: string; type: string; due_date: string; assigned_to: string | null; account: string | null }[];
  upcoming: { id: string; title: string; type: string; due_date: string; due_time: string | null; assigned_to: string | null; account: string | null }[];
  serious_issues: { id: string; account: string; severity: string; description: string; status: string; logged_on: string }[];
  reviews: { id: string; account: string; date: string; owner_id: string | null }[];
};

export async function getDashboard(): Promise<Dashboard> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_dashboard");
  if (error || !data) throw new Error("Couldn't load the CRM overview.");
  return data as unknown as Dashboard;
}

export async function getUpcomingMeetings() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("outlook_events")
    .select("id, title, starts_at, ends_at, web_link, join_url")
    .gte("ends_at", new Date().toISOString())
    .lte("starts_at", new Date(Date.now() + 7 * 86_400_000).toISOString())
    .order("starts_at")
    .limit(30);
  return data ?? [];
}

export type Report = {
  sales: { by_stage: Bucket[]; by_owner: Bucket[]; by_source: Bucket[]; by_vertical: Bucket[]; open_value: number; won: number; lost: number; won_value: number; avg_won_value: number; lost_reasons: Bucket[]; monthly: { month: string; won: number; won_value: number; lost: number }[] };
  delivery: { by_stage: Bucket[]; by_owner: Bucket[]; by_type: Bucket[]; completed: number; stale: number; reviews: { id: string; account: string; date: string }[] };
  customers: { by_status: Bucket[]; total: number; new: number; most_active: { id: string; name: string; open: number; value: number }[]; engagement: { id: string; name: string; last: string | null; activities: number }[] };
  issues: { by_severity: Bucket[]; by_status: Bucket[]; by_source: Bucket[]; by_assignee: Bucket[]; avg_days_to_resolve: number | null; resolution_by_severity: { key: string; days: number; count: number }[] };
};

export async function getReport(params: Params): Promise<Report> {
  const supabase = await createClient();
  const date = (k: string) => {
    const v = one(params, k);
    return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  };
  const owner = one(params, "owner");
  const account = one(params, "account");
  const { data, error } = await supabase.rpc("crm_report", {
    p_from: date("from"),
    p_to: date("to"),
    p_owner: isId(owner) ? owner : undefined,
    p_account: isId(account) ? account : undefined,
  });
  if (error || !data) throw new Error("Couldn't load the reports.");
  return data as unknown as Report;
}
