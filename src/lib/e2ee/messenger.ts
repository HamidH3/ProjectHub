// The Messages engine that runs in your browser: sets up and unlocks your
// messages key, shares chat keys with members, and encrypts / decrypts
// messages, reactions and files on their way to and from the database. The
// database's own rules (migration 23) decide who may read or write each row;
// this file makes sure that what they read is unreadable to anyone else.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import {
  E2eeError,
  changePassphrase as relock,
  createIdentity,
  decryptFile,
  decryptMessage,
  decryptReaction,
  encryptFile,
  encryptMessage,
  encryptReaction,
  lockPrivateKey,
  newChatKey,
  newId,
  publicKeyMatches,
  securityCode,
  unlockPrivateKey,
  unwrapChatKey,
  wrapChatKey,
  type Attachment,
  type MessageBody,
} from "@/lib/e2ee/crypto";
import { forgetDeviceKey, loadDeviceKey, loadSeenKeys, saveDeviceKey, saveSeenKey, type DeviceKey } from "@/lib/e2ee/keystore";

type DB = SupabaseClient<Database>;
type Tables = Database["public"]["Tables"];
export type RawMessage = Tables["messages"]["Row"];
export type RawReaction = Tables["message_reactions"]["Row"];
export type ChatMember = Pick<Tables["conversation_members"]["Row"], "user_id" | "role" | "last_read_at" | "joined_at" | "muted" | "added_by">;
export type ChatSummary = Database["public"]["Functions"]["chat_list"]["Returns"][number];

export const FILE_BUCKET = "message-files";
export const MAX_FILE_BYTES = 25 * 1024 * 1024 - 1024; // the bucket's 25 MB, less the encryption overhead
export const MAX_FILES = 10;
export const PAGE = 50;

export type KeyState = "ready" | "locked" | "new";

export type Message = {
  id: string;
  conversationId: string;
  senderId: string | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  replyTo: string | null;
  mentions: string[];
  keyVersion: number;
  /** null when deleted, or when it couldn't be opened (see `problem`). */
  body: MessageBody | null;
  problem?: "waiting-for-key" | "cannot-open";
};

export type Reaction = { messageId: string; userId: string; emoji: string; updatedAt: string };

export type ChatInfo = { id: string; minKeyVersion: number; memberIds: string[] };

function problemOf(e: unknown): Message["problem"] {
  return e instanceof E2eeError && e.message.startsWith("Waiting") ? "waiting-for-key" : "cannot-open";
}

export class Messenger {
  private identity: DeviceKey | null = null;
  private publicKeys = new Map<string, Promise<string | null>>(); // "user:version" → key
  private chatKeys = new Map<string, Promise<CryptoKey>>(); // "chat:version" → key

  constructor(
    private readonly db: DB,
    readonly me: string,
  ) {}

  get ready() {
    return this.identity !== null;
  }

  // -------------------------------------------------------------------------
  // Your key
  // -------------------------------------------------------------------------
  private async published() {
    const { data, error } = await this.db
      .from("user_keys")
      .select("version, public_key")
      .eq("user_id", this.me)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error("Couldn't check your messages key. Check your connection and try again.");
    return data;
  }

  private async backup() {
    const { data, error } = await this.db.from("key_backups").select("*").eq("user_id", this.me).maybeSingle();
    if (error) throw new Error("Couldn't check your messages key. Check your connection and try again.");
    return data;
  }

  /** ready: usable now. locked: set up, needs the passphrase on this device. new: never set up. */
  async status(): Promise<KeyState> {
    const [mine, device] = await Promise.all([this.published(), loadDeviceKey(this.me)]);
    if (!mine) return "new";
    if (device && device.version === mine.version && device.publicKey === mine.public_key) {
      this.identity = device;
      return "ready";
    }
    return "locked";
  }

