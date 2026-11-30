// End-to-end encryption for Messages. Everything here runs in the browser
// (and in the tests, in Node), using the built-in Web Crypto API only — no
// extra libraries. The server never sees a key that can read a message.
//
//  * Each person has a key pair (ECDH, P-256). The public half is published in
//    user_keys; the private half stays in their browser (IndexedDB, not
//    exportable) and a copy is stored locked with their messages passphrase
//    (PBKDF2-SHA256, 600,000 rounds → AES-256-GCM) so they can use another
//    device.
//  * Each chat has a random AES-256-GCM key. For every member it is locked with
//    a key that only the sender and that member can work out (ECDH → HKDF-SHA256),
//    so anyone in the chat can share it with a newcomer and nobody else can open it.
//  * Messages and reactions are AES-256-GCM encrypted with the chat key, tied
//    (as "additional data") to the chat, the sender, the message and the key
//    number, so the server can't move a message to another chat, change who
//    sent it, or swap two messages without it failing to open.
//  * Message text is padded to a multiple of 256 bytes, so the size of the
//    scrambled text doesn't reveal how long a message is.
//  * Each attachment has its own random key, which travels inside the
//    (encrypted) message.

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new E2eeError("unsupported", "This browser can't do secure messages. Use an up-to-date browser on a secure (https) page.");
  return s;
};

export class E2eeError extends Error {
  constructor(
    readonly code: "unsupported" | "wrong-passphrase" | "cannot-open" | "bad-input",
    message: string,
  ) {
    super(message);
    this.name = "E2eeError";
  }
}

export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 8;
const PAD_BLOCK = 256;
const PROTOCOL = "projecthub-e2ee-v1";

// ---------------------------------------------------------------------------
// Bytes and text
// ---------------------------------------------------------------------------
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  let s: string;
  try {
    s = atob(text);
  } catch {
    throw new E2eeError("bad-input", "That isn't valid encoded data.");
  }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  const e = enc.encode(text);
  const out = new Uint8Array(e.length);
  out.set(e);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/** A random id in the standard uuid form (messages and files pick their own ids). */
export function newId(): string {
  return globalThis.crypto.randomUUID();
}

// Fixed-order "additional data" so both ends build exactly the same bytes.
function context(kind: string, parts: (string | number)[]): Uint8Array<ArrayBuffer> {
  return bytes([PROTOCOL, kind, ...parts.map(String)].join("|"));
}

// ---------------------------------------------------------------------------
// Your key pair
// ---------------------------------------------------------------------------
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;

export type Identity = {
  /** Usable for deriving shared keys; can't be exported (except at creation, below). */
  privateKey: CryptoKey;
  /** Raw public key, base64 (what goes in user_keys). */
  publicKey: string;
};

/** Makes a new key pair, plus the private half in a form that can be locked for backup. */
export async function createIdentity(): Promise<{ identity: Identity; privateKeyBytes: Uint8Array<ArrayBuffer> }> {
  const pair = await subtle().generateKey(ECDH, true, ["deriveBits"]);
  const pkcs8 = new Uint8Array(await subtle().exportKey("pkcs8", pair.privateKey));
  const raw = await subtle().exportKey("raw", pair.publicKey);
  // Keep a non-exportable copy for everyday use.
  const privateKey = await subtle().importKey("pkcs8", pkcs8, ECDH, false, ["deriveBits"]);
  return { identity: { privateKey, publicKey: toBase64(raw) }, privateKeyBytes: pkcs8 };
}

export async function importPublicKey(b64: string): Promise<CryptoKey> {
  const raw = fromBase64(b64);
  if (raw.length !== 65 || raw[0] !== 4) throw new E2eeError("bad-input", "That isn't a valid messages key.");
  try {
    return await subtle().importKey("raw", raw, ECDH, true, []);
  } catch {
    throw new E2eeError("bad-input", "That isn't a valid messages key.");
  }
}

// ---------------------------------------------------------------------------
// Locking your private key with your messages passphrase
// ---------------------------------------------------------------------------
export type LockedKey = { encrypted: string; iv: string; salt: string; iterations: number };

