"use client";

// The Tasks tab, as a board: a column per status (Open, In progress, Blocked,
// Done), like a kanban board. Drag a card to another column (or use its ⋯
// menu) to change its status; click it to edit it, including its due date.
// Chips filter by when it's due, "Anyone" by who it's for, and the search box
// by words. "List" shows the same to-dos as a table.
import { useMemo, useState } from "react";
import Link from "next/link";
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
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { CalendarDays, GripVertical, LayoutGrid, List, MoreHorizontal, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PRIORITIES,
  STATUSES,
  STATUS_LABEL,
  TASK_FILTERS,
  assignableFor,
  assigneeWords,
  boardColumns,
  compareByDue,
  dueLabel,
  filterTasks,
  isDone,
  type Task,
  type TaskFilter,
  type TaskStatus,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { useSchedule } from "@/components/tasks/schedule-context";
import { Avatars } from "@/components/tasks/assignee";

type View = "board" | "list";

const statusOf = (t: Task): TaskStatus => (isDone(t) ? "done" : t.status);

export function TasksView({ timezone, calendarHref }: { timezone: string; calendarHref: string }) {
  const { today, tasks, team, meId, fixedProjectId, projects, setMeetingDraft, setTaskDraft } = useSchedule();
  const [view, setView] = useState<View>("board");
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [who, setWho] = useState("");
  const [query, setQuery] = useState("");

  const projectId = fixedProjectId ?? projects[0]?.id ?? "";
  const people = assignableFor(team, projectId, meId);
  const shown = useMemo(() => filterTasks(tasks, { filter, who, query, today }), [tasks, filter, who, query, today]);
  const doneCount = tasks.filter(isDone).length;
  const filtered = filter !== "all" || who !== "" || query.trim() !== "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="View" className="inline-flex rounded-lg border border-border bg-card p-0.5">
          {(
            [
              ["board", "Board", LayoutGrid],
              ["list", "List", List],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => setView(key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition",
                view === key ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
        {tasks.length > 0 && (
          <div className="flex items-center gap-2.5 text-xs text-muted-foreground" title="Done out of all to-dos">
            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-(--chip)">
              <span
                className="block h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.round((doneCount / tasks.length) * 100)}%` }}
              />
            </span>
            <span className="tabular-nums">
              {doneCount}/{tasks.length} tasks done
            </span>
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" size="sm" onClick={() => setMeetingDraft({ defaults: { meeting_date: today } })}>
            <Users className="size-4" /> New meeting
          </Button>
          <Link
            href={calendarHref}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm transition hover:bg-accent"
          >
            <CalendarDays className="size-4" /> Calendar
          </Link>
          <Button size="sm" onClick={() => setTaskDraft({ defaults: { status: "open", scheduled_date: null } })}>
            <Plus className="size-4" /> New task
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
          {TASK_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs transition",
                filter === f.key ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                f.key === "overdue" && filter !== f.key && "hover:text-(--danger-soft)",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {people.length > 1 && (
          <select
            aria-label="Who it's for"
            value={who}
            onChange={(e) => setWho(e.target.value)}
            className="h-8 rounded-md border border-border bg-card px-2 text-xs"
          >
            <option value="">Anyone</option>
            <option value={meId}>Me</option>
            {people
              .filter((p) => p.id !== meId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            <option value="none">Nobody (unassigned)</option>
          </select>
        )}
        <label className="relative ml-auto w-full sm:w-56">
          <span className="sr-only">Search tasks</span>
          <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks…"
            className="h-8 w-full rounded-md border border-border bg-card pl-8 pr-2 text-sm outline-none focus-visible:border-ring"
          />
        </label>
      </div>

      {view === "board" ? (
        <Board tasks={shown} timezone={timezone} />
      ) : (
        <TaskTable tasks={shown} timezone={timezone} />
      )}
      {filtered && shown.length === 0 && tasks.length > 0 && (
        <p className="text-center text-sm text-muted-foreground">
          No to-dos match.{" "}
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => {
              setFilter("all");
              setWho("");
              setQuery("");
            }}
          >
            Show all
          </button>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

// With the keyboard, ← and → jump a picked-up card to the next column.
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
function Board({ tasks, timezone }: { tasks: Task[]; timezone: string }) {
  const { updateTask } = useSchedule();
  const columns = useMemo(() => boardColumns(tasks), [tasks]);
  const [dragging, setDragging] = useState<Task | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: toNextColumn }),
  );

  function onDragStart(e: DragStartEvent) {
    setDragging(tasks.find((t) => t.id === e.active.id) ?? null);
  }
  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const task = tasks.find((t) => t.id === e.active.id);
    const to = e.over?.id as TaskStatus | undefined;
    if (task && to && statusOf(task) !== to) void updateTask(task.id, { status: to });
  }

  return (
    <DndContext
      id="task-board"
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up "${tasks.find((t) => t.id === active.id)?.title ?? "to-do"}".`,
          onDragOver: ({ over }) => (over ? `Over ${STATUS_LABEL[over.id as TaskStatus]}.` : "Not over a column."),
          onDragEnd: ({ over }) => (over ? `Moved to ${STATUS_LABEL[over.id as TaskStatus]}.` : "Put back."),
          onDragCancel: () => "Put back.",
        },
        screenReaderInstructions: {
          draggable:
            "To move this to-do to another column, press Space, then the left or right arrow, then Space again. Escape cancels.",
        },
      }}
    >
      <div className="-mx-1 grid snap-x grid-flow-col auto-cols-[minmax(260px,1fr)] gap-3 overflow-x-auto px-1 pb-2">
        {columns.map((c) => (
          <Column key={c.status} status={c.status} label={c.label} color={c.color} tasks={c.tasks} timezone={timezone} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && <Card task={dragging} timezone={timezone} overlay />}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  status,
  label,
  color,
  tasks,
  timezone,
}: {
  status: TaskStatus;
  label: string;
  color: string;
  tasks: Task[];
  timezone: string;
}) {
  const { setTaskDraft } = useSchedule();
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      aria-label={`${label}: ${tasks.length}`}
      className={cn(
        "flex min-h-40 snap-start flex-col rounded-xl border bg-(--sunken) p-2 transition",
        isOver ? "border-primary/60 bg-primary/5" : "border-border",
      )}
    >
      <h2 className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-sm font-semibold">
        <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
        {label}
        <span className="ml-auto rounded-full bg-(--chip) px-2 text-xs font-medium tabular-nums text-muted-foreground">
          {tasks.length}
        </span>
      </h2>
      <ul className="flex flex-1 flex-col gap-2">
        {tasks.map((t) => (
          <Card key={t.id} task={t} timezone={timezone} />
        ))}
        {tasks.length === 0 && (
          <li className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground/80">
            Drag to-dos here
          </li>
        )}
      </ul>
      {status !== "done" && (
        <button
          type="button"
          onClick={() => setTaskDraft({ defaults: { status, scheduled_date: null } })}
          className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition hover:bg-(--hover) hover:text-foreground"
        >
          <Plus className="size-3.5" /> Add task
        </button>
      )}
    </section>
  );
}

function Card({ task, timezone, overlay = false }: { task: Task; timezone: string; overlay?: boolean }) {
  const { today, personOf, meId, setTaskDraft } = useSchedule();
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: task.id, disabled: overlay });
  const done = isDone(task);
  const due = dueLabel(task, today, timezone);
  const priority = task.priority ? PRIORITIES[task.priority] : null;
  // Dragging with the mouse or a finger works anywhere on the card; with the
  // keyboard, from the handle (so Enter on the card still opens it).
  const { onKeyDown, ...pointer } = (listeners ?? {}) as Record<string, (e: React.SyntheticEvent) => void>;

  return (
    <li
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : pointer)}
      className={cn(
        "group relative rounded-lg border border-(--hairline) bg-card shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition",
        isDragging && "opacity-40",
        overlay && "rotate-1 shadow-lg",
        !overlay && "cursor-grab active:cursor-grabbing",
      )}
      style={{ touchAction: "manipulation" }}
    >
      <button
        type="button"
        onClick={() => setTaskDraft({ task })}
        className="block w-full rounded-lg p-3 pr-9 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-start gap-2">
          <span
            aria-hidden
            className="mt-1.5 size-2 shrink-0 rounded-full"
            style={{ backgroundColor: priority?.color ?? "var(--muted-foreground)", opacity: priority ? 1 : 0.4 }}
            title={priority ? `${priority.label} priority` : undefined}
          />
          <span
            className={cn(
              "line-clamp-3 text-sm font-medium leading-5 [overflow-wrap:anywhere]",
              done && "text-muted-foreground",
            )}
          >
            {task.title}
          </span>
        </span>
        {priority && <span className="sr-only">{priority.label} priority.</span>}
        {task.assignee_ids.length > 0 && (
          <span className="mt-2 inline-flex max-w-full items-center rounded-md bg-(--chip) px-1.5 py-0.5 text-[11px] text-muted-foreground">
            <span className="truncate">{assigneeWords(task.assignee_ids, meId, (x) => personOf(x)?.name)}</span>
          </span>
        )}
        <span className="mt-2 flex items-center justify-between gap-2">
          <span
            className={cn(
              "text-xs",
              due.tone === "overdue" ? "font-medium text-(--danger-soft)" : due.tone === "today" ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            {due.text}
          </span>
          <Avatars ids={task.assignee_ids} className="size-6 text-[10px]" />
        </span>
      </button>
      {!overlay && (
        <div className="absolute right-1.5 top-1.5 flex flex-col items-center gap-0.5">
          <CardMenu task={task} />
          <button
            type="button"
            {...attributes}
            onKeyDown={onKeyDown}
            aria-label={`Move "${task.title}" to another column`}
            className="flex size-6 items-center justify-center rounded text-muted-foreground opacity-0 transition hover:bg-accent focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden"
          >
            <GripVertical className="size-3.5" />
          </button>
        </div>
      )}
    </li>
  );
}

function CardMenu({ task }: { task: Task }) {
  const { updateTask, deleteTask, setTaskDraft } = useSchedule();
  const current = statusOf(task);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More options for ${task.title}`}
        onPointerDown={(e) => e.stopPropagation()}
        className="flex size-6 items-center justify-center rounded text-muted-foreground opacity-0 transition hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <div className="px-2 py-1 text-xs text-muted-foreground">Move to</div>
        {STATUSES.filter((s) => s.key !== current).map((s) => (
          <DropdownMenuItem key={s.key} onSelect={() => void updateTask(task.id, { status: s.key })}>
            <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} /> {s.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTaskDraft({ task })}>
          <Pencil className="size-4" /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => void deleteTask(task.id)}>
          <Trash2 className="size-4" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------
// List: the same to-dos as a table, by status then due date.
// ---------------------------------------------------------------------------
function TaskTable({ tasks, timezone }: { tasks: Task[]; timezone: string }) {
  const { today, personOf, meId, updateTask, setTaskDraft } = useSchedule();
  const order = Object.fromEntries(STATUSES.map((s, i) => [s.key, i]));
  const rows = [...tasks].sort((a, b) => order[statusOf(a)] - order[statusOf(b)] || compareByDue(a, b));
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
        No to-dos yet. Press <b>New task</b> to add one.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-(--sunken) text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Task</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Assigned to</th>
            <th className="px-3 py-2 font-medium">Due</th>
            <th className="px-3 py-2 font-medium">Priority</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const due = dueLabel(t, today, timezone);
            return (
              <tr key={t.id} className="border-t border-border hover:bg-(--hover)">
                <td className="max-w-0 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setTaskDraft({ task: t })}
                    className={cn("block w-full truncate text-left font-medium hover:underline", isDone(t) && "text-muted-foreground")}
                  >
                    {t.title}
                  </button>
                </td>
                <td className="px-3 py-2">
                  <select
                    aria-label={`Status of ${t.title}`}
                    value={statusOf(t)}
                    onChange={(e) => void updateTask(t.id, { status: e.target.value as TaskStatus })}
                    className="h-7 rounded-md border border-border bg-transparent px-1.5 text-xs"
                  >
                    {STATUSES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {t.assignee_ids.length ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Avatars ids={t.assignee_ids} />
                      <span className="truncate">{capitalise(assigneeWords(t.assignee_ids, meId, (x) => personOf(x)?.name))}</span>
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td
                  className={cn(
                    "whitespace-nowrap px-3 py-2 text-xs",
                    due.tone === "overdue" ? "text-(--danger-soft)" : due.tone === "today" ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {due.text}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {t.priority ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full" style={{ backgroundColor: PRIORITIES[t.priority].color }} />
                      {PRIORITIES[t.priority].label}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
