"use client";

// Messages security: change your messages passphrase, or lock messages on this
// device (e.g. a shared computer). Locking forgets the key here only.
import { useState } from "react";
import { Loader2, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { MIN_PASSPHRASE } from "@/lib/e2ee/crypto";
import type { Messenger } from "@/lib/e2ee/messenger";
import { MESSAGES_LOCKED_EVENT } from "@/components/notifications/activity-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PassphraseDialog({
  open,
  onOpenChange,
  messenger,
  onLocked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messenger: Messenger;
  onLocked: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function close(o: boolean) {
    if (!o) {
      setCurrent("");
      setNext("");
      setAgain("");
      setProblem(null);
    }
    onOpenChange(o);
  }

  const ok = current.length > 0 && next.length >= MIN_PASSPHRASE && next === again && !busy;

  async function change(e: React.FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setProblem(null);
    try {
      await messenger.changePassphrase(current, next);
      toast.success("Messages passphrase changed. Use the new one on new devices.");
      close(false);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't change it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Messages security</DialogTitle>
          <DialogDescription>Your messages key stays on your devices. The passphrase unlocks it on a new one.</DialogDescription>
        </DialogHeader>
        <form onSubmit={change} className="space-y-3">
          <h3 className="text-sm font-semibold">Change passphrase</h3>
          <div className="space-y-1.5">
            <Label htmlFor="pp-current">Current passphrase</Label>
            <Input id="pp-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pp-next">New passphrase</Label>
            <Input id="pp-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            <p className="text-xs text-muted-foreground">At least {MIN_PASSPHRASE} characters.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pp-again">New passphrase again</Label>
            <Input id="pp-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            {again && again !== next && <p className="text-xs text-destructive">These don&apos;t match.</p>}
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <Button type="submit" disabled={!ok}>
            {busy && <Loader2 className="size-4 animate-spin" />} Change passphrase
          </Button>
        </form>
        <div className="border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Lock on this device</h3>
          <p className="mt-1 text-sm text-muted-foreground">Removes your messages key from this browser. You&apos;ll need your passphrase to open Messages here again.</p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={async () => {
              await messenger.lock();
              window.dispatchEvent(new Event(MESSAGES_LOCKED_EVENT));
              onLocked();
            }}
          >
            <LockKeyhole className="size-4" /> Lock messages here
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
