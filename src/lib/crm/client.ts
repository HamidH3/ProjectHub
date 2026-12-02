// Saving CRM records from the browser. The database's rules check every
// change (who may edit, owners must be CRM users, one delivery per won deal…),
// and its triggers keep "Last Updated", history and notifications.
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database";
import { isHardware } from "@/lib/crm/options";

type T = Database["public"]["Tables"];
export type Values = Record<string, string | boolean | null | undefined>;
export type Saved = { ok: true; id: string } | { ok: false; error: string };

let client: ReturnType<typeof createClient> | null = null;
export const db = () => (client ??= createClient());

const s = (v: Values[string]) => (typeof v === "string" && v.trim() ? v.trim() : null);
const n = (v: Values[string]) => {
  const t = s(v);
  if (t === null) return null;
  const x = Number(t.replace(/[£,\s]/g, ""));
  return Number.isFinite(x) ? x : null;
};
const int = (v: Values[string]) => {
  const x = n(v);
  return x === null ? null : Math.round(x);
};
const b = (v: Values[string]) => v === true || v === "true" || v === "on";

/** Turns database refusals into plain words. */
export function problem(error: { message?: string; code?: string } | null, fallback: string): string {
  const m = error?.message ?? "";
  if (m.includes("can't use the CRM")) return m;
  if (m.includes("Link the activity")) return m;
  if (m.includes("crm_deliveries_opportunity_id_key") || (error?.code === "23505" && m.includes("opportunity"))) return "That deal already has a delivery record. Open it from the deal instead.";
  if (error?.code === "23503" && m.includes("crm_accounts")) return "This account still has deals, deliveries or issues. Archive it instead, or remove those first.";
  if (error?.code === "42501" || m.includes("row-level security")) return "You don't have permission to do that.";
  if (error?.code === "23514") return "Some details aren't valid. Check the form and try again.";
  return fallback;
}

async function upsert<K extends keyof T>(table: K, id: string | null, row: T[K]["Insert"], what: string): Promise<Saved> {
  const q = id
    ? db().from(table as never).update(row as never).eq("id" as never, id as never).select("id").single()
    : db().from(table as never).insert(row as never).select("id").single();
  const { data, error } = (await q) as { data: { id: string } | null; error: { message: string; code: string } | null };
  if (error || !data) return { ok: false, error: problem(error, `Couldn't save the ${what}. Try again.`) };
  return { ok: true, id: data.id };
}

export function saveAccount(v: Values, id: string | null): Promise<Saved> {
  const name = s(v.name);
  if (!name) return Promise.resolve({ ok: false, error: "Give the company a name." });
  return upsert("crm_accounts", id, {
    name,
    status: (s(v.status) ?? "Prospect") as T["crm_accounts"]["Row"]["status"],
    vertical: s(v.vertical) as T["crm_accounts"]["Row"]["vertical"],
    owner_id: s(v.owner_id),
    website: s(v.website),
    email: s(v.email),
    phone: s(v.phone),
    address: s(v.address),
    notes: s(v.notes),
  }, "account");
}

export function saveContact(v: Values, id: string | null): Promise<Saved> {
  const first = s(v.first_name) ?? "";
  const last = s(v.last_name) ?? "";
  if (!first && !last) return Promise.resolve({ ok: false, error: "Give the contact a name." });
  return upsert("crm_contacts", id, {
    first_name: first,
    last_name: last,
    account_id: s(v.account_id),
    job_title: s(v.job_title),
    role: s(v.role),
    email: s(v.email),
    phone: s(v.phone),
    decision_maker: b(v.decision_maker),
    owner_id: s(v.owner_id),
    notes: s(v.notes),
  }, "contact");
}

export async function saveOpportunity(v: Values, id: string | null): Promise<Saved> {
  const account = s(v.account_id);
  if (!account) return { ok: false, error: "Pick the company (account) this deal is with." };
  const stage = (s(v.stage) ?? "Lead Sourced") as T["crm_opportunities"]["Row"]["stage"];
  if (stage === "Closed Lost" && !s(v.close_reason)) return { ok: false, error: "Choose a close reason for a lost deal." };
  const recurring = n(v.recurring_value);
  const saved = await upsert("crm_opportunities", id, {
    account_id: account,
    title: s(v.title),
    stage,
    owner_id: s(v.owner_id),
    source: s(v.source) as T["crm_opportunities"]["Row"]["source"],
    vertical: s(v.vertical) as T["crm_opportunities"]["Row"]["vertical"],
    wedge_fit: s(v.wedge_fit) as T["crm_opportunities"]["Row"]["wedge_fit"],
    qualification: s(v.qualification) as T["crm_opportunities"]["Row"]["qualification"],
    one_off_value: n(v.one_off_value),
    recurring_value: recurring,
    recurring_period: recurring !== null ? ((s(v.recurring_period) ?? "month") as T["crm_opportunities"]["Row"]["recurring_period"]) : null,
    recurring_term_months: recurring !== null ? int(v.recurring_term_months) : null,
    value_note: s(v.value_note),
    entered_on: s(v.entered_on) ?? undefined,
    expected_close_date: s(v.expected_close_date),
    next_action: s(v.next_action),
    next_action_date: s(v.next_action_date),
    close_reason: s(v.close_reason) as T["crm_opportunities"]["Row"]["close_reason"],
    notes: s(v.notes),
  }, "deal");
  if (!saved.ok) return saved;
  // The primary contact.
  if (v.contact_id !== undefined) {
    const contact = s(v.contact_id);
    await db().from("crm_opportunity_contacts").update({ is_primary: false }).eq("opportunity_id", saved.id).eq("is_primary", true);
    if (contact) {
      await db().from("crm_opportunity_contacts").upsert({ opportunity_id: saved.id, contact_id: contact, is_primary: true }, { onConflict: "opportunity_id,contact_id" });
    }
  }
  return saved;
}

