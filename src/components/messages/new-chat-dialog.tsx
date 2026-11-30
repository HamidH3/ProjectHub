"use client";

// Start a chat: pick one person (a one-to-one chat), several (a group, which
// needs a name), or open a project's chat (everyone on the project).
import { useMemo, useState } from "react";
import { Check, Hash, Loader2, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { ChatSummary } from "@/lib/e2ee/messenger";
import type { ChatProject, Contact } from "@/lib/messages";
import { initials } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProjectDot } from "@/components/projects/project-dot";

type Tab = "people" | "project";

export function NewChatDialog({
  open,
  onOpenChange,
  contacts,
  projects,
  chats,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contacts: Contact[];
  projects: ChatProject[];
  chats: ChatSummary[];
  onStarted: (chatId: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("people");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [busy, setBusy] = useState(false);

  function reset(next: boolean) {
    if (!next) {
      setQuery("");
      setPicked([]);
      setGroupName("");
      setTab("people");
    }
    onOpenChange(next);
  }

  const q = query.trim().toLowerCase();
  const shown = contacts.filter((c) => !q || c.name.toLowerCase().includes(q));
  const group = picked.length > 1;
  const canStart = !busy && picked.length > 0 && (!group || groupName.trim().length > 0);

  async function start() {
    if (!canStart) return;
    setBusy(true);
    const res = group
      ? await supabase.rpc("create_group_chat", { p_title: groupName.trim(), p_members: picked })
      : await supabase.rpc("start_direct_chat", { p_other: picked[0] });
    setBusy(false);
    if (res.error || !res.data) {
      toast.error(res.error?.message?.includes("can't") ? res.error.message : "Couldn't start the chat. Try again.");
      return;
    }
    reset(false);
    onStarted(res.data);
  }

  async function openProject(projectId: string) {
    setBusy(true);
    const res = await supabase.rpc("open_project_chat", { p_project: projectId });
    setBusy(false);
    if (res.error || !res.data) {
      toast.error("Couldn't open that project's chat. Try again.");
      return;
    }
    reset(false);
    onStarted(res.data);
  }

  const projectChat = (id: string) => chats.some((c) => c.project_id === id);

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New chat</DialogTitle>
          <DialogDescription>Pick one person for a private chat, several for a group, or open a project&apos;s chat.</DialogDescription>
        </DialogHeader>

        <div role="tablist" aria-label="Kind of chat" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(["people", "project"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium transition", tab === t ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {t === "people" ? "People" : "Project chat"}
            </button>
          ))}
        </div>

        {tab === "people" ? (
          <div className="space-y-3">
            <label className="relative block">
              <span className="sr-only">Find people</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find people" className="pl-8" />
            </label>
            <ul className="max-h-64 overflow-y-auto rounded-lg border border-border" aria-label="People you can message">
              {shown.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent"
                    >
                      <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                        {initials(c.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{c.name}</span>
                        {!c.hasKey && <span className="block text-xs text-muted-foreground">Hasn&apos;t opened Messages yet: they can read once they do</span>}
                      </span>
                      <span aria-hidden className={cn("inline-flex size-5 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                        {on && <Check className="size-3.5" />}
                      </span>
                    </button>
                  </li>
                );
              })}
              {shown.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {contacts.length ? "Nobody matches." : "You can message people you share a project with. Nobody yet."}
                </li>
              )}
            </ul>
            {group && (
              <div className="space-y-1.5">
                <Label htmlFor="group-name">Group name</Label>
                <Input id="group-name" value={groupName} maxLength={80} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Launch team" />
              </div>
            )}
            <Button className="w-full" disabled={!canStart} onClick={() => void start()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : group ? <Users className="size-4" /> : null}
              {picked.length === 0 ? "Pick someone" : group ? `Create group (${picked.length + 1} people)` : "Open chat"}
            </Button>
          </div>
        ) : (
          <ul className="max-h-80 overflow-y-auto rounded-lg border border-border" aria-label="Your projects">
            {projects.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={busy} onClick={() => void openProject(p.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent">
                  <ProjectDot color={p.color} className="size-3" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{projectChat(p.id) ? "Open" : "Start"}</span>
                </button>
              </li>
            ))}
            {projects.length === 0 && (
              <li className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                <Hash className="size-4" /> You&apos;re not on any projects yet.
              </li>
            )}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
