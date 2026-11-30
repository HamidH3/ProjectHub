"use client";

// Pieces of the account / deal / delivery pages that act in the browser:
// discussing a record in Messages, emailing, linking projects, ticking off
// activities, archiving.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Check, FolderKanban, Link2, Loader2, Mail, MessageSquare, MessagesSquare, Plus, Search, Unlink, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { db, linkProject, setActivityStatus, setArchived } from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrm } from "@/components/crm/crm-provider";

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
type RecordRef = { type: "account" | "opportunity" | "delivery" | "issue"; id: string; label: string; path: string };
const COLUMN = { account: "account_id", opportunity: "opportunity_id", delivery: "delivery_id", issue: "issue_id" } as const;
const PREFIX = { account: "Account", opportunity: "Deal", delivery: "Delivery", issue: "Issue" } as const;

/** Leaves the text of a first message for the chat about to open (the Messages page picks it up). */
function leaveDraft(chatId: string, record: RecordRef) {
  try {
    sessionStorage.setItem(`ph:draft:${chatId}`, `Re ${PREFIX[record.type].toLowerCase()} ${record.label}: ${window.location.origin}${record.path}\n`);
  } catch {
    // Private browsing: they type it themselves.
  }
}

export function DiscussButton({ record, suggested, existing }: { record: RecordRef; suggested: (string | null)[]; existing: { conversation_id: string; title: string }[] }) {
  const router = useRouter();
  const { meId, people } = useCrm();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const start = () => {
    setPicked(Array.from(new Set(suggested.filter((x): x is string => !!x && x !== meId))));
    setOpen(true);
  };

  async function create() {
    setBusy(true);
    const title = `${PREFIX[record.type]}: ${record.label}`.slice(0, 80);
    const { data: chat, error } = picked.length === 1
      ? await db().rpc("start_direct_chat", { p_other: picked[0] })
      : await db().rpc("create_group_chat", { p_title: title, p_members: picked });
    if (error || !chat) {
      setBusy(false);
      toast.error(error?.message?.includes("can't") ? error.message : "Couldn't start the discussion. Try again.");
      return;
    }
    await db().from("crm_discussions").insert({ conversation_id: chat, [COLUMN[record.type]]: record.id } as never);
    leaveDraft(chat, record);
    setBusy(false);
    router.push(`/messages?chat=${chat}`);
  }

  return (
    <>
      {existing.length > 0 ? (
        <Button size="sm" variant="outline" onClick={() => router.push(`/messages?chat=${existing[0].conversation_id}`)} title={existing[0].title}>
          <MessagesSquare className="size-4" /> Open discussion
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={start}>
          <MessagesSquare className="size-4" /> Discuss
        </Button>
      )}
      {existing.length > 0 && (
        <Button size="sm" variant="ghost" onClick={start} aria-label="Start another discussion">
          <Plus className="size-4" />
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Discuss {record.label}</DialogTitle>
            <DialogDescription>Starts an encrypted chat in Messages, linked to this record, with a link back to it. Pick who should be in it.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label="People">
            {people
              .filter((p) => p.id !== meId)
              .map((p) => {
                const on = picked.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent">
                      <input type="checkbox" checked={on} onChange={() => setPicked((cur) => (on ? cur.filter((x) => x !== p.id) : [...cur, p.id]))} />
                      {p.name}
                    </label>
                  </li>
                );
              })}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy || picked.length === 0} onClick={() => void create()}>
              {busy && <Loader2 className="size-4 animate-spin" />} Start discussion
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function MessagePersonButton({ person, record, label }: { person: string | null; record: RecordRef; label: string }) {
  const router = useRouter();
  const { meId, nameOf } = useCrm();
  const [busy, setBusy] = useState(false);
  if (!person || person === meId) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      title={`Message ${nameOf(person)}`}
      onClick={async () => {
        setBusy(true);
        const { data: chat, error } = await db().rpc("start_direct_chat", { p_other: person });
        setBusy(false);
        if (error || !chat) {
          toast.error("Couldn't open a chat with them. Try again.");
          return;
        }
        leaveDraft(chat, record);
        router.push(`/messages?chat=${chat}`);
      }}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : <MessageSquare className="size-4" />} {label}
    </Button>
  );
}

export function OpenProjectChat({ projectId }: { projectId: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-xs text-primary hover:underline"
      onClick={async () => {
        const { data, error } = await db().rpc("open_project_chat", { p_project: projectId });
        if (error || !data) toast.error("Couldn't open the project's chat.");
        else router.push(`/messages?chat=${data}`);
      }}
    >
      Team chat
    </button>
  );
}

