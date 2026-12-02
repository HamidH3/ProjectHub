"use client";

// The chat's windows: details (people, mute, rename/add/remove/leave for
// groups), security codes, "Make a to-do" from a message, and deleting.
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Bell, BellOff, Loader2, LogOut, ShieldAlert, ShieldCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { ChatMember, ChatSummary, Message, Messenger } from "@/lib/e2ee/messenger";
import type { ChatProject, Contact } from "@/lib/messages";
import { preview } from "@/lib/chat-text";
import { initials } from "@/lib/schedule";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { activityChanged } from "@/components/notifications/activity-context";
import { chatName } from "@/components/messages/chat-list";

// ---------------------------------------------------------------------------
// Security code
// ---------------------------------------------------------------------------
export function SecurityCodeDialog({
  messenger,
  userId,
  name,
  onClose,
  onVerified,
}: {
  messenger: Messenger;
  userId: string | null;
  name: string;
  onClose: () => void;
  onVerified: () => void;
}) {
  const [state, setState] = useState<{ code: string[]; verified: boolean } | null | "loading">("loading");

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    messenger.securityCodeWith(userId).then(
      (r) => alive && setState(r),
      () => alive && setState(null),
    );
    return () => {
      alive = false;
    };
  }, [messenger, userId]);

  async function mark(verified: boolean) {
    if (!userId) return;
    await messenger.markVerified(userId, verified);
    setState((s) => (s && s !== "loading" ? { ...s, verified } : s));
    if (verified) {
      toast.success(`${name} is verified on this device.`);
      onVerified();
    }
  }

  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Security code with {name}</DialogTitle>
          <DialogDescription>
            Compare these numbers with {name} in person or on a call. If they match, nobody (not even the server) is reading your chat.
          </DialogDescription>
        </DialogHeader>
        {state === "loading" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Working it out…
          </p>
        ) : state === null ? (
          <p className="text-sm text-muted-foreground">{name} hasn&apos;t opened Messages yet, so there&apos;s no code to compare.</p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2 rounded-lg bg-muted p-4 text-center font-mono text-lg tracking-wider" aria-label={`Security code: ${state.code.join(" ")}`}>
              {state.code.map((g, i) => (
                <span key={i}>{g}</span>
              ))}
            </div>
            <p className="flex items-center gap-2 text-sm">
              {state.verified ? (
                <>
                  <BadgeCheck className="size-4 text-emerald-600" /> You marked {name} as verified.
                </>
              ) : (
                <>
                  <ShieldCheck className="size-4 text-muted-foreground" /> Not verified yet.
                </>
              )}
            </p>
            <DialogFooter>
              {state.verified ? (
                <Button variant="outline" onClick={() => void mark(false)}>
                  Clear verification
                </Button>
              ) : (
                <Button onClick={() => void mark(true)}>
                  <BadgeCheck className="size-4" /> They match: mark verified
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Chat details
// ---------------------------------------------------------------------------
export function ChatDetailsDialog({
  open,
  onOpenChange,
  chat,
  members,
  meId,
  nameOf,
  contacts,
  muted,
  onMute,
  onShowCode,
  onChanged,
  onLeft,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  chat: ChatSummary;
  members: ChatMember[];
  meId: string;
  nameOf: (id: string | null) => string;
  contacts: Contact[];
  muted: boolean;
  onMute: (muted: boolean) => void;
  onShowCode: (userId: string) => void;
  onChanged: () => void;
  onLeft: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [title, setTitle] = useState(chat.title ?? "");
  const [adding, setAdding] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const isGroup = chat.kind === "group";
  const iAmAdmin = members.some((m) => m.user_id === meId && m.role === "admin");
  const inChat = new Set(members.map((m) => m.user_id));
  const addable = contacts.filter((c) => !inChat.has(c.id));

  async function call(fn: () => PromiseLike<{ error: { message: string } | null }>, done: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) {
      toast.error(error.message.includes("admin") || error.message.includes("can't") ? error.message : "Couldn't do that. Try again.");
      return false;
    }
    toast.success(done);
    onChanged();
    return true;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{chatName(chat)}</DialogTitle>
          <DialogDescription>
            {chat.kind === "project"
              ? "Everyone on this project is in this chat. People join and leave with the project."
              : chat.kind === "group"
                ? "A group chat. Admins can rename it and add or remove people."
                : "A private chat between the two of you."}
          </DialogDescription>
        </DialogHeader>

        {isGroup && iAmAdmin && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) void call(() => supabase.rpc("rename_group_chat", { p_chat: chat.id, p_title: title.trim() }), "Group renamed.");
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="group-title">Group name</Label>
              <Input id="group-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <Button type="submit" variant="outline" disabled={busy || !title.trim() || title.trim() === chat.title}>
              Rename
            </Button>
          </form>
        )}

        <div>
          <h3 className="mb-2 text-sm font-semibold">{members.length} people</h3>
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-2 rounded-md px-1 py-1">
                <span aria-hidden className="inline-flex size-7 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
                  {initials(nameOf(m.user_id))}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {m.user_id === meId ? "You" : nameOf(m.user_id)}
                  {m.role === "admin" && chat.kind === "group" && <span className="ml-1.5 text-xs text-muted-foreground">admin</span>}
                </span>
                {m.user_id !== meId && (
                  <Button variant="ghost" size="sm" onClick={() => onShowCode(m.user_id)}>
                    Security code
                  </Button>
                )}
                {isGroup && iAmAdmin && m.user_id !== meId && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Take ${nameOf(m.user_id)} off the group`}
                    disabled={busy}
                    onClick={() => void call(() => supabase.rpc("remove_chat_member", { p_chat: chat.id, p_user: m.user_id }), `${nameOf(m.user_id)} was taken off the group.`)}
                  >
                    <UserMinus className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>

        {isGroup && iAmAdmin && addable.length > 0 && (
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="add-person">Add someone</Label>
              <select
                id="add-person"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
              >
                <option value="">Choose a person…</option>
                {addable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="outline"
              disabled={busy || !adding}
              onClick={async () => {
                if (await call(() => supabase.rpc("add_chat_members", { p_chat: chat.id, p_members: [adding] }), "Added to the group.")) setAdding("");
              }}
            >
              <UserPlus className="size-4" /> Add
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button variant="outline" onClick={() => onMute(!muted)}>
            {muted ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            {muted ? "Unmute" : "Mute"}
          </Button>
          {isGroup && (
            <Button
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={async () => {
                if (await call(() => supabase.rpc("remove_chat_member", { p_chat: chat.id, p_user: meId }), "You left the group.")) {
                  onOpenChange(false);
                  onLeft();
                }
              }}
            >
              <LogOut className="size-4" /> Leave group
            </Button>
          )}
        </div>
        {muted && <p className="text-xs text-muted-foreground">Muted: this chat doesn&apos;t count towards the Messages badge or pop-ups. @mentions still notify you.</p>}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Key changed warning
// ---------------------------------------------------------------------------
export function KeyChangedBanner({ names, onCheck, onOk }: { names: string[]; onCheck: () => void; onOk: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
      <ShieldAlert className="size-4 shrink-0 text-amber-600" />
      <span className="min-w-0 flex-1">
        {names.join(", ")} {names.length === 1 ? "has" : "have"} a new security code. That&apos;s normal if they started over with a new messages key, but you can check it with them.
      </span>
      <Button size="sm" variant="outline" onClick={onCheck}>
        Check code
      </Button>
      <Button size="sm" variant="ghost" onClick={onOk}>
        OK
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Make a to-do from a message
// ---------------------------------------------------------------------------
export function MakeTodoDialog({
  from,
  onClose,
  chat,
  members,
  meId,
  nameOf,
  projects,
  onMade,
}: {
  from: Message | null;
  onClose: () => void;
  chat: ChatSummary;
  members: ChatMember[];
  meId: string;
  nameOf: (id: string | null) => string;
  projects: ChatProject[];
  onMade: (task: { id: string; projectId: string; title: string }) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assignees, setAssignees] = useState<string[]>([]);
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);

  const [forId, setForId] = useState<string | null>(null);
  if ((from?.id ?? null) !== forId) {
    setForId(from?.id ?? null);
    setTitle(from?.body ? preview(from.body.text, 300) : "");
    setProjectId(chat.project_id ?? projects[0]?.id ?? "");
    const other = chat.kind === "direct" ? members.find((m) => m.user_id !== meId)?.user_id : from?.senderId !== meId ? from?.senderId : undefined;
    setAssignees(other ? [other] : []);
    setDue("");
  }

  async function make(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || !projectId) return;
    setBusy(true);
    const { data, error } = await supabase
      .from("tasks")
      .insert({ project_id: projectId, title: t.slice(0, 300), assignee_ids: assignees, scheduled_date: due || null, description: from?.body?.text ? `From a chat message:\n${from.body.text.slice(0, 4000)}` : null })
      .select("id")
      .single();
    setBusy(false);
    if (error || !data) {
      toast.error(error?.message?.includes("can't open this project") ? "Someone you picked isn't on this project, so the to-do can't be given to them." : "Couldn't make the to-do. Try again.");
      return;
    }
    onMade({ id: data.id, projectId, title: t.slice(0, 300) });
    activityChanged();
    onClose();
  }

  return (
    <Dialog open={!!from} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Make a to-do</DialogTitle>
          <DialogDescription>It&apos;s added to the project&apos;s Tasks, everyone it&apos;s for is notified, and a link is posted in this chat.</DialogDescription>
        </DialogHeader>
        <form onSubmit={make} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="todo-title">To-do</Label>
            <Input id="todo-title" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="todo-project">Project</Label>
            <select id="todo-project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Who it&apos;s for</legend>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {[meId, ...members.map((m) => m.user_id).filter((u) => u !== meId)].map((u) => {
                const on = assignees.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAssignees((cur) => (on ? cur.filter((x) => x !== u) : [...cur, u]))}
                    className={cn("h-8 rounded-full border px-3 text-xs", on ? "border-primary/60 bg-primary/15 font-medium" : "border-border text-muted-foreground hover:text-foreground")}
                  >
                    {on ? "✓ " : ""}
                    {u === meId ? "Me" : nameOf(u)}
                  </button>
                );
              })}
            </div>
            {!assignees.length && <p className="text-xs text-muted-foreground">Nobody in particular. Pick one or more people.</p>}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="todo-due">Due date</Label>
              <Input id="todo-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !title.trim() || !projectId}>
              {busy && <Loader2 className="size-4 animate-spin" />} Make to-do
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------
export function DeleteMessageDialog({ message, onClose, onDelete }: { message: Message | null; onClose: () => void; onDelete: (m: Message) => void }) {
  return (
    <Dialog open={!!message} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete this message?</DialogTitle>
          <DialogDescription>It&apos;s removed for everyone, with any files attached. This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              if (message) onDelete(message);
              onClose();
            }}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
