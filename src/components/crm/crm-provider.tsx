"use client";

// The CRM's windows (add/edit accounts, contacts, deals, activities,
// deliveries and issues; delete; "deal won → set up delivery?") live here
// once, so any CRM page can open them with a button.
import { createContext, use, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PartyPopper, TriangleAlert } from "lucide-react";
import {
  ACCOUNT_STATUSES,
  ACTIVITY_STATUSES,
  ACTIVITY_TYPES,
  CLOSE_REASONS,
  DELIVERY_STAGES,
  DISTRIBUTORS,
  ENGAGEMENT_TYPES,
  ISSUE_SOURCES,
  ISSUE_STATUSES,
  PERIODS,
  QUALIFICATIONS,
  SEVERITIES,
  SOURCES,
  STAGES,
  VERTICALS,
  WEDGE_FITS,
  YES_NO,
  isHardware,
} from "@/lib/crm/options";
import {
  db,
  remove,
  saveAccount,
  saveActivity,
  saveContact,
  saveDelivery,
  saveIssue,
  saveOpportunity,
  type Saved,
  type Values,
} from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RecordDialog, type CrmPeople, type Field } from "@/components/crm/record-form";

export type Kind = "account" | "contact" | "opportunity" | "activity" | "delivery" | "issue";
type Open = { kind: Kind; id: string | null; initial: Values; go?: boolean };
type Removal = { kind: Kind; id: string; label: string; then?: string };

type CrmValue = {
  meId: string;
  isAdmin: boolean;
  people: CrmPeople;
  nameOf: (id: string | null | undefined) => string;
  /** Opens the add (id null) or edit window. `go`: open the new record's page after saving. */
  open: (kind: Kind, id: string | null, initial?: Values, go?: boolean) => void;
  confirmDelete: (kind: Kind, id: string, label: string, then?: string) => void;
  /** After a deal moves to Closed Won: offer to set up delivery (once). */
  won: (opportunityId: string) => Promise<void>;
};

const CrmContext = createContext<CrmValue | null>(null);

export function useCrm(): CrmValue {
  const v = use(CrmContext);
  if (!v) throw new Error("useCrm needs CrmProvider");
  return v;
}

const PATH: Record<Kind, string> = {
  account: "/crm/accounts",
  contact: "/crm/contacts",
  opportunity: "/crm/opportunities",
  activity: "/crm/activities",
  delivery: "/crm/delivery",
  issue: "/crm/issues",
};
const TABLE = {
  account: "crm_accounts",
  contact: "crm_contacts",
  opportunity: "crm_opportunities",
  activity: "crm_activities",
  delivery: "crm_deliveries",
  issue: "crm_issues",
} as const;
const NOUN: Record<Kind, string> = { account: "account", contact: "contact", opportunity: "deal", activity: "activity", delivery: "delivery record", issue: "issue" };

export function recordHref(kind: Kind, id: string): string {
  return kind === "activity" ? `/crm/activities?open=${id}` : kind === "issue" ? `/crm/issues?open=${id}` : `${PATH[kind]}/${id}`;
}