// ---------------------------------------------------------------------------
// Email (opens a new message in Outlook; nothing is sent from ProjectHub)
// ---------------------------------------------------------------------------
export function EmailButton({ to, subject }: { to: string | null; subject: string }) {
  if (!to) return null;
  const web = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to)}&subject=${encodeURIComponent(subject)}`;
  return (
    <span className="inline-flex">
      <a href={`mailto:${to}?subject=${encodeURIComponent(subject)}`} className="inline-flex h-8 items-center gap-1.5 rounded-l-md border border-border px-3 text-sm hover:bg-accent">
        <Mail className="size-4" /> Email
      </a>
      <a href={web} target="_blank" rel="noopener noreferrer" title="Write it in Outlook on the web" className="inline-flex h-8 items-center rounded-r-md border border-l-0 border-border px-2 text-xs hover:bg-accent">
        Outlook web
      </a>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
type Linked = { id: string; name: string | null; color: string | null; canOpen: boolean };
type Table = "crm_account_projects" | "crm_opportunity_projects" | "crm_delivery_projects";

export function ProjectLinks({ table, recordId, linked, canCreate }: { table: Table; recordId: string; linked: (Linked & { direct?: boolean })[]; canCreate?: { name: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<{ id: string; name: string }[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [newName, setNewName] = useState(canCreate?.name ?? "");

  async function load() {
    setOpen(true);
    const { data } = await db().from("projects").select("id, name").is("archived_at", null).order("name").limit(200);
    setProjects(data ?? []);
  }

  async function toggle(projectId: string, on: boolean) {
    setBusy(projectId);
    const err = await linkProject(table, recordId, projectId, on);
    setBusy(null);
    if (err) toast.error(err);
    else router.refresh();
  }

  async function createProject() {
    if (!newName.trim()) return;
    setMaking(true);
    const fd = new FormData();
    fd.set("name", newName.trim());
    const { createProject } = await import("@/actions/projects");
    const res = await createProject(fd);
    if (!res.ok || !("id" in res) || !res.id) {
      setMaking(false);
      toast.error(res.ok ? "Project made, but couldn't link it. Link it from the list." : (res.error ?? "Couldn't make the project."));
      return;
    }
    await toggle(res.id as string, true);
    setMaking(false);
    setOpen(false);
    toast.success("Project made and linked.");
  }

  const shown = useMemo(() => (projects ?? []).filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())), [projects, q]);

  return (
    <div>
      {linked.length === 0 ? (
        <p className="text-sm text-muted-foreground">Not linked to any project.</p>
      ) : (
        <ul className="space-y-1.5">
          {linked.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <FolderKanban className="size-4 shrink-0 text-muted-foreground" />
              {p.canOpen ? (
                <Link href={`/projects/${p.id}`} className="min-w-0 truncate font-medium hover:underline">
                  {p.name}
                </Link>
              ) : (
                <span className="text-muted-foreground">A project you can&apos;t open</span>
              )}
              {p.canOpen && <OpenProjectChat projectId={p.id} />}
              {p.direct === false && <span className="text-xs text-muted-foreground">(via a deal or delivery)</span>}
              {p.canOpen && p.direct !== false && (
                <button type="button" aria-label={`Unlink ${p.name}`} title="Unlink" className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => void toggle(p.id, false)}>
                  {busy === p.id ? <Loader2 className="size-3.5 animate-spin" /> : <Unlink className="size-3.5" />}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => void load()}>
        <Link2 className="size-4" /> Link a project
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Link projects</DialogTitle>
            <DialogDescription>Link existing ProjectHub projects. Only projects you can open are listed.</DialogDescription>
          </DialogHeader>
          <label className="relative block">
            <span className="sr-only">Find a project</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" className="pl-8" />
          </label>
          <ul className="max-h-64 space-y-0.5 overflow-y-auto" aria-label="Projects">
            {projects === null && (
              <li className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading…
              </li>
            )}
            {shown.map((p) => {
              const on = linked.some((l) => l.id === p.id && l.direct !== false);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => void toggle(p.id, !on)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent" aria-pressed={on}>
                    <span className={cn("inline-flex size-4 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{on && <Check className="size-3" />}</span>
                    <span className="truncate">{p.name}</span>
                    {busy === p.id && <Loader2 className="ml-auto size-3.5 animate-spin" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {canCreate && (
            <div className="space-y-1.5 border-t border-border pt-3">
              <Label htmlFor="new-project-name">Or make a new project for this</Label>
              <div className="flex gap-2">
                <Input id="new-project-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <Button variant="outline" disabled={making || !newName.trim()} onClick={() => void createProject()}>
                  {making && <Loader2 className="size-4 animate-spin" />} Make project
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Uses the normal new-project rules (you need permission to create projects).</p>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------
export function ActivityTick({ id, status, title }: { id: string; status: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const done = status === "Completed";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark "${title}" as not done` : `Mark "${title}" as done`}
      disabled={busy || status === "Cancelled"}
      onClick={async () => {
        setBusy(true);
        const { error } = await setActivityStatus(id, done ? "Pending" : "Completed");
        setBusy(false);
        if (error) toast.error("Couldn't change that. Try again.");
        else router.refresh();
      }}
      className={cn("mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border", done ? "border-emerald-600 bg-emerald-600 text-white" : "border-border hover:border-primary")}
    >
      {busy ? <Loader2 className="size-3 animate-spin" /> : done ? <Check className="size-3" /> : null}
    </button>
  );
}