async function passphraseKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", bytes(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function lockPrivateKey(
  privateKeyBytes: Uint8Array<ArrayBuffer>,
  passphrase: string,
  who: { userId: string; version: number },
  iterations = PBKDF2_ITERATIONS,
): Promise<LockedKey> {
  if (passphrase.length < MIN_PASSPHRASE) throw new E2eeError("bad-input", `Use at least ${MIN_PASSPHRASE} characters.`);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await passphraseKey(passphrase, salt, iterations);
  const data = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: context("backup", [who.userId, who.version]) },
    key,
    privateKeyBytes,
  );
  return { encrypted: toBase64(data), iv: toBase64(iv), salt: toBase64(salt), iterations };
}

async function openBackup(locked: LockedKey, passphrase: string, who: { userId: string; version: number }) {
  const key = await passphraseKey(passphrase, fromBase64(locked.salt), locked.iterations);
  try {
    return new Uint8Array(
      await subtle().decrypt(
        { name: "AES-GCM", iv: fromBase64(locked.iv), additionalData: context("backup", [who.userId, who.version]) },
        key,
        fromBase64(locked.encrypted),
      ),
    );
  } catch {
    throw new E2eeError("wrong-passphrase", "That passphrase isn't right.");
  }
}

/** Opens your locked key. Throws E2eeError("wrong-passphrase") if the passphrase is wrong. */
export async function unlockPrivateKey(
  locked: LockedKey,
  passphrase: string,
  who: { userId: string; version: number },
): Promise<CryptoKey> {
  return subtle().importKey("pkcs8", await openBackup(locked, passphrase, who), ECDH, false, ["deriveBits"]);
}

/** Locks the same key with a new passphrase (needs the current one). */
export async function changePassphrase(
  locked: LockedKey,
  current: string,
  next: string,
  who: { userId: string; version: number },
  iterations = PBKDF2_ITERATIONS,
): Promise<LockedKey> {
  const pkcs8 = await openBackup(locked, current, who);
  return lockPrivateKey(pkcs8, next, who, iterations);
}

/** The public key that goes with a private key (to check a backup matches the published key). */
export async function publicKeyMatches(privateKey: CryptoKey, publicKey: string): Promise<boolean> {
  // Derive a shared secret with a throwaway key both ways; equal only if the pair matches.
  const probe = await subtle().generateKey(ECDH, true, ["deriveBits"]);
  const a = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: await importPublicKey(publicKey) }, probe.privateKey, 256));
  const b = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: probe.publicKey }, privateKey, 256));
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// ---------------------------------------------------------------------------
// Chat keys
// ---------------------------------------------------------------------------
export type WrapInfo = {
  conversationId: string;
  version: number;
  senderId: string;
  senderKeyVersion: number;
  recipientId: string;
  recipientKeyVersion: number;
};

export async function newChatKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

// A key only these two people can work out, tied to this exact chat key.
async function pairKey(myPrivate: CryptoKey, theirPublic: string, info: WrapInfo): Promise<CryptoKey> {
  const shared = await subtle().deriveBits({ name: "ECDH", public: await importPublicKey(theirPublic) }, myPrivate, 256);
  const hkdf = await subtle().importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: bytes(`${PROTOCOL}|chat-key`),
      info: context("wrap", [info.conversationId, info.version, info.senderId, info.senderKeyVersion, info.recipientId, info.recipientKeyVersion]),
    },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Locks a chat key for one member. `theirPublic` is the recipient's public key. */
export async function wrapChatKey(chatKey: CryptoKey, myPrivate: CryptoKey, theirPublic: string, info: WrapInfo) {
  const key = await pairKey(myPrivate, theirPublic, info);
  const iv = randomBytes(12);
  const raw = await subtle().exportKey("raw", chatKey);
  const wrapped = await subtle().encrypt({ name: "AES-GCM", iv }, key, raw);
  return { wrapped: toBase64(wrapped), iv: toBase64(iv) };
}

