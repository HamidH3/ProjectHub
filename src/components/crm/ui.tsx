// Small building blocks shared by the CRM pages (no browser code here).
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEVERITY_TONE, STAGE_TONE, STATUS_TONE, type AccountStatus, type Severity, type Stage } from "@/lib/crm/options";

export type SearchParams = Record<string, string | string[] | undefined>;

/** The same page with some search params changed (null removes one). Page resets unless given. */
export function hrefWith(base: string, params: SearchParams, change: Record<string, string | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val !== undefined && val !== "" && k !== "page") u.set(k, val);
  }
  for (const [k, v] of Object.entries(change)) {
    if (v === null || v === "") u.delete(k);
    else u.set(k, v);
  }
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}

export function Badge({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", className ?? "bg-muted text-muted-foreground")}>
      {children}
    </span>
  );
}

export const StageBadge = ({ stage }: { stage: string }) => <Badge className={STAGE_TONE[stage as Stage]}>{stage}</Badge>;
export const SeverityBadge = ({ severity }: { severity: string }) => <Badge className={SEVERITY_TONE[severity as Severity]}>{severity}</Badge>;
export const StatusBadge = ({ status }: { status: string }) => <Badge className={STATUS_TONE[status as AccountStatus]}>{status}</Badge>;
export const StaleBadge = ({ days }: { days: number }) => (
  <Badge className="bg-amber-500/20 text-amber-800 dark:text-amber-300" title={`Not updated for ${days} days`}>
    ⚠ Stale · {days}d
  </Badge>
);

export function Card({ title, action, children, className, id }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} aria-label={typeof title === "string" ? title : undefined} className={cn("rounded-xl border border-border bg-card", className)}>
      {(title || action) && (
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          {title && <h2 className="text-sm font-semibold">{title}</h2>}
          <div className="ml-auto flex items-center gap-1">{action}</div>
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-muted-foreground">{children}</p>;
}

export function Details({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="text-sm [overflow-wrap:anywhere]">{v === null || v === undefined || v === "" ? <span className="text-muted-foreground">—</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pager({ base, params, page, pages, total }: { base: string; params: SearchParams; page: number; pages: number; total: number }) {
  if (pages <= 1) return <p className="mt-3 text-xs text-muted-foreground">{total} {total === 1 ? "record" : "records"}</p>;
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center gap-2 text-sm">
      <span className="text-xs text-muted-foreground">
        {total} records · page {page} of {pages}
      </span>
      <span className="ml-auto flex gap-1">
        {page > 1 ? (
          <Link href={hrefWith(base, params, { page: String(page - 1) })} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2 hover:bg-accent">
            <ChevronLeft className="size-4" /> Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link href={hrefWith(base, params, { page: String(page + 1) })} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2 hover:bg-accent">
            Next <ChevronRight className="size-4" />
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export const tableClass = "w-full min-w-[640px] text-sm";
export const thClass = "border-b border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
export const tdClass = "border-b border-border px-3 py-2 align-top";

export function fmtDate(d: string | null | undefined, tz = "Europe/London"): string {
  if (!d) return "—";
  const date = d.length === 10 ? new Date(`${d}T12:00:00Z`) : new Date(d);
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function fmtDateTime(d: string | null | undefined, tz = "Europe/London"): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}
