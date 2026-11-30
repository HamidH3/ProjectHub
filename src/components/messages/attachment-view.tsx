"use client";

// Encrypted attachments: pictures are decrypted in the browser and shown
// inline (click to enlarge); other files download (decrypted) on click.
import { createContext, use, useEffect, useState } from "react";
import { Download, FileText, ImageOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Attachment } from "@/lib/e2ee/crypto";
import { isPicture } from "@/lib/e2ee/messenger";
import { fileSize } from "@/lib/chat-text";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Decrypts a file once per chat visit and hands back a temporary link to it. */
export type FileOpener = (messageId: string, file: Attachment) => Promise<string>;
export const FileOpenerContext = createContext<FileOpener | null>(null);

function useOpener(): FileOpener {
  const open = use(FileOpenerContext);
  if (!open) throw new Error("FileOpenerContext missing");
  return open;
}

function Picture({ messageId, file }: { messageId: string; file: Attachment }) {
  const open = useOpener();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [big, setBig] = useState(false);

  useEffect(() => {
    let alive = true;
    open(messageId, file).then(
      (u) => alive && setUrl(u),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [open, messageId, file]);

  const w = file.width ?? 320;
  const h = file.height ?? 240;
  const width = Math.min(320, w);
  const style = { width, aspectRatio: `${w} / ${h}` };

  if (failed) {
    return (
      <span className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
        <ImageOff className="size-4" /> Couldn&apos;t open {file.name}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => url && setBig(true)}
        className="block max-w-full overflow-hidden rounded-lg border border-border bg-muted"
        style={style}
        aria-label={`Picture: ${file.name}. Open larger`}
      >
        {url ? (
          // A decrypted picture held in the browser only (a blob: link), so next/image can't be used.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={file.name} className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center" role="status" aria-label="Decrypting picture">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </span>
        )}
      </button>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent className="max-w-[min(92vw,1100px)] p-3">
          <DialogTitle className="sr-only">{file.name}</DialogTitle>
          <DialogDescription className="sr-only">Picture from the chat</DialogDescription>
          {url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={file.name} className="max-h-[80vh] w-full rounded-md object-contain" />
          )}
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-muted-foreground">{file.name} · {fileSize(file.size)}</span>
            {url && (
              <a href={url} download={file.name} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 hover:bg-accent">
                <Download className="size-4" /> Download
              </a>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function FileChip({ messageId, file }: { messageId: string; file: Attachment }) {
  const open = useOpener();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const url = await open(messageId, file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.append(a);
      a.click();
      a.remove();
    } catch {
      toast.error(`Couldn't open "${file.name}".`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void download()}
      className="flex w-64 max-w-full items-center gap-3 rounded-lg border border-border bg-background/60 px-3 py-2 text-left hover:bg-accent"
      aria-label={`Download ${file.name}, ${fileSize(file.size)}`}
    >
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <FileText className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{file.name}</span>
        <span className="block text-xs text-muted-foreground">{fileSize(file.size)}</span>
      </span>
      {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Download className="size-4 text-muted-foreground" />}
    </button>
  );
}

export function Attachments({ messageId, files }: { messageId: string; files: Attachment[] }) {
  return (
    <div className="mt-1 flex flex-wrap gap-2">
      {files.map((f) => (isPicture(f.type) ? <Picture key={f.id} messageId={messageId} file={f} /> : <FileChip key={f.id} messageId={messageId} file={f} />))}
    </div>
  );
}