/** Opens a chat key someone locked for you. `theirPublic` is the public key of whoever locked it. */
export async function unwrapChatKey(
  wrapped: { wrapped: string; iv: string },
  myPrivate: CryptoKey,
  theirPublic: string,
  info: WrapInfo,
): Promise<CryptoKey> {
  const key = await pairKey(myPrivate, theirPublic, info);
  let raw: ArrayBuffer;
  try {
    raw = await subtle().decrypt({ name: "AES-GCM", iv: fromBase64(wrapped.iv) }, key, fromBase64(wrapped.wrapped));
  } catch {
    throw new E2eeError("cannot-open", "This chat's key couldn't be opened.");
  }
  // Exportable so this person can share it with members who join later.
  return subtle().importKey("raw", raw, "AES-GCM", true, ["encrypt", "decrypt"]);
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
export type Attachment = {
  id: string;
  name: string;
  type: string;
  size: number;
  key: string;
  iv: string;
  /** Pictures: width and height, so the space is kept while it loads. */
  width?: number;
  height?: number;
};

/** A to-do shared into a chat. */
export type TaskCard = { id: string; projectId: string; title: string };

export type MessageBody = {
  text: string;
  attachments?: Attachment[];
  task?: TaskCard;
};

export type MessageContext = { conversationId: string; senderId: string; messageId: string; keyVersion: number };

function pad(data: Uint8Array): Uint8Array<ArrayBuffer> {
  // [4-byte length][data][zeros up to a multiple of PAD_BLOCK]
  const total = Math.ceil((data.length + 4) / PAD_BLOCK) * PAD_BLOCK;
  const out = new Uint8Array(total);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(data, 4);
  return out;
}

function unpad(data: Uint8Array): Uint8Array {
  if (data.length < 4) throw new E2eeError("cannot-open", "This message couldn't be opened.");
  const n = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
  if (n > data.length - 4) throw new E2eeError("cannot-open", "This message couldn't be opened.");
  return data.subarray(4, 4 + n);
}

const messageContext = (c: MessageContext) => context("message", [c.conversationId, c.senderId, c.messageId, c.keyVersion]);

export async function encryptMessage(chatKey: CryptoKey, body: MessageBody, ctx: MessageContext) {
  const iv = randomBytes(12);
  const data = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: messageContext(ctx) },
    chatKey,
    pad(bytes(JSON.stringify(body))),
  );
  return { iv: toBase64(iv), ciphertext: toBase64(data) };
}

export async function decryptMessage(chatKey: CryptoKey, sealed: { iv: string; ciphertext: string }, ctx: MessageContext): Promise<MessageBody> {
  let data: ArrayBuffer;
  try {
    data = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: messageContext(ctx) },
      chatKey,
      fromBase64(sealed.ciphertext),
    );
  } catch {
    throw new E2eeError("cannot-open", "This message couldn't be opened.");
  }
  let body: unknown;
  try {
    body = JSON.parse(dec.decode(unpad(new Uint8Array(data))));
  } catch {
    throw new E2eeError("cannot-open", "This message couldn't be opened.");
  }
  return cleanBody(body);
}

// What arrives was written by another person's browser: accept only the expected shape.
function cleanBody(value: unknown): MessageBody {
  const v = (value ?? {}) as Record<string, unknown>;
  const text = typeof v.text === "string" ? v.text.slice(0, 20_000) : "";
  const attachments = Array.isArray(v.attachments)
    ? v.attachments.slice(0, 10).flatMap((a): Attachment[] => {
        const x = (a ?? {}) as Record<string, unknown>;
        if (typeof x.id !== "string" || typeof x.key !== "string" || typeof x.iv !== "string") return [];
        if (!/^[0-9a-f-]{36}$/i.test(x.id)) return [];
        return [{
          id: x.id,
          name: typeof x.name === "string" ? x.name.slice(0, 200) : "file",
          type: typeof x.type === "string" ? x.type.slice(0, 100) : "application/octet-stream",
          size: typeof x.size === "number" && x.size >= 0 ? x.size : 0,
          key: x.key,
          iv: x.iv,
          ...(typeof x.width === "number" && typeof x.height === "number" && x.width > 0 && x.height > 0
            ? { width: Math.min(x.width, 10000), height: Math.min(x.height, 10000) }
            : {}),
        }];
      })
    : undefined;
  const t = (v.task ?? null) as Record<string, unknown> | null;
  const task =
    t && typeof t.id === "string" && typeof t.projectId === "string" && typeof t.title === "string" &&
    /^[0-9a-f-]{36}$/i.test(t.id) && /^[0-9a-f-]{36}$/i.test(t.projectId)
      ? { id: t.id, projectId: t.projectId, title: t.title.slice(0, 300) }
      : undefined;
  return { text, ...(attachments?.length ? { attachments } : {}), ...(task ? { task } : {}) };
}

