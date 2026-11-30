"use client";

// The sales pipeline as a board: a column per stage. Drag a deal to another
// column (or use the stage menu on its card) to move it. Moving to Closed Lost
// asks for the reason; moving to Closed Won offers to set up delivery.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CLOSE_REASONS, STAGES, STAGE_NUMBER, daysSince, isStaleDeal, type Stage } from "@/lib/crm/options";
import { moneyShort, totalValue, valueLabel } from "@/lib/crm/values";
import { moveOpportunity, problem } from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCrm } from "@/components/crm/crm-provider";

export type BoardDeal = {
  id: string;
  title: string | null;
  stage: Stage;
  accountName: string;
  contactName: string | null;
  owner_id: string | null;
  one_off_value: number | null;
  recurring_value: number | null;
  recurring_period: "month" | "quarter" | "year" | null;
  recurring_term_months: number | null;
  value_note: string | null;
  est_value: number | null;
  next_action: string | null;
  next_action_date: string | null;
  expected_close_date: string | null;
  updated_at: string;
};

const toNextColumn: KeyboardCoordinateGetter = (event, { context }) => {
  const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  const rect = context.collisionRect;
  if (!step || !rect) return undefined;
  event.preventDefault();
  const columns = [...context.droppableRects.values()].sort((a, b) => a.left - b.left);
  const middle = rect.left + rect.width / 2;
  let at = columns.findIndex((c) => middle >= c.left && middle <= c.left + c.width);
  if (at < 0) at = 0;
  const next = columns[Math.min(columns.length - 1, Math.max(0, at + step))];
  return { x: next.left + (next.width - rect.width) / 2, y: next.top + 40 };
};

