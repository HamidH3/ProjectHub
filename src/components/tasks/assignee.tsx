"use client";

// Who a to-do is for (one person, several, or nobody in particular): the badge on each to-do,
// the overlapping initials on board cards, and the pickers.
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Users } from "lucide-react";
import { assignableFor, assigneeWords, initials } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { useSchedule } from "@/components/tasks/schedule-context";

// A round badge with someone's initials. Yours is orange so it stands out.
export function Avatar({ name, mine, className }: { name: string; mine: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold",
        mine ? "bg-primary text-primary-foreground" : "bg-[#e8e8e8] text-[#1a1a1a]",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Overlapping initials, you first; "+2" when there are more than `max`. */
export function Avatars({ ids, max = 3, className }: { ids: readonly string[]; max?: number; className?: string }) {
  const { personOf, meId } = useSchedule();
  if (!ids.length) return null;
  const ordered = [...ids].sort((a, b) => Number(b === meId) - Number(a === meId));
  const shown = ordered.slice(0, ordered.length > max ? max - 1 : max);
  const more = ordered.length - shown.length;
  return (
    <span aria-hidden className="flex items-center -space-x-1.5">
      {shown.map((id) => (
        <Avatar key={id} name={personOf(id)?.name ?? "?"} mine={id === meId} className={cn("ring-2 ring-card", className)} />
      ))}
      {more > 0 && (
        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full bg-(--chip) text-[9px] font-semibold text-foreground ring-2 ring-card", className)}>+{more}</span>
      )}
    </span>
  );
}

/** "For you" / "For Sanna" / "For you and Sanna". Nothing when it's for nobody in particular. */
export function AssigneeBadge({ ids }: { ids: readonly string[] }) {
  const { personOf, meId } = useSchedule();
  if (!ids.length) return null;
  const mine = ids.includes(meId);
  const words = assigneeWords(ids, meId, (id) => personOf(id)?.name);
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-xs font-medium",
        mine ? "bg-primary/20 text-primary" : "bg-(--chip) text-foreground",
      )}
      title={ids.length > 1 ? `For ${assigneeWords(ids, meId, (id) => personOf(id)?.name, 99)}` : undefined}
    >
      <Avatars ids={ids} className="size-[18px]" />
      <span className="truncate">For {words}</span>
    </span>
  );
}

/** "Nobody in particular", "Me", "Sam", "Me and Sam", "3 people": the picker's button text. */
function summary(ids: readonly string[], meId: string, nameOf: (id: string) => string | undefined, empty: string) {
  if (!ids.length) return empty;
  if (ids.length > 2) return `${ids.length} people`;
  const w = assigneeWords(ids, meId, nameOf);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/**
 * Pick who a to-do is for: any number of people on the project (or nobody).
 * "chips" shows everyone as buttons to tick (the to-do window); "menu" is a compact button that
 * opens the same list (the quick-add bar).
 */
export function AssigneesPicker({
  projectId,
  value,
  onChange,
  variant = "chips",
  id,
  className,
  emptyLabel = "Nobody in particular",
}: {
  projectId: string;
  value: string[];
  onChange: (ids: string[]) => void;
  variant?: "chips" | "menu";
  id?: string;
  className?: string;
  emptyLabel?: string;
}) {
  const { team, meId, personOf } = useSchedule();
  const people = assignableFor(team, projectId, meId);
  const toggle = (pid: string) => onChange(value.includes(pid) ? value.filter((x) => x !== pid) : [...value, pid]);
  const label = (p: (typeof people)[number]) => (p.id === meId ? "Me" : p.isAdmin ? `${p.name} (admin)` : p.name);

  const list = (
    <>
      {people.map((p) => {
        const on = value.includes(p.id);
        return variant === "chips" ? (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(p.id)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border py-0.5 pr-3 pl-1 text-xs transition",
              on ? "border-primary/60 bg-primary/15 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            <Avatar name={p.name} mine={p.id === meId} className="size-6 text-[10px]" />
            {label(p)}
            {on && <Check className="size-3.5 text-primary" />}
          </button>
        ) : (
          <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent">
            <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="accent-(--primary)" />
            <Avatar name={p.name} mine={p.id === meId} />
            <span className="truncate">{label(p)}</span>
          </label>
        );
      })}
    </>
  );

  if (variant === "chips") {
    return (
      <div id={id} role="group" aria-label="People it's for" className={cn("flex flex-wrap gap-1.5", className)}>
        {people.length ? list : <span className="text-sm text-muted-foreground">Nobody else is on this project.</span>}
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="h-8 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground">
            Clear
          </button>
        )}
      </div>
    );
  }
  return <MenuPicker id={id} className={className} text={summary(value, meId, (x) => personOf(x)?.name, emptyLabel)} empty={!value.length} onClear={value.length ? () => onChange([]) : undefined}>{list}</MenuPicker>;
}

function MenuPicker({ id, className, text, empty, onClear, children }: { id?: string; className?: string; text: string; empty: boolean; onClear?: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        id={id}
        type="button"
        aria-label={`Assign to: ${text}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cn("flex h-8 w-full items-center gap-1.5 rounded-md border border-input bg-background px-2 text-xs", empty && "text-muted-foreground", className)}
      >
        <Users className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{text}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </button>
      {open && (
        <div id={panelId} role="group" aria-label="People to assign" className="absolute right-0 z-50 mt-1 max-h-72 w-60 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-lg">
          {children}
          {onClear && (
            <button type="button" onClick={onClear} className="mt-1 w-full rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent">
              Nobody in particular
            </button>
          )}
        </div>
      )}
    </div>
  );
}
