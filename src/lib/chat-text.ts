// Small helpers for showing and writing chat messages (no React, so they're
// easy to test): links and @mentions in text, file sizes, grouping by day,
// and finding words in decrypted messages.

export type TextPart = { kind: "text" | "link" | "mention"; text: string; href?: string; userId?: string };

const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;

/** Splits text into plain text, links (http/https only) and @mentions of the given people. */
export function splitText(text: string, mentioned: { id: string; name: string }[]): TextPart[] {
  const out: TextPart[] = [];
  const names = mentioned
    .filter((m) => m.name)
    .sort((a, b) => b.name.length - a.name.length)
    .map((m) => ({ ...m, token: `@${m.name}` }));

  const pushText = (t: string) => {
    if (!t) return;
    let rest = t;
    while (rest) {
      let best: { at: number; m: (typeof names)[number] } | null = null;
      for (const m of names) {
        const at = rest.indexOf(m.token);
        if (at >= 0 && (best === null || at < best.at)) best = { at, m };
      }
      if (!best) {
        out.push({ kind: "text", text: rest });
        break;
      }
      if (best.at > 0) out.push({ kind: "text", text: rest.slice(0, best.at) });
      out.push({ kind: "mention", text: best.m.token, userId: best.m.id });
      rest = rest.slice(best.at + best.m.token.length);
    }
  };

  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const at = match.index ?? 0;
    pushText(text.slice(last, at));
    out.push({ kind: "link", text: match[0], href: match[0] });
    last = at + match[0].length;
  }
  pushText(text.slice(last));
  return out;
}

/** Which of these people are @mentioned in the text. */
export function mentionedIn(text: string, people: { id: string; name: string }[]): string[] {
  return people.filter((p) => p.name && text.includes(`@${p.name}`)).map((p) => p.id);
}

/** The word being typed after an "@" right before the cursor, if any. */
export function mentionQuery(textBeforeCursor: string): string | null {
  const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(textBeforeCursor);
  return m ? m[1] : null;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${Math.round(bytes / (1024 * 102.4)) / 10} MB`;
}

/** First line of a message, shortened (for replies and previews). */
export function preview(text: string, max = 80): string {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** True if two messages are close enough to show as one group (same sender, within 5 minutes). */
export function sameGroup(a: { senderId: string | null; createdAt: string }, b: { senderId: string | null; createdAt: string }): boolean {
  return a.senderId === b.senderId && Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) < 5 * 60_000;
}

/** Case- and accent-insensitive search in decrypted text. */
export function matches(text: string, query: string): boolean {
  const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = norm(query.trim());
  return q.length > 0 && norm(text).includes(q);
}

/** Merges fresh rows into a list by id (a newer or equal updatedAt wins), oldest first. */
export function mergeById<T extends { id: string; createdAt: string; updatedAt: string }>(list: T[], fresh: T[]): T[] {
  if (!fresh.length) return list;
  const byId = new Map(list.map((m) => [m.id, m]));
  let changed = false;
  for (const f of fresh) {
    const old = byId.get(f.id);
    if (!old || Date.parse(old.updatedAt) <= Date.parse(f.updatedAt)) {
      if (old !== f) changed = true;
      byId.set(f.id, f);
    }
  }
  if (!changed) return list;
  return Array.from(byId.values()).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : 1));
}

/** The latest time in a list (server times), or the fallback. */
export function latest(times: string[], fallback: string): string {
  let best = fallback;
  for (const t of times) if (Date.parse(t) > Date.parse(best)) best = t;
  return best;
}
