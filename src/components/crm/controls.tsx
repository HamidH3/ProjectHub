"use client";

// Buttons and filters the CRM pages use (they need the browser).
import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Values } from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { useCrm, type Kind } from "@/components/crm/crm-provider";

export function NewButton({ kind, label, initial, go = true, variant = "default", size = "sm", className }: { kind: Kind; label: string; initial?: Values; go?: boolean; variant?: "default" | "outline" | "ghost"; size?: "sm" | "default"; className?: string }) {
  const { open } = useCrm();
  return (
    <Button size={size} variant={variant} className={className} onClick={() => open(kind, null, initial, go)}>
      <Plus className="size-4" /> {label}
    </Button>
  );
}

export function EditButton({ kind, id, label = "Edit", variant = "outline" }: { kind: Kind; id: string; label?: string; variant?: "outline" | "ghost" }) {
  const { open } = useCrm();
  return (
    <Button size="sm" variant={variant} onClick={() => open(kind, id)} aria-label={label === "Edit" ? undefined : label}>
      <Pencil className="size-4" /> {label}
    </Button>
  );
}

export function DeleteButton({ kind, id, label, then }: { kind: Kind; id: string; label: string; then?: string }) {
  const { confirmDelete } = useCrm();
  return (
    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => confirmDelete(kind, id, label, then)}>
      <Trash2 className="size-4" /> Delete
    </Button>
  );
}

/** A row of filters kept in the address (so they survive reloads and can be shared). */
export function Filters({
  search,
  selects,
  toggles,
  dates,
}: {
  dates?: { name: string; label: string }[];
  search?: string;
  selects?: { name: string; label: string; options: readonly (string | { value: string; label: string })[]; all?: string }[];
  toggles?: { name: string; label: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const update = (changes: Record<string, string | null>) => {
    const u = new URLSearchParams(params.toString());
    u.delete("page");
    for (const [k, v] of Object.entries(changes)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    start(() => router.replace(`${pathname}${u.toString() ? `?${u}` : ""}`, { scroll: false }));
  };

  // Search as you type (after a pause).
  useEffect(() => {
    if ((params.get("q") ?? "") === q) return;
    const t = window.setTimeout(() => update({ q: q.trim() || null }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" role="search">
      {search && (
        <label className="relative min-w-48 flex-1 sm:max-w-xs">
          <span className="sr-only">{search}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={search}
            className="h-9 w-full rounded-md border border-border bg-background pr-2 pl-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </label>
      )}
      {selects?.map((s) => (
        <label key={s.name} className="text-sm">
          <span className="sr-only">{s.label}</span>
          <select
            aria-label={s.label}
            value={params.get(s.name) ?? ""}
            onChange={(e) => update({ [s.name]: e.target.value || null })}
            className={cn("h-9 rounded-md border border-border bg-background px-2 text-sm", params.get(s.name) && "border-primary")}
          >
            <option value="">{s.all ?? `All ${s.label.toLowerCase()}`}</option>
            {s.options.map((o) => {
              const v = typeof o === "string" ? o : o.value;
              const l = typeof o === "string" ? o : o.label;
              return (
                <option key={v} value={v}>
                  {l}
                </option>
              );
            })}
          </select>
        </label>
      ))}
      {dates?.map((d) => (
        <label key={d.name} className="flex items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">{d.label}</span>
          <input
            type="date"
            value={params.get(d.name) ?? ""}
            onChange={(e) => update({ [d.name]: e.target.value || null })}
            className={cn("h-9 rounded-md border border-border bg-background px-2 text-sm", params.get(d.name) && "border-primary")}
          />
        </label>
      ))}
      {toggles?.map((t) => {
        const on = params.get(t.name) === "1";
        return (
          <button
            key={t.name}
            type="button"
            aria-pressed={on}
            onClick={() => update({ [t.name]: on ? null : "1" })}
            className={cn("h-9 rounded-full border border-border px-3 text-sm transition hover:bg-accent", on && "border-primary bg-primary/10")}
          >
            {t.label}
          </button>
        );
      })}
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
    </div>
  );
}