// ---------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------
export type ReactionContext = { conversationId: string; messageId: string; userId: string; keyVersion: number };
const reactionContext = (c: ReactionContext) => context("reaction", [c.conversationId, c.messageId, c.userId, c.keyVersion]);

export async function encryptReaction(chatKey: CryptoKey, emoji: string, ctx: ReactionContext) {
  const iv = randomBytes(12);
  // Padded to 32 bytes so the size doesn't hint which emoji it is.
  const raw = bytes(emoji.slice(0, 16));
  const padded = new Uint8Array(Math.max(32, Math.ceil((raw.length + 1) / 32) * 32));
  padded[0] = raw.length;
  padded.set(raw, 1);
  const data = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: reactionContext(ctx) }, chatKey, padded);
  return { iv: toBase64(iv), ciphertext: toBase64(data) };
}

export async function decryptReaction(chatKey: CryptoKey, sealed: { iv: string; ciphertext: string }, ctx: ReactionContext): Promise<string> {
  try {
    const data = new Uint8Array(
      await subtle().decrypt({ name: "AES-GCM", iv: fromBase64(sealed.iv), additionalData: reactionContext(ctx) }, chatKey, fromBase64(sealed.ciphertext)),
    );
    return dec.decode(data.subarray(1, 1 + data[0]));
  } catch {
    throw new E2eeError("cannot-open", "This reaction couldn't be opened.");
  }
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
export async function encryptFile(data: ArrayBuffer, fileId: string) {
  const key = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = randomBytes(12);
  const sealed = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: context("file", [fileId]) }, key, data);
  return { data: sealed, key: toBase64(await subtle().exportKey("raw", key)), iv: toBase64(iv) };
}

export async function decryptFile(data: ArrayBuffer, file: { id: string; key: string; iv: string }): Promise<ArrayBuffer> {
  try {
    const key = await subtle().importKey("raw", fromBase64(file.key), "AES-GCM", false, ["decrypt"]);
    return await subtle().decrypt({ name: "AES-GCM", iv: fromBase64(file.iv), additionalData: context("file", [file.id]) }, key, data);
  } catch {
    throw new E2eeError("cannot-open", "This file couldn't be opened.");
  }
}

// ---------------------------------------------------------------------------
// Security codes: compare them in person (or on a call) to be sure nobody —
// including whoever runs the server — has swapped in their own key.
// ---------------------------------------------------------------------------
async function personCode(userId: string, publicKey: string): Promise<string[]> {
  const hash = new Uint8Array(await subtle().digest("SHA-256", bytes(`${PROTOCOL}|code|${userId}|${publicKey}`)));
  const groups: string[] = [];
  for (let i = 0; i < 6; i++) {
    const n = ((hash[i * 5] * 2 ** 32) + (hash[i * 5 + 1] << 24 >>> 0) + (hash[i * 5 + 2] << 16) + (hash[i * 5 + 3] << 8) + hash[i * 5 + 4]) % 100000;
    groups.push(String(n).padStart(5, "0"));
  }
  return groups;
}

/** 12 groups of 5 digits. The same for both people (whoever opens it). */
export async function securityCode(a: { userId: string; publicKey: string }, b: { userId: string; publicKey: string }): Promise<string[]> {
  const [first, second] = a.userId < b.userId ? [a, b] : [b, a];
  return [...(await personCode(first.userId, first.publicKey)), ...(await personCode(second.userId, second.publicKey))];
}