// ---------------------------------------------------------------------------
// The fields of each window
// ---------------------------------------------------------------------------
const FIELDS: Record<Kind, Field[]> = {
  account: [
    { name: "name", label: "Company name", type: "text", required: true, wide: true },
    { name: "status", label: "Status", type: "select", options: ACCOUNT_STATUSES, required: true },
    { name: "vertical", label: "Business vertical", type: "select", options: VERTICALS },
    { name: "owner_id", label: "Account owner", type: "person" },
    { name: "website", label: "Website", type: "url", placeholder: "https://" },
    { name: "email", label: "General email", type: "email" },
    { name: "phone", label: "Telephone", type: "tel" },
    { name: "address", label: "Address", type: "textarea", more: true },
    { name: "notes", label: "Notes", type: "textarea", more: true },
  ],
  contact: [
    { name: "first_name", label: "First name", type: "text" },
    { name: "last_name", label: "Last name", type: "text" },
    { name: "account_id", label: "Company", type: "account", wide: true },
    { name: "job_title", label: "Job title", type: "text" },
    { name: "role", label: "Role in the organisation", type: "text", placeholder: "e.g. Owner, CEO, Contracts Manager" },
    { name: "email", label: "Email", type: "email" },
    { name: "phone", label: "Telephone", type: "tel" },
    { name: "decision_maker", label: "Decision-maker", type: "checkbox", placeholder: "This person can sign off deals" },
    { name: "owner_id", label: "Contact owner", type: "person", more: true },
    { name: "notes", label: "Notes", type: "textarea", more: true },
  ],
  opportunity: [
    { name: "account_id", label: "Account", type: "account", required: true, wide: true },
    { name: "title", label: "Deal name", type: "text", placeholder: "e.g. FG-60F renewal (optional)" },
    { name: "stage", label: "Stage", type: "select", options: STAGES, required: true },
    { name: "owner_id", label: "Sales owner", type: "person" },
    { name: "one_off_value", label: "One-off value", type: "money", hint: "Implementation, hardware, project fee…" },
    { name: "recurring_value", label: "Recurring value", type: "money", hint: "Retainer or subscription" },
    { name: "recurring_period", label: "Recurring every", type: "select", options: PERIODS, required: true, when: (v) => !!v.recurring_value },
    { name: "recurring_term_months", label: "Term (months)", type: "number", placeholder: "12", hint: "Used for the total; 12 if blank", when: (v) => !!v.recurring_value },
    { name: "close_reason", label: "Close reason", type: "select", options: CLOSE_REASONS, required: true, when: (v) => v.stage === "Closed Lost" },
    { name: "next_action", label: "Next action", type: "text", wide: true },
    { name: "next_action_date", label: "Next action date", type: "date" },
    { name: "expected_close_date", label: "Estimated close date", type: "date" },
    { name: "contact_id", label: "Main contact", type: "contact", scopeTo: "account_id", more: true },
    { name: "source", label: "Lead source", type: "select", options: SOURCES, more: true },
    { name: "vertical", label: "Vertical", type: "select", options: VERTICALS, more: true },
    { name: "wedge_fit", label: "Wedge fit", type: "select", options: WEDGE_FITS, more: true },
    { name: "qualification", label: "Qualification status", type: "select", options: QUALIFICATIONS, more: true },
    { name: "entered_on", label: "Date entered pipeline", type: "date", more: true },
    { name: "value_note", label: "Value as written", type: "text", more: true, hint: "e.g. “£700–£3,263 depending on licence”" },
    { name: "notes", label: "Notes", type: "textarea", more: true },
  ],
  activity: [
    { name: "title", label: "What", type: "text", required: true, wide: true },
    { name: "type", label: "Type", type: "select", options: ACTIVITY_TYPES, required: true },
    { name: "assigned_to", label: "Assigned to", type: "person" },
    { name: "due_date", label: "Due date", type: "date" },
    { name: "due_time", label: "Time", type: "time" },
    { name: "account_id", label: "Account", type: "account" },
    { name: "opportunity_id", label: "Deal", type: "opportunity", scopeTo: "account_id" },
    { name: "contact_id", label: "Contact", type: "contact", scopeTo: "account_id" },
    { name: "status", label: "Status", type: "select", options: ACTIVITY_STATUSES, required: true, more: true },
    { name: "description", label: "Details", type: "textarea", more: true },
  ],
  delivery: [
    { name: "account_id", label: "Account", type: "account", required: true, wide: true },
    { name: "opportunity_id", label: "Won deal", type: "opportunity", scopeTo: "account_id", wonOnly: true, wide: true },
    { name: "engagement_type", label: "Engagement type", type: "select", options: ENGAGEMENT_TYPES },
    { name: "stage", label: "Delivery stage", type: "select", options: DELIVERY_STAGES, required: true },
    { name: "owner_id", label: "Delivery owner", type: "person" },
    { name: "handoff_date", label: "Handoff complete", type: "date" },
    { name: "kickoff_date", label: "Kickoff call", type: "date" },
    { name: "retainer_review_date", label: "Retainer review point", type: "date" },
    { name: "distributor", label: "Distributor used", type: "select", options: DISTRIBUTORS, when: (v) => isHardware(v.engagement_type as string) },
    { name: "order_date", label: "Order date", type: "date", when: (v) => isHardware(v.engagement_type as string) },
    { name: "confirmed_lead_time", label: "Confirmed lead time", type: "text", placeholder: "e.g. 5 business days", when: (v) => isHardware(v.engagement_type as string) },
    { name: "installer", label: "Installer", type: "text", when: (v) => isHardware(v.engagement_type as string) },
    { name: "install_date", label: "Install date", type: "date", when: (v) => isHardware(v.engagement_type as string) },
    { name: "warranty_commissioned", label: "Warranty commissioned", type: "select", options: YES_NO, when: (v) => isHardware(v.engagement_type as string) },
    { name: "proposal_template_ver", label: "Proposal template ver.", type: "text", more: true },
    { name: "sow_template_ver", label: "SOW template ver.", type: "text", more: true },
    { name: "notes", label: "Notes", type: "textarea", more: true },
  ],
  issue: [
    { name: "account_id", label: "Account", type: "account", required: true, wide: true },
    { name: "description", label: "What's wrong", type: "textarea", required: true },
    { name: "severity", label: "Severity", type: "select", options: SEVERITIES, required: true },
    { name: "source", label: "Source", type: "select", options: ISSUE_SOURCES },
    { name: "assigned_to", label: "Routed to", type: "person" },
    { name: "status", label: "Status", type: "select", options: ISSUE_STATUSES, required: true },
    { name: "resolution_notes", label: "Resolution notes", type: "textarea", when: (v) => v.status !== "Open" },
    { name: "resolved_on", label: "Date resolved", type: "date", when: (v) => v.status === "Resolved", hint: "Today if left blank" },
    { name: "logged_on", label: "Date logged", type: "date", more: true },
    { name: "opportunity_id", label: "Related deal", type: "opportunity", scopeTo: "account_id", more: true },
    { name: "delivery_id", label: "Related delivery", type: "delivery", scopeTo: "account_id", more: true },
    { name: "project_id", label: "Related project", type: "project", more: true },
  ],
};

