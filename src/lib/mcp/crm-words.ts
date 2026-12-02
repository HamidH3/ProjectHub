// Small pure helpers for the CRM tools of the Claude connector (tested in tests/unit/mcp-crm.test.ts).
import { STAGES, STAGE_NUMBER, type Stage } from "@/lib/crm/options";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Matches what Claude wrote to one of a dropdown's exact options, forgivingly:
 * case, spaces and punctuation don't matter ("closed won", "Hardware bundled"), and a unique
 * start or part of an option is enough ("proposal", "SOC"). Returns the exact option, or an error
 * listing the options.
 */
export function matchOption<T extends string>(value: unknown, options: readonly T[], what: string): { value: T } | { error: string } {
  const text = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  if (!text) return { error: `Say which ${what}. Options: ${options.join(", ")}.` };
  const q = squash(text);
  const exact = options.find((o) => squash(o) === q);
  if (exact) return { value: exact };
  const starts = options.filter((o) => squash(o).startsWith(q));
  if (starts.length === 1) return { value: starts[0] };
  const parts = options.filter((o) => squash(o).includes(q));
  if (parts.length === 1) return { value: parts[0] };
  const some = starts.length > 1 ? starts : parts;
  return {
    error: some.length > 1 ? `"${text}" could be ${some.join(" or ")}. Which ${what}?` : `"${text}" isn't a ${what}. Options: ${options.join(", ")}.`,
  };
}

/** A deal stage, also by its number in the tracker ("4" or "4. Proposal Sent"). */
export function matchStage(value: unknown): { value: Stage } | { error: string } {
  const text = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  const num = /^(\d)\b\.?\s*(.*)$/.exec(text);
  if (num) {
    const byNumber = STAGES.find((s) => STAGE_NUMBER[s].startsWith(num[1]));
    if (byNumber && (!num[2] || squash(byNumber).includes(squash(num[2])))) return { value: byNumber };
    if (num[2]) return matchOption(num[2], STAGES, "stage"); // number and name disagree: go by the name
  }
  return matchOption(text, STAGES, "stage");
}

/** True for a record id (a UUID), false for a name. */
export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.trim());

/** Text Claude sends for a long field, trimmed and capped. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.replace(/\r\n?/g, "\n").trim();
  return t ? t.slice(0, max) : null;
}

/** Adds a dated line to existing notes, instead of replacing them. */
export function appendNote(existing: string | null, added: string, today: string, max = 20000): string {
  const line = `${today}: ${added.trim()}`;
  return (existing?.trim() ? `${existing.trim()}\n${line}` : line).slice(-max);
}

/** Escapes % and _ for an ilike search, so they're matched as themselves. */
export const likeText = (s: string) => `%${s.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