export function moveOpportunity(id: string, stage: string, closeReason?: string | null) {
  const patch: T["crm_opportunities"]["Update"] = { stage: stage as T["crm_opportunities"]["Row"]["stage"] };
  if (closeReason !== undefined) patch.close_reason = closeReason as T["crm_opportunities"]["Row"]["close_reason"];
  return db().from("crm_opportunities").update(patch).eq("id", id).select("id");
}

export function saveActivity(v: Values, id: string | null): Promise<Saved> {
  const title = s(v.title);
  if (!title) return Promise.resolve({ ok: false, error: "Give the activity a title." });
  if (!s(v.account_id) && !s(v.contact_id) && !s(v.opportunity_id) && !s(v.delivery_id) && !s(v.issue_id)) {
    return Promise.resolve({ ok: false, error: "Link the activity to an account, contact or deal." });
  }
  return upsert("crm_activities", id, {
    title,
    type: (s(v.type) ?? "Task") as T["crm_activities"]["Row"]["type"],
    status: (s(v.status) ?? "Pending") as T["crm_activities"]["Row"]["status"],
    assigned_to: s(v.assigned_to),
    account_id: s(v.account_id),
    contact_id: s(v.contact_id),
    opportunity_id: s(v.opportunity_id),
    delivery_id: s(v.delivery_id),
    issue_id: s(v.issue_id),
    due_date: s(v.due_date),
    due_time: s(v.due_time),
    description: s(v.description),
  }, "activity");
}

export function setActivityStatus(id: string, status: "Pending" | "Completed" | "Cancelled") {
  return db().from("crm_activities").update({ status }).eq("id", id).select("id");
}

export function saveDelivery(v: Values, id: string | null): Promise<Saved> {
  const account = s(v.account_id);
  if (!account) return Promise.resolve({ ok: false, error: "Pick the account." });
  const hardware = isHardware(s(v.engagement_type));
  return upsert("crm_deliveries", id, {
    account_id: account,
    opportunity_id: s(v.opportunity_id),
    engagement_type: s(v.engagement_type) as T["crm_deliveries"]["Row"]["engagement_type"],
    owner_id: s(v.owner_id),
    stage: (s(v.stage) ?? "Onboarding") as T["crm_deliveries"]["Row"]["stage"],
    handoff_date: s(v.handoff_date),
    kickoff_date: s(v.kickoff_date),
    retainer_review_date: s(v.retainer_review_date),
    proposal_template_ver: s(v.proposal_template_ver),
    sow_template_ver: s(v.sow_template_ver),
    // Hardware fields only mean something for hardware-attached work.
    distributor: hardware ? (s(v.distributor) as T["crm_deliveries"]["Row"]["distributor"]) : null,
    order_date: hardware ? s(v.order_date) : null,
    confirmed_lead_time: hardware ? s(v.confirmed_lead_time) : null,
    installer: hardware ? s(v.installer) : null,
    install_date: hardware ? s(v.install_date) : null,
    warranty_commissioned: hardware ? (s(v.warranty_commissioned) as T["crm_deliveries"]["Row"]["warranty_commissioned"]) : null,
    notes: s(v.notes),
  }, "delivery record");
}

export function saveIssue(v: Values, id: string | null): Promise<Saved> {
  const account = s(v.account_id);
  if (!account) return Promise.resolve({ ok: false, error: "Pick the account the issue is about." });
  const description = s(v.description);
  if (!description) return Promise.resolve({ ok: false, error: "Describe the issue." });
  return upsert("crm_issues", id, {
    account_id: account,
    description,
    severity: (s(v.severity) ?? "Medium") as T["crm_issues"]["Row"]["severity"],
    source: s(v.source) as T["crm_issues"]["Row"]["source"],
    assigned_to: s(v.assigned_to),
    status: (s(v.status) ?? "Open") as T["crm_issues"]["Row"]["status"],
    resolution_notes: s(v.resolution_notes),
    resolved_on: s(v.resolved_on),
    logged_on: s(v.logged_on) ?? undefined,
    opportunity_id: s(v.opportunity_id),
    delivery_id: s(v.delivery_id),
    project_id: s(v.project_id),
  }, "issue");
}

export async function remove(table: "crm_accounts" | "crm_contacts" | "crm_opportunities" | "crm_activities" | "crm_deliveries" | "crm_issues", id: string): Promise<string | null> {
  const { data, error } = await db().from(table).delete().eq("id", id).select("id");
  if (error) return problem(error, "Couldn't delete it. Try again.");
  if (!data?.length) return "You can't delete this. Ask whoever owns it, or an admin.";
  return null;
}

export async function setArchived(id: string, archived: boolean): Promise<string | null> {
  const { error } = await db().from("crm_accounts").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  return error ? problem(error, "Couldn't change that. Try again.") : null;
}

type LinkTable = "crm_account_projects" | "crm_opportunity_projects" | "crm_delivery_projects";
const linkColumn: Record<LinkTable, string> = { crm_account_projects: "account_id", crm_opportunity_projects: "opportunity_id", crm_delivery_projects: "delivery_id" };

export async function linkProject(table: LinkTable, recordId: string, projectId: string, on: boolean): Promise<string | null> {
  const col = linkColumn[table];
  const { error } = on
    ? await db().from(table).insert({ [col]: recordId, project_id: projectId } as never)
    : await db().from(table).delete().eq(col as never, recordId as never).eq("project_id", projectId);
  if (error?.code === "23505") return null;
  return error ? problem(error, "Couldn't change the project link. Try again.") : null;
}