  /** First time (or after "Start over"): makes your key and locks a copy with the passphrase. */
  async setUp(passphrase: string): Promise<void> {
    const mine = await this.published();
    const version = (mine?.version ?? 0) + 1;
    const { identity, privateKeyBytes } = await createIdentity();
    const locked = await lockPrivateKey(privateKeyBytes, passphrase, { userId: this.me, version });
    privateKeyBytes.fill(0);
    const backup = await this.db.from("key_backups").upsert(
      { user_id: this.me, version, encrypted_private_key: locked.encrypted, iv: locked.iv, salt: locked.salt, iterations: locked.iterations, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
    if (backup.error) throw new Error("Couldn't save your messages key. Try again.");
    const pub = await this.db.from("user_keys").insert({ user_id: this.me, version, public_key: identity.publicKey });
    if (pub.error) throw new Error("Couldn't publish your messages key. Try again.");
    const device: DeviceKey = { userId: this.me, version, publicKey: identity.publicKey, privateKey: identity.privateKey };
    await saveDeviceKey(device).catch(() => undefined); // still works for this visit if the browser won't store it
    this.identity = device;
    this.chatKeys.clear();
  }

  /** On a new device (or after "Lock"): opens your key with the passphrase. */
  async unlock(passphrase: string): Promise<void> {
    const [mine, backup] = await Promise.all([this.published(), this.backup()]);
    if (!mine || !backup || backup.version !== mine.version) {
      throw new E2eeError("cannot-open", "Your saved key doesn't match. Use \"Start over\" to make a new one.");
    }
    const privateKey = await unlockPrivateKey(
      { encrypted: backup.encrypted_private_key, iv: backup.iv, salt: backup.salt, iterations: backup.iterations },
      passphrase,
      { userId: this.me, version: backup.version },
    );
    if (!(await publicKeyMatches(privateKey, mine.public_key))) {
      throw new E2eeError("cannot-open", "Your saved key doesn't match. Use \"Start over\" to make a new one.");
    }
    const device: DeviceKey = { userId: this.me, version: mine.version, publicKey: mine.public_key, privateKey };
    await saveDeviceKey(device).catch(() => undefined);
    this.identity = device;
    this.chatKeys.clear();
  }

  async changePassphrase(current: string, next: string): Promise<void> {
    const backup = await this.backup();
    if (!backup) throw new Error("Set up secure messages first.");
    const locked = await relock(
      { encrypted: backup.encrypted_private_key, iv: backup.iv, salt: backup.salt, iterations: backup.iterations },
      current,
      next,
      { userId: this.me, version: backup.version },
    );
    const { error } = await this.db
      .from("key_backups")
      .update({ encrypted_private_key: locked.encrypted, iv: locked.iv, salt: locked.salt, iterations: locked.iterations, updated_at: new Date().toISOString() })
      .eq("user_id", this.me);
    if (error) throw new Error("Couldn't save the new passphrase. Try again.");
  }

  /** Forgets the key on this device; the passphrase unlocks it again. */
  async lock(): Promise<void> {
    await forgetDeviceKey(this.me).catch(() => undefined);
    this.identity = null;
    this.chatKeys.clear();
  }

  private mine(): DeviceKey {
    if (!this.identity) throw new E2eeError("cannot-open", "Unlock secure messages first.");
    return this.identity;
  }

  // -------------------------------------------------------------------------
  // Other people's keys
  // -------------------------------------------------------------------------
  private publicKey(userId: string, version: number): Promise<string | null> {
    const id = `${userId}:${version}`;
    let p = this.publicKeys.get(id);
    if (!p) {
      p = Promise.resolve(
        this.db.from("user_keys").select("public_key").eq("user_id", userId).eq("version", version).maybeSingle(),
      ).then(({ data, error }) => {
        if (error) this.publicKeys.delete(id);
        return data?.public_key ?? null;
      });
      this.publicKeys.set(id, p);
    }
    return p;
  }

  /** Each person's newest key (people who haven't set up messages are left out). */
  async latestKeys(userIds: string[]): Promise<Map<string, { version: number; publicKey: string }>> {
    const out = new Map<string, { version: number; publicKey: string }>();
    if (userIds.length === 0) return out;
    const { data, error } = await this.db
      .from("user_keys")
      .select("user_id, version, public_key")
      .in("user_id", userIds)
      .order("version", { ascending: false });
    if (error) throw new Error("Couldn't load your teammates' keys. Check your connection.");
    for (const k of data ?? []) {
      if (!out.has(k.user_id)) out.set(k.user_id, { version: k.version, publicKey: k.public_key });
      this.publicKeys.set(`${k.user_id}:${k.version}`, Promise.resolve(k.public_key));
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Chat keys
  // -------------------------------------------------------------------------
  private chatKey(chatId: string, version: number): Promise<CryptoKey> {
    const id = `${chatId}:${version}`;
    let p = this.chatKeys.get(id);
    if (!p) {
      p = this.openChatKey(chatId, version);
      p.catch(() => this.chatKeys.delete(id)); // try again next time
      this.chatKeys.set(id, p);
    }
    return p;
  }

  private async openChatKey(chatId: string, version: number): Promise<CryptoKey> {
    const me = this.mine();
    const { data, error } = await this.db
      .from("conversation_keys")
      .select("wrapped_key, iv, wrapped_by, wrapped_by_key")
      .eq("conversation_id", chatId)
      .eq("version", version)
      .eq("user_id", this.me)
      .eq("recipient_key", me.version)
      .limit(5);
    if (error) throw new Error("offline");
    for (const row of data ?? []) {
      const theirs = await this.publicKey(row.wrapped_by, row.wrapped_by_key);
      if (!theirs) continue;
      try {
        return await unwrapChatKey({ wrapped: row.wrapped_key, iv: row.iv }, me.privateKey, theirs, {
          conversationId: chatId,
          version,
          senderId: row.wrapped_by,
          senderKeyVersion: row.wrapped_by_key,
          recipientId: this.me,
          recipientKeyVersion: me.version,
        });
      } catch {
        // A bad copy: try the next one, if any.
      }
    }
    throw new E2eeError("cannot-open", "Waiting for someone in the chat to share its key with you.");
  }

  private async newestVersion(chatId: string): Promise<number> {
    const { data } = await this.db
      .from("conversation_key_versions")
      .select("version")
      .eq("conversation_id", chatId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data?.version ?? 0;
  }

  /** The key new messages use: the newest one, or a fresh one if that's too old or not yours. */
  async currentKey(chat: ChatInfo): Promise<{ key: CryptoKey; version: number }> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const newest = await this.newestVersion(chat.id);
      if (newest >= chat.minKeyVersion && newest > 0) {
        try {
          return { key: await this.chatKey(chat.id, newest), version: newest };
        } catch (e) {
          if (!(e instanceof E2eeError)) throw new Error("Couldn't reach the server. Check your connection and try again.");
          // Nobody has shared it with you yet: start a new key (everyone can still read older messages).
        }
      }
      const version = Math.max(newest + 1, chat.minKeyVersion);
      const made = await this.db
        .from("conversation_key_versions")
        .insert({ conversation_id: chat.id, version, created_by: this.me });
      if (made.error) continue; // someone else made one at the same moment: use theirs
      const key = await newChatKey();
      this.chatKeys.set(`${chat.id}:${version}`, Promise.resolve(key));
      await this.share(chat, version, key);
      return { key, version };
    }
    throw new Error("Couldn't prepare this chat's key. Try again.");
  }

  // Locks the chat key for every member who has a messages key and doesn't have it yet.
  private async share(chat: ChatInfo, version: number, key: CryptoKey): Promise<void> {
    const me = this.mine();
    const [keys, have] = await Promise.all([
      this.latestKeys(Array.from(new Set([...chat.memberIds, this.me]))),
      this.db.from("conversation_keys").select("user_id, recipient_key").eq("conversation_id", chat.id).eq("version", version),
    ]);
    const already = new Set((have.data ?? []).map((r) => `${r.user_id}:${r.recipient_key}`));
    const rows = [];
    for (const [userId, theirs] of keys) {
      if (already.has(`${userId}:${theirs.version}`)) continue;
      const wrapped = await wrapChatKey(key, me.privateKey, theirs.publicKey, {
        conversationId: chat.id,
        version,
        senderId: this.me,
        senderKeyVersion: me.version,
        recipientId: userId,
        recipientKeyVersion: theirs.version,
      });
      rows.push({
        conversation_id: chat.id,
        version,
        user_id: userId,
        recipient_key: theirs.version,
        wrapped_key: wrapped.wrapped,
        iv: wrapped.iv,
        wrapped_by: this.me,
        wrapped_by_key: me.version,
      });
    }
    if (rows.length) {
      await this.db.from("conversation_keys").upsert(rows, { onConflict: "conversation_id,version,user_id,recipient_key", ignoreDuplicates: true });
    }
  }

  /**
   * Shares every chat key you hold (all versions, so the whole history) with
   * members of your chats who don't have it yet: people just added, people who
   * have just set up Messages, and people who started over with a new key.
   * One quick database call finds what's missing; safe to call often.
   * Returns how many keys were shared.
   */
  async shareMissing(): Promise<number> {
    const me = this.identity;
    if (!me) return 0;
    const { data, error } = await this.db.rpc("keys_to_share");
    if (error || !data?.length) return 0;
    const rows = [];
    for (const r of data) {
      if (r.user_id === this.me && r.recipient_key === me.version) continue;
      this.publicKeys.set(`${r.user_id}:${r.recipient_key}`, Promise.resolve(r.public_key));
      let key: CryptoKey;
      try {
        key = await this.chatKey(r.conversation_id, r.version);
      } catch {
        continue;
      }
      const wrapped = await wrapChatKey(key, me.privateKey, r.public_key, {
        conversationId: r.conversation_id,
        version: r.version,
        senderId: this.me,
        senderKeyVersion: me.version,
        recipientId: r.user_id,
        recipientKeyVersion: r.recipient_key,
      });
      rows.push({
        conversation_id: r.conversation_id,
        version: r.version,
        user_id: r.user_id,
        recipient_key: r.recipient_key,
        wrapped_key: wrapped.wrapped,
        iv: wrapped.iv,
        wrapped_by: this.me,
        wrapped_by_key: me.version,
      });
    }
    if (!rows.length) return 0;
    const { error: saveError } = await this.db
      .from("conversation_keys")
      .upsert(rows, { onConflict: "conversation_id,version,user_id,recipient_key", ignoreDuplicates: true });
    return saveError ? 0 : rows.length;
  }

  // -------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------
  async open(raw: RawMessage): Promise<Message> {
    const base: Message = {
      id: raw.id,
      conversationId: raw.conversation_id,
      senderId: raw.sender_id,
      createdAt: raw.created_at,
      updatedAt: raw.updated_at,
      editedAt: raw.edited_at,
      deletedAt: raw.deleted_at,
      replyTo: raw.reply_to,
      mentions: raw.mentions ?? [],
      keyVersion: raw.key_version,
      body: null,
    };
    if (raw.deleted_at || raw.ciphertext === null) return base;
    try {
      const key = await this.chatKey(raw.conversation_id, raw.key_version);
      base.body = await decryptMessage(key, { iv: raw.iv, ciphertext: raw.ciphertext }, {
        conversationId: raw.conversation_id,
        senderId: raw.sender_id ?? "",
        messageId: raw.id,
        keyVersion: raw.key_version,
      });
    } catch (e) {
      base.problem = problemOf(e);
    }
    return base;
  }

  async openReaction(raw: RawReaction): Promise<Reaction | null> {
    try {
      const key = await this.chatKey(raw.conversation_id, raw.key_version);
      const emoji = await decryptReaction(key, { iv: raw.iv, ciphertext: raw.ciphertext }, {
        conversationId: raw.conversation_id,
        messageId: raw.message_id,
        userId: raw.user_id,
        keyVersion: raw.key_version,
      });
      return { messageId: raw.message_id, userId: raw.user_id, emoji, updatedAt: raw.updated_at };
    } catch {
      return null;
    }
  }

  /** The newest page of messages, or the page before `before` (oldest first). */
  async page(chatId: string, before?: string): Promise<{ messages: Message[]; more: boolean }> {
    let q = this.db.from("messages").select("*").eq("conversation_id", chatId).order("created_at", { ascending: false }).limit(PAGE + 1);
    if (before) q = q.lt("created_at", before);
    const { data, error } = await q;
    if (error) throw new Error("Couldn't load messages. Check your connection.");
    const rows = (data ?? []).slice(0, PAGE).reverse();
    return { messages: await Promise.all(rows.map((r) => this.open(r))), more: (data?.length ?? 0) > PAGE };
  }

  /** New, edited and deleted messages since a time the server gave us. */
  async changes(chatId: string, since: string): Promise<Message[]> {
    const { data, error } = await this.db
      .from("messages")
      .select("*")
      .eq("conversation_id", chatId)
      .gte("updated_at", since)
      .order("updated_at", { ascending: true })
      .limit(200);
    if (error) throw new Error("offline");
    return Promise.all((data ?? []).map((r) => this.open(r)));
  }

  async reactions(chatId: string, since?: string): Promise<Reaction[]> {
    let q = this.db.from("message_reactions").select("*").eq("conversation_id", chatId).order("updated_at", { ascending: true }).limit(1000);
    if (since) q = q.gte("updated_at", since);
    const { data, error } = await q;
    if (error) throw new Error("offline");
    const opened = await Promise.all((data ?? []).map((r) => this.openReaction(r)));
    return opened.filter((r): r is Reaction => r !== null);
  }

  /** Fresh details for sending: the oldest key allowed and who's in the chat. */
  async info(chatId: string): Promise<ChatInfo> {
    const [chat, members] = await Promise.all([
      this.db.from("conversations").select("min_key_version").eq("id", chatId).maybeSingle(),
      this.members(chatId),
    ]);
    if (chat.error || !chat.data) throw new Error("You're no longer in this chat.");
    return { id: chatId, minKeyVersion: chat.data.min_key_version, memberIds: members.map((m) => m.user_id) };
  }

  /** Reloads particular messages (e.g. ones waiting for a key). */
  async byIds(ids: string[]): Promise<Message[]> {
    if (!ids.length) return [];
    const { data, error } = await this.db.from("messages").select("*").in("id", ids.slice(0, 100));
    if (error) throw new Error("offline");
    return Promise.all((data ?? []).map((r) => this.open(r)));
  }

  /** Finds one message (for links from notifications) and the page of messages around it. */
  async around(chatId: string, messageId: string): Promise<{ messages: Message[]; more: boolean } | null> {
    const { data } = await this.db.from("messages").select("created_at").eq("id", messageId).eq("conversation_id", chatId).maybeSingle();
    if (!data) return null;
    const [older, newer] = await Promise.all([
      this.db.from("messages").select("*").eq("conversation_id", chatId).lte("created_at", data.created_at).order("created_at", { ascending: false }).limit(PAGE / 2 + 1),
      this.db.from("messages").select("*").eq("conversation_id", chatId).gt("created_at", data.created_at).order("created_at", { ascending: true }).limit(500),
    ]);
    if (older.error || newer.error) return null;
    const rows = [...(older.data ?? []).slice(0, PAGE / 2).reverse(), ...(newer.data ?? [])];
    return { messages: await Promise.all(rows.map((r) => this.open(r))), more: (older.data?.length ?? 0) > PAGE / 2 };
  }

  async members(chatId: string): Promise<ChatMember[]> {
    const { data, error } = await this.db
      .from("conversation_members")
      .select("user_id, role, last_read_at, joined_at, muted, added_by")
      .eq("conversation_id", chatId);
    if (error) throw new Error("offline");
    return data ?? [];
  }

  /** Marks the chat read up to a message's (server) time. */
  async markRead(chatId: string, upTo: string): Promise<void> {
    await this.db
      .from("conversation_members")
      .update({ last_read_at: upTo })
      .eq("conversation_id", chatId)
      .eq("user_id", this.me)
      .lt("last_read_at", upTo);
  }

  async setMuted(chatId: string, muted: boolean): Promise<void> {
    const { error } = await this.db.from("conversation_members").update({ muted }).eq("conversation_id", chatId).eq("user_id", this.me);
    if (error) throw new Error("Couldn't change that. Try again.");
  }

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------
  async send(chat: ChatInfo, body: MessageBody, opts: { id?: string; replyTo?: string | null; mentions?: string[] } = {}): Promise<Message> {
    const { key, version } = await this.currentKey(chat);
    const id = opts.id ?? newId();
    const sealed = await encryptMessage(key, body, { conversationId: chat.id, senderId: this.me, messageId: id, keyVersion: version });
    const { data, error } = await this.db
      .from("messages")
      .insert({
        id,
        conversation_id: chat.id,
        key_version: version,
        iv: sealed.iv,
        ciphertext: sealed.ciphertext,
        reply_to: opts.replyTo ?? null,
        mentions: (opts.mentions ?? []).filter((m) => chat.memberIds.includes(m) && m !== this.me),
      })
      .select("*")
      .single();
    if (error || !data) throw new Error("Couldn't send. Check your connection and try again.");
    return { ...(await this.open(data)), body };
  }

  async edit(chat: ChatInfo, message: Message, body: MessageBody): Promise<void> {
    const { key, version } = await this.currentKey(chat);
    const sealed = await encryptMessage(key, body, { conversationId: chat.id, senderId: this.me, messageId: message.id, keyVersion: version });
    const { data, error } = await this.db
      .from("messages")
      .update({ key_version: version, iv: sealed.iv, ciphertext: sealed.ciphertext })
      .eq("id", message.id)
      .select("id");
    if (error || !data?.length) throw new Error("Couldn't save the change. Try again.");
  }

  async remove(message: Message): Promise<void> {
    const { data, error } = await this.db
      .from("messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", message.id)
      .select("id");
    if (error || !data?.length) throw new Error("Couldn't delete that message. Try again.");
    const files = message.body?.attachments ?? [];
    if (files.length) {
      await this.db.storage.from(FILE_BUCKET).remove(files.map((f) => `${message.conversationId}/${message.id}/${f.id}`));
    }
  }

  /** Sets your reaction; an empty emoji takes it away (kept as a row so others notice). */
  async react(chat: ChatInfo, messageId: string, emoji: string): Promise<void> {
    const { key, version } = await this.currentKey(chat);
    const sealed = await encryptReaction(key, emoji, { conversationId: chat.id, messageId, userId: this.me, keyVersion: version });
    const { error } = await this.db.from("message_reactions").upsert(
      { message_id: messageId, user_id: this.me, conversation_id: chat.id, key_version: version, iv: sealed.iv, ciphertext: sealed.ciphertext },
      { onConflict: "message_id,user_id" },
    );
    if (error) throw new Error("Couldn't add that reaction. Try again.");
  }

  // -------------------------------------------------------------------------
  // Files
  // -------------------------------------------------------------------------
  async upload(chatId: string, messageId: string, file: File): Promise<Attachment> {
    if (file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}" is over 25 MB.`);
    const id = newId();
    const data = await file.arrayBuffer();
    const size = await imageSize(file);
    const sealed = await encryptFile(data, id);
    const { error } = await this.db.storage
      .from(FILE_BUCKET)
      .upload(`${chatId}/${messageId}/${id}`, new Blob([sealed.data], { type: "application/octet-stream" }), {
        contentType: "application/octet-stream",
        upsert: false,
      });
    if (error) throw new Error(`Couldn't upload "${file.name}". Try again.`);
    return { id, name: file.name.slice(0, 200), type: file.type || "application/octet-stream", size: file.size, key: sealed.key, iv: sealed.iv, ...size };
  }

  async download(chatId: string, messageId: string, file: Attachment): Promise<Blob> {
    const { data, error } = await this.db.storage.from(FILE_BUCKET).download(`${chatId}/${messageId}/${file.id}`);
    if (error || !data) throw new Error("Couldn't download that file.");
    const plain = await decryptFile(await data.arrayBuffer(), file);
    return new Blob([plain], { type: safeType(file.type) });
  }

  // -------------------------------------------------------------------------
  // Security codes and key changes
  // -------------------------------------------------------------------------
  async securityCodeWith(userId: string): Promise<{ code: string[]; verified: boolean } | null> {
    const me = this.mine();
    const theirs = (await this.latestKeys([userId])).get(userId);
    if (!theirs) return null;
    const seen = (await loadSeenKeys(this.me)).get(userId);
    return {
      code: await securityCode({ userId: this.me, publicKey: me.publicKey }, { userId, publicKey: theirs.publicKey }),
      verified: !!seen?.verified && seen.publicKey === theirs.publicKey,
    };
  }

  async markVerified(userId: string, verified: boolean): Promise<void> {
    const theirs = (await this.latestKeys([userId])).get(userId);
    if (theirs) await saveSeenKey(this.me, userId, { ...theirs, verified });
  }

  /** People in this list whose key changed since you last saw it (first sightings are just remembered). */
  async keyChanges(userIds: string[]): Promise<string[]> {
    const others = userIds.filter((u) => u !== this.me);
    if (!others.length) return [];
    const [keys, seen] = await Promise.all([this.latestKeys(others), loadSeenKeys(this.me)]);
    const changed: string[] = [];
    for (const [userId, k] of keys) {
      const before = seen.get(userId);
      if (!before) await saveSeenKey(this.me, userId, { ...k, verified: false }).catch(() => undefined);
      else if (before.publicKey !== k.publicKey) changed.push(userId);
    }
    return changed;
  }

  /** "OK" on a key-change warning: remember the new key (no longer verified). */
  async acceptKeyChange(userId: string): Promise<void> {
    await this.markVerified(userId, false);
  }
}

// Shown in the browser only as a download / picture; never as a page.
export function safeType(type: string): string {
  return /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|text\/plain|audio\/[\w.+-]+|video\/(mp4|webm|quicktime))$/.test(type)
    ? type
    : "application/octet-stream";
}

export function isPicture(type: string): boolean {
  return /^image\/(png|jpeg|gif|webp|avif)$/.test(type);
}

async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  if (!isPicture(file.type) || typeof createImageBitmap === "undefined") return {};
  try {
    const bmp = await createImageBitmap(file);
    const out = { width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  } catch {
    return {};
  }
}
