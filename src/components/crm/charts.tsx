// Simple, accessible charts drawn by the app itself (no chart library): bars in
// one colour, every value written next to its bar, a tooltip on hover, and
// each bar can link to the matching records.
import Link from "next/link";
import { cn } from "@/lib/utils";
import { moneyShort, money } from "@/lib/crm/values";

export type BarItem = { label: string; count: number; value?: number; href?: string; tone?: string };

/** Horizontal bars. `measure` picks what the bar length shows. */
export function BarList({ items, measure = "count", empty = "Nothing yet.", label }: { items: BarItem[]; measure?: "count" | "value"; empty?: string; label: string }) {
  const max = Math.max(1, ...items.map((i) => (measure === "value" ? (i.value ?? 0) : i.count)));
  if (!items.some((i) => i.count > 0 || (i.value ?? 0) > 0)) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2" aria-label={label}>
      {items.map((i) => {
        const n = measure === "value" ? (i.value ?? 0) : i.count;
        const pct = Math.max(n > 0 ? 2 : 0, Math.round((n / max) * 100));
        const text = measure === "value" ? `${money(i.value ?? 0, true)} · ${i.count}` : `${i.count}${i.value ? ` · ${moneyShort(i.value)}` : ""}`;
        const row = (
          <>
            <span className="w-36 shrink-0 truncate text-xs text-muted-foreground sm:w-44" title={i.label}>
              {i.label}
            </span>
            <span className="relative h-5 min-w-0 flex-1 rounded bg-muted/60">
              <span className={cn("absolute inset-y-0 left-0 rounded", i.tone ?? "bg-primary/80")} style={{ width: `${pct}%` }} />
            </span>
            <span className="w-24 shrink-0 text-right text-xs tabular-nums">{text}</span>
          </>
        );
        const tip = `${i.label}: ${i.count} ${i.count === 1 ? "record" : "records"}${i.value !== undefined ? `, ${money(i.value, true)}` : ""}`;
        return (
          <li key={i.label}>
            {i.href ? (
              <Link href={i.href} title={tip} aria-label={tip} className="flex items-center gap-2 rounded outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/50">
                {row}
              </Link>
            ) : (
              <div title={tip} aria-label={tip} className="flex items-center gap-2">
                {row}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Columns by month (e.g. won value), with the counts underneath. */
export function MonthColumns({ months, label }: { months: { month: string; value: number; won: number; lost: number }[]; label: string }) {
  const max = Math.max(1, ...months.map((m) => m.value));
  const fmt = (ym: string) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
  if (!months.length) return <p className="py-2 text-sm text-muted-foreground">No closed deals yet.</p>;
  return (
    <div role="img" aria-label={`${label}: ${months.map((m) => `${fmt(m.month)} ${money(m.value, true)}, ${m.won} won, ${m.lost} lost`).join("; ")}`}>
      <div className="flex h-36 items-end gap-1.5 border-b border-border">
        {months.map((m) => (
          <div key={m.month} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${fmt(m.month)}: ${money(m.value, true)} won (${m.won} won, ${m.lost} lost)`}>
            {m.value > 0 && <span className="mb-0.5 text-center text-[10px] text-muted-foreground tabular-nums">{moneyShort(m.value)}</span>}
            <div className="rounded-t bg-primary/80 transition group-hover:bg-primary" style={{ height: `${Math.round((m.value / max) * 100)}%`, minHeight: m.value > 0 ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {months.map((m) => (
          <div key={m.month} className="min-w-0 flex-1 text-center text-[10px] text-muted-foreground">
            <div>{fmt(m.month)}</div>
            <div className="tabular-nums">
              {m.won}/{m.lost}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Bar: value won. Underneath: deals won / lost.</p>
    </div>
  );
}

export function Stat({ label, value, href, tone, sub }: { label: string; value: string | number; href?: string; tone?: "warn" | "bad"; sub?: string }) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "warn" && "text-amber-600 dark:text-amber-400", tone === "bad" && "text-destructive")}>{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-xl border border-border bg-card p-4 outline-none transition hover:border-primary/50 hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring/50">
      {body}
    </Link>
  ) : (
    <div className="rounded-xl border border-border bg-card p-4">{body}</div>
  );
}