const SAVE: Record<Kind, (v: Values, id: string | null) => Promise<Saved>> = {
  account: saveAccount,
  contact: saveContact,
  opportunity: saveOpportunity,
  activity: saveActivity,
  delivery: saveDelivery,
  issue: saveIssue,
};

const DEFAULTS: Record<Kind, (me: string) => Values> = {
  account: (me) => ({ status: "Prospect", owner_id: me }),
  contact: (me) => ({ owner_id: me }),
  opportunity: (me) => ({ stage: "Lead Sourced", owner_id: me, recurring_period: "month" }),
  activity: (me) => ({ type: "Task", status: "Pending", assigned_to: me, due_date: new Date().toISOString().slice(0, 10) }),
  delivery: (me) => ({ stage: "Onboarding", owner_id: me }),
  issue: (me) => ({ severity: "Medium", status: "Open", assigned_to: me }),
};

// Loads a record's current values for the edit window.
async function loadValues(kind: Kind, id: string): Promise<Values | null> {
  const { data } = await db().from(TABLE[kind]).select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const v: Values = {};
  for (const [k, val] of Object.entries(data as Record<string, unknown>)) {
    v[k] = val === null || val === undefined ? null : typeof val === "boolean" ? val : String(val);
  }
  if (kind === "opportunity") {
    const { data: pc } = await db().from("crm_opportunity_contacts").select("contact_id").eq("opportunity_id", id).eq("is_primary", true).maybeSingle();
    v.contact_id = pc?.contact_id ?? null;
  }
  if (typeof v.due_time === "string") v.due_time = v.due_time.slice(0, 5);
  return v;
}

