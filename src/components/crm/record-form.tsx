"use client";

// One form used by every CRM window (accounts, contacts, deals, activities,
// deliveries, issues). Each window lists its fields; the most-used ones show
// first and the rest sit under "More details", so a new record is quick to add.
import { useEffect, useId, useMemo, useState } from "react";
import { ChevronDown, Loader2, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { db, type Values } from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type CrmPeople = { id: string; name: string }[];

export type Field = {
  name: string;
  label: string;
  type: "text" | "textarea" | "email" | "url" | "tel" | "money" | "number" | "date" | "time" | "select" | "person" | "checkbox" | "account" | "contact" | "opportunity" | "delivery" | "project";
  options?: readonly string[];
  required?: boolean;
  more?: boolean; // under "More details"
  hint?: string;
  placeholder?: string;
  /** Show only when this returns true (e.g. hardware fields). */
  when?: (v: Values) => boolean;
  /** For pickers: only records of this account (the name of the field holding it). */
  scopeTo?: string;
  /** Opportunity picker: only won deals. */
  wonOnly?: boolean;
  noneLabel?: string;
  wide?: boolean;
};

// ---------------------------------------------------------------------------
// Pickers that search the CRM as you type
// ---------------------------------------------------------------------------
type Option = { id: string; label: string; sub?: string };

async function search(kind: Field["type"], q: string, scope: string | null, wonOnly: boolean): Promise<Option[]> {
  const t = `%${q.replace(/[%_,()]/g, " ").trim()}%`;
  if (kind === "account") {
    const { data } = await db().from("crm_accounts").select("id, name, status").is("archived_at", null).ilike("name", t).order("name").limit(20);
    return (data ?? []).map((a) => ({ id: a.id, label: a.name, sub: a.status }));
  }
  if (kind === "contact") {
    let query = db().from("crm_contacts").select("id, first_name, last_name, job_title, account_id").or(`first_name.ilike.${t},last_name.ilike.${t},email.ilike.${t}`).order("last_name").limit(20);
    if (scope) query = query.eq("account_id", scope);
    const { data } = await query;
    return (data ?? []).map((c) => ({ id: c.id, label: `${c.first_name} ${c.last_name}`.trim(), sub: c.job_title ?? undefined }));
  }
  if (kind === "opportunity") {
    let query = db().from("crm_opportunities").select("id, title, stage, account_id").order("updated_at", { ascending: false }).limit(30);
    if (scope) query = query.eq("account_id", scope);
    if (wonOnly) query = query.eq("stage", "Closed Won");
    if (q.trim()) query = query.ilike("title", t);
    const { data } = await query;
    const ids = Array.from(new Set((data ?? []).map((o) => o.account_id)));
    const { data: acc } = ids.length ? await db().from("crm_accounts").select("id, name").in("id", ids) : { data: [] };
    return (data ?? []).map((o) => ({ id: o.id, label: `${acc?.find((a) => a.id === o.account_id)?.name ?? ""}${o.title ? ` – ${o.title}` : ""}`, sub: o.stage }));
  }
  if (kind === "delivery") {
    let query = db().from("crm_deliveries").select("id, engagement_type, stage, account_id").order("updated_at", { ascending: false }).limit(30);
    if (scope) query = query.eq("account_id", scope);
    const { data } = await query;
    return (data ?? []).map((d) => ({ id: d.id, label: d.engagement_type ?? "Delivery", sub: d.stage }));
  }
  if (kind === "project") {
    const { data } = await db().from("projects").select("id, name").is("archived_at", null).ilike("name", t).order("name").limit(30);
    return (data ?? []).map((p) => ({ id: p.id, label: p.name }));
  }
  return [];
}

async function labelOf(kind: Field["type"], id: string): Promise<string> {
  if (kind === "account") return (await db().from("crm_accounts").select("name").eq("id", id).maybeSingle()).data?.name ?? "Account";
  if (kind === "contact") {
    const c = (await db().from("crm_contacts").select("first_name, last_name").eq("id", id).maybeSingle()).data;
    return c ? `${c.first_name} ${c.last_name}`.trim() : "Contact";
  }
  if (kind === "opportunity") {
    const o = (await db().from("crm_opportunities").select("title, account_id").eq("id", id).maybeSingle()).data;
    if (!o) return "Deal";
    const a = (await db().from("crm_accounts").select("name").eq("id", o.account_id).maybeSingle()).data;
    return `${a?.name ?? ""}${o.title ? ` – ${o.title}` : ""}` || "Deal";
  }
  if (kind === "delivery") return (await db().from("crm_deliveries").select("engagement_type").eq("id", id).maybeSingle()).data?.engagement_type ?? "Delivery";
  if (kind === "project") return (await db().from("projects").select("name").eq("id", id).maybeSingle()).data?.name ?? "Project";
  return "Selected";
}

export function RecordPicker({
  id,
  kind,
  value,
  onChange,
  scope,
  wonOnly = false,
  label,
  onCreateAccount,
}: {
  id: string;
  kind: Field["type"];
  value: string | null;
  onChange: (id: string | null, label?: string) => void;
  scope?: string | null;
  wonOnly?: boolean;
  label: string;
  onCreateAccount?: (name: string) => Promise<string | null>;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Option[]>([]);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    if (!value) return;
    let alive = true;
    labelOf(kind, value).then((l) => alive && setShown(l));
    return () => {
      alive = false;
    };
  }, [kind, value]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = window.setTimeout(() => {
      setBusy(true);
      search(kind, query, scope ?? null, wonOnly).then(
        (o) => {
          if (alive) {
            setOptions(o);
            setBusy(false);
          }
        },
        () => alive && setBusy(false),
      );
    }, 200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [open, query, kind, scope, wonOnly]);

  if (value && !open) {
    return (
      <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm">
        <span className="min-w-0 flex-1 truncate">{shown ?? "…"}</span>
        <button type="button" aria-label={`Change ${label}`} className="text-xs text-primary hover:underline" onClick={() => setOpen(true)}>
          Change
        </button>
        <button type="button" aria-label={`Clear ${label}`} className="text-muted-foreground hover:text-foreground" onClick={() => onChange(null)}>
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        autoComplete="off"
        value={query}
        placeholder={`Search ${label.toLowerCase()}…`}
        className="pl-8"
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-lg">
          {busy && options.length === 0 && (
            <li className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Searching…
            </li>
          )}
          {options.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(o.id, o.label);
                  setShown(o.label);
                  setOpen(false);
                  setQuery("");
                }}
                className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <span className="truncate">{o.label}</span>
                {o.sub && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{o.sub}</span>}
              </button>
            </li>
          ))}
          {!busy && options.length === 0 && <li className="px-2 py-1.5 text-sm text-muted-foreground">Nothing found.</li>}
          {kind === "account" && onCreateAccount && query.trim().length > 1 && (
            <li>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={async () => {
                  const made = await onCreateAccount(query.trim());
                  if (made) {
                    onChange(made, query.trim());
                    setShown(query.trim());
                    setOpen(false);
                    setQuery("");
                  }
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm font-medium text-primary hover:bg-accent"
              >
                <Plus className="size-3.5" /> Add “{query.trim()}” as a new account
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------
const selectClass = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

function FieldInput({
  field,
  values,
  set,
  people,
  formId,
  onCreateAccount,
}: {
  field: Field;
  values: Values;
  set: (name: string, v: string | boolean | null) => void;
  people: CrmPeople;
  formId: string;
  onCreateAccount?: (name: string) => Promise<string | null>;
}) {
  const id = `${formId}-${field.name}`;
  const v = values[field.name];
  const str = typeof v === "string" ? v : "";
  const common = { id, name: field.name, required: field.required, "aria-describedby": field.hint ? `${id}-hint` : undefined };
  let input: React.ReactNode;
  switch (field.type) {
    case "textarea":
      input = <Textarea {...common} rows={3} value={str} placeholder={field.placeholder} onChange={(e) => set(field.name, e.target.value)} />;
      break;
    case "select":
      input = (
        <select {...common} className={selectClass} value={str} onChange={(e) => set(field.name, e.target.value || null)}>
          {!field.required && <option value="">{field.noneLabel ?? "—"}</option>}
          {field.options!.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
      break;
    case "person":
      input = (
        <select {...common} className={selectClass} value={str} onChange={(e) => set(field.name, e.target.value || null)}>
          <option value="">{field.noneLabel ?? "Nobody"}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      );
      break;
    case "checkbox":
      input = (
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" id={id} checked={v === true} onChange={(e) => set(field.name, e.target.checked)} />
          {field.placeholder ?? "Yes"}
        </label>
      );
      break;
    case "account":
    case "contact":
    case "opportunity":
    case "delivery":
    case "project":
      input = (
        <RecordPicker
          id={id}
          kind={field.type}
          label={field.label}
          value={str || null}
          scope={field.scopeTo ? ((values[field.scopeTo] as string) ?? null) : null}
          wonOnly={field.wonOnly}
          onChange={(nid) => set(field.name, nid)}
          onCreateAccount={field.type === "account" ? onCreateAccount : undefined}
        />
      );
      break;
    case "money":
      input = (
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">£</span>
          <Input {...common} inputMode="decimal" className="pl-7" value={str} placeholder={field.placeholder ?? "0"} onChange={(e) => set(field.name, e.target.value)} />
        </div>
      );
      break;
    default:
      input = (
        <Input
          {...common}
          type={field.type === "number" ? "number" : field.type}
          value={str}
          placeholder={field.placeholder}
          onChange={(e) => set(field.name, e.target.value)}
        />
      );
  }
  return (
    <div className={cn("space-y-1.5", (field.wide || field.type === "textarea") && "sm:col-span-2")}>
      {field.type !== "checkbox" ? (
        <Label htmlFor={id}>
          {field.label}
          {field.required && <span className="text-destructive"> *</span>}
        </Label>
      ) : (
        <span className="text-sm font-medium">{field.label}</span>
      )}
      {input}
      {field.hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {field.hint}
        </p>
      )}
    </div>
  );
}

export function RecordDialog({
  open,
  onOpenChange,
  title,
  description,
  fields,
  initial,
  people,
  submitLabel = "Save",
  onSubmit,
  warning,
  onChange,
  onCreateAccount,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  fields: Field[];
  initial: Values;
  people: CrmPeople;
  submitLabel?: string;
  onSubmit: (values: Values) => Promise<string | null>;
  warning?: React.ReactNode;
  onChange?: (values: Values) => void;
  onCreateAccount?: (name: string) => Promise<string | null>;
}) {
  const formId = useId();
  const [values, setValues] = useState<Values>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  // Fresh values each time it opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValues(initial);
      setError(null);
      setMore(false);
    }
  }

  const set = (name: string, v: string | boolean | null) => {
    setValues((cur) => {
      const next = { ...cur, [name]: v };
      onChange?.(next);
      return next;
    });
  };

  const visible = useMemo(() => fields.filter((f) => !f.when || f.when(values)), [fields, values]);
  const main = visible.filter((f) => !f.more);
  const extra = visible.filter((f) => f.more);
  const extraFilled = extra.filter((f) => {
    const v = values[f.name];
    return v !== null && v !== undefined && v !== "" && v !== false;
  }).length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const problem = await onSubmit(values);
    setBusy(false);
    if (problem) setError(problem);
    else onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            {main.map((f) => (
              <FieldInput key={f.name} field={f} values={values} set={set} people={people} formId={formId} onCreateAccount={onCreateAccount} />
            ))}
          </div>
          {warning}
          {extra.length > 0 && (
            <div className="rounded-lg border border-border">
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((m) => !m)}
                className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium hover:bg-accent/50"
              >
                <span>
                  More details{extraFilled > 0 && <span className="ml-1.5 text-xs font-normal text-muted-foreground">({extraFilled} filled in)</span>}
                </span>
                <ChevronDown className={cn("size-4 transition", more && "rotate-180")} />
              </button>
              {more && (
                <div className="grid gap-4 border-t border-border p-3 sm:grid-cols-2">
                  {extra.map((f) => (
                    <FieldInput key={f.name} field={f} values={values} set={set} people={people} formId={formId} onCreateAccount={onCreateAccount} />
                  ))}
                </div>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
