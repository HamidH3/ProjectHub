"use client";

// Before Messages opens: set up secure messages (first time), or unlock them on
// this device with your messages passphrase. "Start over" makes a new key if
// the passphrase is forgotten (older messages then can't be read).
import { useState } from "react";
import { KeyRound, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { E2eeError, MIN_PASSPHRASE } from "@/lib/e2ee/crypto";
import type { KeyState, Messenger } from "@/lib/e2ee/messenger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "setup" | "unlock" | "reset";

export function KeyGate({ messenger, state, onReady }: { messenger: Messenger; state: Exclude<KeyState, "ready">; onReady: () => void }) {
  const [mode, setMode] = useState<Mode>(state === "new" ? "setup" : "unlock");
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [understood, setUnderstood] = useState(false);

  const making = mode !== "unlock";
  const tooShort = pass.length > 0 && pass.length < MIN_PASSPHRASE;
  const mismatch = making && again.length > 0 && again !== pass;
  const canSubmit = !busy && pass.length >= MIN_PASSPHRASE && (!making || (again === pass && (mode === "setup" || understood)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setProblem(null);
    try {
      if (making) await messenger.setUp(pass);
      else await messenger.unlock(pass);
      setPass("");
      setAgain("");
      onReady();
    } catch (err) {
      setProblem(err instanceof E2eeError || err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center p-5">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm" aria-labelledby="key-gate-title">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-full bg-primary/15 text-primary">
            {mode === "unlock" ? <LockKeyhole className="size-5" /> : <ShieldCheck className="size-5" />}
          </span>
          <h1 id="key-gate-title" className="text-xl font-semibold tracking-tight">
            {mode === "setup" ? "Set up secure messages" : mode === "reset" ? "Start over with a new key" : "Unlock your messages"}
          </h1>
        </div>

        {mode === "setup" && (
          <div className="mt-4 space-y-2 text-sm text-muted-foreground">
            <p>Messages and files here are <b className="text-foreground">end-to-end encrypted</b>: they&apos;re scrambled in your browser and only the people in the chat can read them. Not even whoever runs ProjectHub can.</p>
            <p>Choose a <b className="text-foreground">messages passphrase</b> (separate from your password). You&apos;ll need it once on each new device or browser. Nobody can reset it for you.</p>
          </div>
        )}
        {mode === "unlock" && (
          <p className="mt-4 text-sm text-muted-foreground">
            This browser hasn&apos;t opened your messages before (or was locked). Enter your messages passphrase. It never leaves this device.
          </p>
        )}
        {mode === "reset" && (
          <div role="alert" className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            A new key can&apos;t open anything sent before. Your chats stay, and new messages will work, but older messages will show as &quot;can&apos;t be opened&quot; for you. Your teammates will see that your security code changed.
          </div>
        )}

        <div className="mt-5 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="passphrase">{making ? "New messages passphrase" : "Messages passphrase"}</Label>
            <Input
              id="passphrase"
              type="password"
              autoComplete={making ? "new-password" : "current-password"}
              autoFocus
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              aria-invalid={tooShort || undefined}
              aria-describedby="passphrase-hint"
            />
            <p id="passphrase-hint" className={tooShort ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {making ? `At least ${MIN_PASSPHRASE} characters. A few unrelated words work well.` : "Not your sign-in password, unless you chose the same."}
            </p>
          </div>
          {making && (
            <div className="space-y-1.5">
              <Label htmlFor="passphrase-again">Type it again</Label>
              <Input
                id="passphrase-again"
                type="password"
                autoComplete="new-password"
                value={again}
                onChange={(e) => setAgain(e.target.value)}
                aria-invalid={mismatch || undefined}
              />
              {mismatch && <p className="text-xs text-destructive">These don&apos;t match.</p>}
            </div>
          )}
          {mode === "reset" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              I understand I won&apos;t be able to read older messages.
            </label>
          )}
        </div>

        {problem && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {problem}
          </p>
        )}

        <Button type="submit" className="mt-5 w-full" disabled={!canSubmit}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          {busy ? (making ? "Making your key…" : "Unlocking…") : mode === "setup" ? "Turn on secure messages" : mode === "reset" ? "Make a new key" : "Unlock"}
        </Button>

        {state === "locked" && (
          <button
            type="button"
            className="mt-3 w-full text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => {
              setMode(mode === "reset" ? "unlock" : "reset");
              setProblem(null);
              setPass("");
              setAgain("");
            }}
          >
            {mode === "reset" ? "Back to unlock" : "Forgot your passphrase? Start over"}
          </button>
        )}
      </form>
    </div>
  );
}
