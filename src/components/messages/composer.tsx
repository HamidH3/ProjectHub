"use client";

// Writing a message: Enter sends, Shift+Enter starts a new line. Attach files
// with the paperclip, by pasting, or by dropping them on the chat. Type @ to
// mention someone (they're notified). Shows what you're replying to or editing.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { CornerUpLeft, FileText, Paperclip, Pencil, SendHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { MAX_FILES, MAX_FILE_BYTES, type Message } from "@/lib/e2ee/messenger";
import { fileSize, mentionQuery, preview } from "@/lib/chat-text";
import { initials } from "@/lib/schedule";
import { cn } from "@/lib/utils";

export type ComposerHandle = { addFiles: (files: File[]) => void; focus: () => void };
export type MemberOption = { id: string; name: string };

const MAX_TEXT = 10_000;

export function Composer({
  ref,
  draftKey,
  members,
  replyTo,
  replyName,
  editing,
  onCancel,
  onSend,
  disabled,
}: {
  ref: React.Ref<ComposerHandle>;
  /** The chat's id: text left for it by another page (e.g. "Discuss" in the CRM) starts the message. */
  draftKey?: string;
  members: MemberOption[];
  replyTo: Message | null;
  replyName: string;
  editing: Message | null;
  onCancel: () => void;
  onSend: (text: string, files: File[]) => void;
  disabled?: string | null;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mention, setMention] = useState<{ query: string; index: number } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const caretAt = useRef<number | null>(null);

  // A first message left by another page for this chat (used once).
  useEffect(() => {
    if (!draftKey) return;
    const t = window.setTimeout(() => {
      try {
        const key = `ph:draft:${draftKey}`;
        const left = sessionStorage.getItem(key);
        if (!left) return;
        sessionStorage.removeItem(key);
        setText((cur) => cur || left);
        area.current?.focus();
      } catch {
        // Storage blocked: nothing to pick up.
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [draftKey]);

  // Start editing: put the message's text in the box.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setText(editing?.body?.text ?? "");
    setFiles([]);
  }

  function addFiles(list: File[]) {
    if (editing) {
      toast.error("Attachments can't be added while editing.");
      return;
    }
    const ok: File[] = [];
    for (const f of list) {
      if (f.size > MAX_FILE_BYTES) toast.error(`"${f.name}" is ${fileSize(f.size)}. Files can be up to 25 MB.`);
      else if (f.size === 0) toast.error(`"${f.name}" is empty.`);
      else ok.push(f);
    }
    setFiles((cur) => {
      const next = [...cur, ...ok];
      if (next.length > MAX_FILES) toast.error(`Up to ${MAX_FILES} files per message.`);
      return next.slice(0, MAX_FILES);
    });
  }

  useImperativeHandle(ref, () => ({ addFiles, focus: () => area.current?.focus() }));

  const options = mention
    ? members.filter((m) => m.name.toLowerCase().includes(mention.query.toLowerCase())).slice(0, 6)
    : [];

  function updateMention(value: string, caret: number) {
    const q = mentionQuery(value.slice(0, caret));
    setMention(q === null ? null : { query: q, index: 0 });
  }

  function pickMention(m: MemberOption) {
    const el = area.current;
    if (!el) return;
    const caret = el.selectionStart;
    const before = text.slice(0, caret).replace(/@([^\s@]{0,30})$/, `@${m.name} `);
    const next = before + text.slice(caret);
    caretAt.current = before.length;
    setText(next);
    setMention(null);
  }

  // Put the cursor just after an inserted @name, before anything else is typed.
  useLayoutEffect(() => {
    const el = area.current;
    if (caretAt.current === null || !el) return;
    el.focus();
    el.setSelectionRange(caretAt.current, caretAt.current);
    caretAt.current = null;
  }, [text]);

  function send() {
    const t = text.trim();
    if (disabled) return;
    if (!t && files.length === 0) return;
    if (t.length > MAX_TEXT) {
      toast.error(`Messages can be up to ${MAX_TEXT.toLocaleString()} characters.`);
      return;
    }
    onSend(t, files);
    setText("");
    setFiles([]);
    setMention(null);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (mention && options.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setMention({ ...mention, index: (mention.index + d + options.length) % options.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickMention(options[mention.index] ?? options[0]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMention(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === "Escape" && (replyTo || editing)) {
      e.preventDefault();
      onCancel();
      if (editing) setText("");
    }
  }

  return (
    <div className="shrink-0 border-t border-border bg-background px-3 pt-2 pb-3">
      {(replyTo || editing) && (
        <div className="mb-2 flex items-center gap-2 rounded-md bg-muted px-3 py-1.5 text-xs">
          {editing ? <Pencil className="size-3.5 shrink-0" /> : <CornerUpLeft className="size-3.5 shrink-0" />}
          <span className="min-w-0 flex-1 truncate">
            {editing ? (
              <>Editing your message</>
            ) : (
              <>
                Replying to <b>{replyName}</b>: {replyTo?.body ? preview(replyTo.body.text) || "Attachment" : "message"}
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              onCancel();
              if (editing) setText("");
            }}
            aria-label={editing ? "Stop editing" : "Cancel reply"}
            className="inline-flex size-6 items-center justify-center rounded hover:bg-background"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Files to send">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1 text-xs">
              <FileText className="size-3.5 text-muted-foreground" />
              <span className="max-w-40 truncate">{f.name}</span>
              <span className="text-muted-foreground">{fileSize(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="rounded hover:bg-accent">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative flex items-end gap-2">
        {mention && options.length > 0 && (
          <ul role="listbox" aria-label="Mention someone" className="absolute bottom-full left-10 z-20 mb-2 w-64 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg">
            {options.map((m, i) => (
              <li key={m.id} role="option" aria-selected={i === mention.index}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickMention(m);
                  }}
                  className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm", i === mention.index ? "bg-accent" : "hover:bg-accent")}
                >
                  <span aria-hidden className="inline-flex size-6 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                    {initials(m.name)}
                  </span>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => picker.current?.click()}
          disabled={!!editing || !!disabled}
          aria-label="Attach files"
          title="Attach files (or paste / drop them)"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          <Paperclip className="size-4" />
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <label className="sr-only" htmlFor="message-box">
          Message
        </label>
        <textarea
          id="message-box"
          ref={area}
          rows={1}
          value={text}
          disabled={!!disabled}
          placeholder={disabled ?? "Write a message… (@ to mention)"}
          onChange={(e) => {
            setText(e.target.value);
            updateMention(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onClick={(e) => updateMention(text, e.currentTarget.selectionStart)}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files);
            if (pasted.length) {
              e.preventDefault();
              addFiles(pasted);
            }
          }}
          className="field-sizing-content max-h-40 min-h-9 flex-1 resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <button
          type="button"
          onClick={send}
          disabled={!!disabled || (!text.trim() && files.length === 0)}
          aria-label={editing ? "Save" : "Send"}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition hover:bg-primary/90 disabled:opacity-40"
        >
          <SendHorizontal className="size-4" />
        </button>
      </div>
    </div>
  );
}