export function OpenActivity({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const { open } = useCrm();
  return (
    <button type="button" onClick={() => open("activity", id)} className={cn("text-left hover:underline", className)}>
      {children}
    </button>
  );
}

export function OpenIssue({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={`/crm/issues?open=${id}`} className={cn("text-left hover:underline", className)}>
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const err = await setArchived(id, !archived);
        setBusy(false);
        if (err) toast.error(err);
        else {
          toast.success(archived ? "Account restored." : "Account archived. It's hidden from lists but kept with its history.");
          router.refresh();
        }
      }}
    >
      {archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />} {archived ? "Restore" : "Archive"}
    </Button>
  );
}

export function RemoveEmailLink({ id }: { id: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Remove this email link"
      className="text-muted-foreground hover:text-destructive"
      onClick={async () => {
        const { error } = await db().from("crm_email_links").delete().eq("id", id);
        if (error) toast.error("Couldn't remove it.");
        else router.refresh();
      }}
    >
      <X className="size-3.5" />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Linking an Outlook email by hand (ProjectHub does not read your mailbox).
// ---------------------------------------------------------------------------
const OUTLOOK_HOSTS = ["outlook.office.com", "outlook.office365.com", "outlook.live.com"];

export function LinkEmailButton({ link }: { link: { account_id?: string | null; contact_id?: string | null; opportunity_id?: string | null } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [subject, setSubject] = useState("");
  const [sender, setSender] = useState("");
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);

  let urlProblem: string | null = null;
  if (url.trim()) {
    try {
      const u = new URL(url.trim());
      if (u.protocol !== "https:" || !OUTLOOK_HOSTS.includes(u.hostname)) urlProblem = "Paste a link from Outlook on the web (outlook.office.com).";
    } catch {
      urlProblem = "That isn't a link.";
    }
  }

  async function save() {
    setBusy(true);
    const web = url.trim() || null;
    const { error } = await db()
      .from("crm_email_links")
      .insert({
        message_id: web ? web.slice(0, 500) : `manual:${crypto.randomUUID()}`,
        web_link: web,
        subject: subject.trim() || null,
        sender: sender.trim() || null,
        sent_at: sent ? new Date(sent).toISOString() : null,
        account_id: link.account_id ?? null,
        contact_id: link.contact_id ?? null,
        opportunity_id: link.opportunity_id ?? null,
      });
    setBusy(false);
    if (error) {
      toast.error("Couldn't link the email. Try again.");
      return;
    }
    setOpen(false);
    setUrl("");
    setSubject("");
    setSender("");
    setSent("");
    router.refresh();
  }

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Link2 className="size-4" /> Link an email
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Link an Outlook email</DialogTitle>
            <DialogDescription>
              In Outlook on the web, open the email, choose “Open in new window”, and copy the address from the browser. ProjectHub keeps the link and the details you type; it never reads your mailbox, and only people who can open that email in Outlook can follow the link.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="email-link">Outlook link (optional)</Label>
              <Input id="email-link" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://outlook.office.com/mail/…" aria-invalid={!!urlProblem} />
              {urlProblem && <p className="text-xs text-destructive">{urlProblem}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="email-subject">Subject</Label>
              <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={500} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="email-sender">From</Label>
                <Input id="email-sender" value={sender} onChange={(e) => setSender(e.target.value)} maxLength={320} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="email-sent">Sent</Label>
                <Input id="email-sent" type="datetime-local" value={sent} onChange={(e) => setSent(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy || !!urlProblem || (!url.trim() && !subject.trim())} onClick={() => void save()}>
              {busy && <Loader2 className="size-4 animate-spin" />} Link email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Opens an activity or issue window when the page is reached from a link (?open=id). */
export function OpenOnLoad({ kind, id }: { kind: "activity" | "issue"; id: string | null }) {
  const { open } = useCrm();
  const router = useRouter();
  useEffect(() => {
    if (!id) return;
    const t = window.setTimeout(() => {
      open(kind, id);
      // Take ?open off the address so a refresh doesn't open it again.
      const u = new URL(window.location.href);
      u.searchParams.delete("open");
      router.replace(`${u.pathname}${u.search}`, { scroll: false });
    }, 0);
    return () => window.clearTimeout(t);
  }, [kind, id, open, router]);
  return null;
}