export function CrmProvider({ meId, isAdmin, people, children }: { meId: string; isAdmin: boolean; people: CrmPeople; children: React.ReactNode }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Open | null>(null);
  const [loading, setLoading] = useState(false);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [removing, setRemoving] = useState(false);
  const [wonDeal, setWonDeal] = useState<{ id: string; account_id: string; owner_id: string | null; label: string } | null>(null);
  const [similar, setSimilar] = useState<{ id: string; name: string; archived: boolean }[]>([]);
  const [dupes, setDupes] = useState<{ id: string; name: string }[]>([]);

  const nameOf = useCallback((id: string | null | undefined) => (id ? (people.find((p) => p.id === id)?.name ?? "Former user") : "Nobody"), [people]);

  const open = useCallback(
    async (kind: Kind, id: string | null, initial: Values = {}, go = false) => {
      setSimilar([]);
      setDupes([]);
      if (!id) {
        setCurrent({ kind, id: null, initial: { ...DEFAULTS[kind](meId), ...initial }, go });
        return;
      }
      setLoading(true);
      const v = await loadValues(kind, id);
      setLoading(false);
      if (!v) {
        toast.error("That record no longer exists.");
        return;
      }
      setCurrent({ kind, id, initial: v, go });
    },
    [meId],
  );

  const won = useCallback(async (opportunityId: string) => {
    const [{ data: opp }, { data: existing }] = await Promise.all([
      db().from("crm_opportunities").select("id, account_id, owner_id, title, stage").eq("id", opportunityId).maybeSingle(),
      db().from("crm_deliveries").select("id").eq("opportunity_id", opportunityId).maybeSingle(),
    ]);
    if (!opp || opp.stage !== "Closed Won" || existing) return;
    const { data: acc } = await db().from("crm_accounts").select("name").eq("id", opp.account_id).maybeSingle();
    setWonDeal({ id: opp.id, account_id: opp.account_id, owner_id: opp.owner_id, label: `${acc?.name ?? ""}${opp.title ? ` – ${opp.title}` : ""}` });
  }, []);

  // Duplicate checks while typing a new account or contact.
  const watch = useCallback(
    (values: Values) => {
      if (!current || current.id) return;
      if (current.kind === "account") {
        const name = typeof values.name === "string" ? values.name.trim() : "";
        if (name.length < 3) return setSimilar([]);
        void db().rpc("crm_similar_accounts", { p_name: name }).then(({ data }) => setSimilar((data ?? []).map((a) => ({ id: a.id, name: a.name, archived: a.archived }))));
      }
      if (current.kind === "contact") {
        const email = typeof values.email === "string" ? values.email.trim() : "";
        const first = typeof values.first_name === "string" ? values.first_name.trim() : "";
        const last = typeof values.last_name === "string" ? values.last_name.trim() : "";
        const ors = [email.includes("@") ? `email.ilike.${email.replace(/[,()]/g, "")}` : null, first && last ? `and(first_name.ilike.${first.replace(/[,()]/g, "")},last_name.ilike.${last.replace(/[,()]/g, "")})` : null].filter(Boolean);
        if (!ors.length) return setDupes([]);
        void db().from("crm_contacts").select("id, first_name, last_name").or(ors.join(",")).limit(3).then(({ data }) => setDupes((data ?? []).map((c) => ({ id: c.id, name: `${c.first_name} ${c.last_name}`.trim() }))));
      }
    },
    [current],
  );

  // "Add … as a new account" from a picker, with the duplicate check.
  const quickAccount = useCallback(
    async (name: string): Promise<string | null> => {
      const { data: same } = await db().rpc("crm_similar_accounts", { p_name: name });
      if (same?.length) {
        toast.error(`“${same[0].name}” looks like the same company and is already in the CRM. Search for it instead (or add a different company from Accounts).`);
        return null;
      }
      const res = await saveAccount({ name, status: "Prospect", owner_id: meId }, null);
      if (!res.ok) {
        toast.error(res.error);
        return null;
      }
      toast.success(`Account “${name}” added.`);
      return res.id;
    },
    [meId],
  );

  async function submit(values: Values): Promise<string | null> {
    if (!current) return null;
    const { kind, id, go } = current;
    const wasWon = kind === "opportunity" && current.initial.stage === "Closed Won";
    const res = await SAVE[kind](values, id);
    if (!res.ok) return res.error;
    toast.success(id ? "Saved." : `${NOUN[kind][0].toUpperCase()}${NOUN[kind].slice(1)} added.`);
    if (go && !id && kind !== "activity" && kind !== "issue") router.push(`${PATH[kind]}/${res.id}`);
    else router.refresh();
    if (kind === "opportunity" && values.stage === "Closed Won" && !wasWon) void won(res.id);
    return null;
  }

  const value = useMemo(
    () => ({ meId, isAdmin, people, nameOf, open, won, confirmDelete: (kind: Kind, id: string, label: string, then?: string) => setRemoval({ kind, id, label, then }) }),
    [meId, isAdmin, people, nameOf, open, won],
  );

  const warning =
    current && !current.id && current.kind === "account" && similar.length > 0 ? (
      <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <TriangleAlert className="size-4 text-amber-600" /> This might already be in the CRM:
        </p>
        <ul className="mt-1 list-disc pl-6">
          {similar.map((a) => (
            <li key={a.id}>
              <a href={`/crm/accounts/${a.id}`} className="text-primary underline">
                {a.name}
              </a>
              {a.archived && " (archived)"}
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-muted-foreground">Open it instead, or carry on if it&apos;s a different company.</p>
      </div>
    ) : current && !current.id && current.kind === "contact" && dupes.length > 0 ? (
      <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <TriangleAlert className="size-4 text-amber-600" /> A contact with this name or email already exists:
        </p>
        <ul className="mt-1 list-disc pl-6">
          {dupes.map((c) => (
            <li key={c.id}>
              <a href={`/crm/contacts/${c.id}`} className="text-primary underline">
                {c.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <CrmContext value={value}>
      {children}
      {loading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/10" role="status" aria-label="Loading">
          <Loader2 className="size-6 animate-spin" />
        </div>
      )}
      {current && (
        <RecordDialog
          open={!!current}
          onOpenChange={(o) => !o && setCurrent(null)}
          title={`${current.id ? "Edit" : "New"} ${NOUN[current.kind]}`}
          fields={FIELDS[current.kind]}
          initial={current.initial}
          people={people}
          submitLabel={current.id ? "Save" : `Add ${NOUN[current.kind]}`}
          onSubmit={submit}
          onChange={watch}
          warning={warning}
          onCreateAccount={quickAccount}
        />
      )}

      <Dialog open={!!removal} onOpenChange={(o) => !o && setRemoval(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete this {removal ? NOUN[removal.kind] : ""}?</DialogTitle>
            <DialogDescription>
              “{removal?.label}” will be deleted for everyone.
              {removal?.kind === "contact" && " Their details are removed from the CRM's history too (UK GDPR erasure)."}
              {removal?.kind === "account" && " Its contacts are kept, without a company. Its activities, timeline and email links are deleted with it. Accounts with deals, deliveries or issues can't be deleted: archive them instead."}
              {removal?.kind === "opportunity" && " Its activities are deleted with it. Its delivery record and issues are kept, no longer linked to a deal."}
              {removal?.kind === "delivery" && " Its activities are deleted with it. Its issues are kept."}
              {removal?.kind === "issue" && " Its activities are deleted with it."}
              {" "}This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoval(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={removing}
              onClick={async () => {
                if (!removal) return;
                setRemoving(true);
                const err = await remove(TABLE[removal.kind], removal.id);
                setRemoving(false);
                if (err) {
                  toast.error(err);
                  return;
                }
                toast.success("Deleted.");
                const then = removal.then;
                setRemoval(null);
                if (then) router.push(then);
                else router.refresh();
              }}
            >
              {removing && <Loader2 className="size-4 animate-spin" />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!wonDeal} onOpenChange={(o) => !o && setWonDeal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PartyPopper className="size-5 text-emerald-600" /> Deal won: set up delivery?
            </DialogTitle>
            <DialogDescription>
              {wonDeal?.label} is Closed Won. Add a delivery record to track the handoff, kickoff and delivery stages. (Its owner has been told it needs handing off.)
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWonDeal(null)}>
              Later
            </Button>
            <Button
              onClick={() => {
                if (!wonDeal) return;
                const d = wonDeal;
                setWonDeal(null);
                void open("delivery", null, { account_id: d.account_id, opportunity_id: d.id, owner_id: d.owner_id ?? meId }, true);
              }}
            >
              Set up delivery
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CrmContext>
  );
}
