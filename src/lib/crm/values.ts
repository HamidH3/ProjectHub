// Deal values: a one-off amount and/or a recurring amount, kept apart (the
// tracker mixes them in one cell, e.g. "£2,500 one-off + £250/month").
import type { Period } from "@/lib/crm/options";

export type DealValue = {
  one_off_value: number | null;
  recurring_value: number | null;
  recurring_period: Period | null;
  recurring_term_months: number | null;
};

export type ParsedValue = DealValue & { value_note: string | null; warning: string | null };

const MONEY = /£?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?/i;

function amount(text: string): number | null {
  const m = MONEY.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function periodOf(text: string): Period | null {
  const t = text.toLowerCase();
  if (/(\/|per |a )\s*(month|mo\b|mth)|monthly|\bpcm\b|\bpm\b/.test(t)) return "month";
  if (/(\/|per |a )\s*(quarter|qtr)|quarterly/.test(t)) return "quarter";
  if (/(\/|per |a )\s*(year|yr|annum)|annual|yearly|\bp\.?a\.?\b/.test(t)) return "year";
  return null;
}

/** Reads a tracker "Est. Deal Value (£)" cell. Never guesses silently: anything unclear comes back with a warning. */
export function parseDealValue(cell: unknown): ParsedValue {
  const empty: ParsedValue = { one_off_value: null, recurring_value: null, recurring_period: null, recurring_term_months: null, value_note: null, warning: null };
  if (cell === null || cell === undefined || cell === "") return empty;
  if (typeof cell === "number") {
    return Number.isFinite(cell) && cell >= 0 ? { ...empty, one_off_value: Math.round(cell * 100) / 100 } : { ...empty, value_note: String(cell), warning: "Not a valid amount" };
  }
  const text = String(cell).trim();
  if (!/\d/.test(text)) return { ...empty, value_note: text, warning: text.toUpperCase() === "TBC" ? "Value to be confirmed (TBC)" : "No amount in the value" };

  const out: ParsedValue = { ...empty, value_note: text };
  for (const part of text.split(/\s*\+\s*|\s+plus\s+|\s+and\s+/i)) {
    const range = /£?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:-|–|to)\s*£?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(part);
    const value = range ? Number(range[1].replace(/,/g, "")) : amount(part);
    if (value === null) continue;
    const period = periodOf(part);
    if (range) out.warning = `A range (${range[0].trim()}): the lower figure is used; the full text is kept`;
    if (period) {
      if (out.recurring_value !== null) {
        out.warning = "More than one recurring amount: check the value";
        continue;
      }
      out.recurring_value = value;
      out.recurring_period = period;
    } else if (out.one_off_value === null) {
      out.one_off_value = value;
    } else {
      out.warning = "More than one one-off amount: check the value";
    }
  }
  if (out.one_off_value === null && out.recurring_value === null) out.warning = "Couldn't read an amount";
  return out;
}

const months: Record<Period, number> = { month: 1, quarter: 3, year: 12 };

/** One figure for the pipeline: one-off + recurring over the term (12 months if not set). Same sum as the database's est_value. */
export function totalValue(v: DealValue): number {
  const recurring = v.recurring_value && v.recurring_period ? (v.recurring_value * (v.recurring_term_months ?? 12)) / months[v.recurring_period] : 0;
  return Math.round(((v.one_off_value ?? 0) + recurring) * 100) / 100;
}

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const gbpWhole = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

export function money(n: number | null | undefined, whole = false): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return (whole ? gbpWhole : gbp).format(n);
}

/** Short money for charts and tiles: £1.2k, £34k, £1.5m. */
export function moneyShort(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `£${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
  if (Math.abs(n) >= 10_000) return `£${Math.round(n / 1000)}k`;
  if (Math.abs(n) >= 1000) return `£${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `£${Math.round(n)}`;
}

/** "£2,500 + £250/mo", "£780", "£75/mo for 12 months", or "—". */
export function valueLabel(v: DealValue): string {
  const parts: string[] = [];
  if (v.one_off_value) parts.push(money(v.one_off_value));
  if (v.recurring_value && v.recurring_period) {
    const per = { month: "/mo", quarter: "/qtr", year: "/yr" }[v.recurring_period];
    parts.push(`${money(v.recurring_value)}${per}${v.recurring_term_months ? ` × ${v.recurring_term_months} mo` : ""}`);
  }
  return parts.length ? parts.join(" + ") : "—";
}