export function PipelineBoard({ deals: initial, today }: { deals: BoardDeal[]; today: string }) {
  const router = useRouter();
  const { won } = useCrm();
  // Moves show straight away; the page reloads from the database afterwards.
  const [moved, setMoved] = useState<Record<string, Stage>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [losing, setLosing] = useState<{ id: string; label: string } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const deals = useMemo(() => initial.map((d) => (moved[d.id] ? { ...d, stage: moved[d.id] } : d)), [initial, moved]);
  const columns = useMemo(() => STAGES.map((s) => ({ stage: s, deals: deals.filter((d) => d.stage === s) })), [deals]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: toNextColumn }),
  );

  async function move(id: string, to: Stage, closeReason?: string) {
    const deal = deals.find((d) => d.id === id);
    if (!deal || deal.stage === to) return;
    if (to === "Closed Lost" && !closeReason) {
      setReason("");
      setLosing({ id, label: deal.title || deal.accountName });
      return;
    }
    setMoved((m) => ({ ...m, [id]: to }));
    const { data, error } = await moveOpportunity(id, to, to === "Closed Lost" ? closeReason : undefined);
    if (error || !data?.length) {
      setMoved((m) => {
        const rest = { ...m };
        delete rest[id];
        return rest;
      });
      toast.error(error ? problem(error, "Couldn't move the deal.") : "You can't change that deal.");
      return;
    }
    toast.success(`Moved to ${to}.`);
    router.refresh();
    if (to === "Closed Won") void won(id);
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const to = e.over?.id as Stage | undefined;
    if (to) void move(String(e.active.id), to);
  }

  const active = dragging ? deals.find((d) => d.id === dragging) : null;

  return (
    <>
      <DndContext
        id="crm-pipeline"
        sensors={sensors}
        onDragStart={(e) => setDragging(String(e.active.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{
          announcements: {
            onDragStart: ({ active: a }) => `Picked up ${deals.find((d) => d.id === a.id)?.title ?? "deal"}.`,
            onDragOver: ({ over }) => (over ? `Over ${over.id}.` : "Not over a stage."),
            onDragEnd: ({ over }) => (over ? `Dropped on ${over.id}.` : "Put back."),
            onDragCancel: () => "Put back.",
          },
          screenReaderInstructions: { draggable: "To move this deal to another stage, press Space, then the left or right arrow, then Space again. Escape cancels. Or use the stage menu on the card." },
        }}
      >
        <div className="relative -mx-1 grid snap-x grid-flow-col auto-cols-[minmax(250px,1fr)] gap-3 overflow-x-auto px-1 pb-2" data-testid="pipeline-board">
          {columns.map((c) => (
            <Column key={c.stage} stage={c.stage} deals={c.deals} today={today} onMove={move} />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>{active && <DealCard deal={active} today={today} overlay onMove={move} />}</DragOverlay>
      </DndContext>

      <Dialog open={!!losing} onOpenChange={(o) => !o && setLosing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Why was it lost?</DialogTitle>
            <DialogDescription>{losing?.label}: a close reason is needed for a lost deal, so the reports can show why deals are lost.</DialogDescription>
          </DialogHeader>
          <label className="block text-sm">
            <span className="sr-only">Close reason</span>
            <select aria-label="Close reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-2">
              <option value="">Choose a reason…</option>
              {CLOSE_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLosing(null)}>
              Cancel
            </Button>
            <Button
              disabled={!reason || busy}
              onClick={async () => {
                if (!losing) return;
                setBusy(true);
                await move(losing.id, "Closed Lost", reason);
                setBusy(false);
                setLosing(null);
              }}
            >
              {busy && <Loader2 className="size-4 animate-spin" />} Mark as lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Column({ stage, deals, today, onMove }: { stage: Stage; deals: BoardDeal[]; today: string; onMove: (id: string, to: Stage) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const total = deals.reduce((s, d) => s + Number(d.est_value ?? totalValue(d)), 0);
  const closed = stage === "Closed Won" || stage === "Closed Lost";
  return (
    <section
      ref={setNodeRef}
      aria-label={`${stage}: ${deals.length}`}
      className={cn("flex min-h-40 snap-start flex-col rounded-xl border bg-(--sunken) p-2 transition", isOver ? "border-primary/60 bg-primary/5" : "border-border")}
    >
      <h2 className="flex items-center gap-2 px-1.5 pt-1 text-sm font-semibold">
        <span className="text-xs text-muted-foreground tabular-nums">{STAGE_NUMBER[stage]}</span>
        {stage.replace(/^\d+ - /, "")}
        <span className="ml-auto rounded-full bg-(--chip) px-2 text-xs font-medium tabular-nums text-muted-foreground">{deals.length}</span>
      </h2>
      <p className="px-1.5 pb-2 text-xs text-muted-foreground tabular-nums">
        {total ? moneyShort(total) : "£0"}
        {closed ? " · last 90 days" : ""}
      </p>
      <ul className="flex flex-1 flex-col gap-2">
        {deals.map((d) => (
          <DealCard key={d.id} deal={d} today={today} onMove={onMove} />
        ))}
        {deals.length === 0 && <li className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground/80">Drag deals here</li>}
      </ul>
    </section>
  );
}

function DealCard({ deal, today, overlay = false, onMove }: { deal: BoardDeal; today: string; overlay?: boolean; onMove: (id: string, to: Stage) => void }) {
  const { nameOf } = useCrm();
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: deal.id, disabled: overlay });
  const stale = isStaleDeal(deal);
  const open = deal.stage !== "Closed Won" && deal.stage !== "Closed Lost";
  const overdue = open && !!deal.next_action_date && deal.next_action_date < today;
  const { onKeyDown, ...pointer } = (listeners ?? {}) as Record<string, (e: React.SyntheticEvent) => void>;

  return (
    <li
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : pointer)}
      data-testid="deal-card"
      className={cn(
        "rounded-lg border bg-card p-3 shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition",
        stale ? "border-amber-500/60" : "border-(--hairline)",
        isDragging && "opacity-40",
        overlay && "rotate-1 shadow-lg",
        !overlay && "cursor-grab active:cursor-grabbing",
      )}
      style={{ touchAction: "manipulation" }}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link href={`/crm/opportunities/${deal.id}`} className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere] hover:underline" draggable={false}>
            {deal.accountName}
          </Link>
          {deal.title && <p className="line-clamp-2 text-xs text-muted-foreground">{deal.title}</p>}
        </div>
        {!overlay && (
          <button type="button" {...attributes} onKeyDown={onKeyDown} aria-label={`Move ${deal.accountName} (drag)`} className="-mr-1 rounded p-0.5 text-muted-foreground hover:bg-accent">
            <span aria-hidden>⋮⋮</span>
          </button>
        )}
      </div>
      <p className="mt-1.5 text-sm font-semibold tabular-nums">{valueLabel(deal)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {nameOf(deal.owner_id)}
        {deal.contactName ? ` · ${deal.contactName}` : ""}
      </p>
      {open && (
        <p className={cn("mt-1 text-xs", overdue ? "font-medium text-red-700 dark:text-red-400" : deal.next_action ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>
          {deal.next_action ? `Next: ${deal.next_action}${deal.next_action_date ? ` · ${deal.next_action_date.slice(8, 10)}/${deal.next_action_date.slice(5, 7)}` : ""}` : "No next action"}
        </p>
      )}
      {stale && <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">⚠ Stale · not updated for {daysSince(deal.updated_at)} days</p>}
      {!overlay && (
        <label className="mt-2 block" onPointerDown={(e) => e.stopPropagation()}>
          <span className="sr-only">Stage of {deal.accountName}</span>
          <select value={deal.stage} onChange={(e) => onMove(deal.id, e.target.value as Stage)} className="h-7 w-full rounded border border-border bg-background px-1.5 text-xs">
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_NUMBER[s]} {s}
              </option>
            ))}
          </select>
        </label>
      )}
    </li>
  );
}
