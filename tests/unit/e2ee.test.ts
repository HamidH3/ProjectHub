import { describe, expect, it } from "vitest";
import {
  E2eeError,
  changePassphrase,
  createIdentity,
  decryptFile,
  decryptMessage,
  decryptReaction,
  encryptFile,
  encryptMessage,
  encryptReaction,
  fromBase64,
  importPublicKey,
  lockPrivateKey,
  newChatKey,
  newId,
  publicKeyMatches,
  securityCode,
  toBase64,
  unlockPrivateKey,
  unwrapChatKey,
  wrapChatKey,
  type WrapInfo,
} from "@/lib/e2ee/crypto";

const ALICE = "0e0e0000-0000-4000-8000-00000000a11c";
const CAROL = "0e0e0000-0000-4000-8000-00000000ca01";
const CHAT = "0e0e0000-0000-4000-8000-0000000000c0";
// Fewer rounds in tests so they run quickly; the app uses 600,000.
const FAST = 1000;

const info = (over: Partial<WrapInfo> = {}): WrapInfo => ({
  conversationId: CHAT, version: 1, senderId: ALICE, senderKeyVersion: 1, recipientId: CAROL, recipientKeyVersion: 1, ...over,
});

describe("base64", () => {
  it("round-trips bytes", () => {
    const b = new Uint8Array([0, 1, 2, 250, 255]);
    expect([...fromBase64(toBase64(b))]).toEqual([...b]);
  });
  it("rejects garbage", () => {
    expect(() => fromBase64("not base64!!")).toThrow(E2eeError);
  });
});

describe("key pairs and the passphrase backup", () => {
  it("makes a publishable public key", async () => {
    const { identity } = await createIdentity();
    expect(fromBase64(identity.publicKey).length).toBe(65);
    await expect(importPublicKey(identity.publicKey)).resolves.toBeTruthy();
  });

  it("the everyday private key can't be exported", async () => {
    const { identity } = await createIdentity();
    expect(identity.privateKey.extractable).toBe(false);
  });

  it("locks and unlocks with the right passphrase", async () => {
    const { identity, privateKeyBytes } = await createIdentity();
    const locked = await lockPrivateKey(privateKeyBytes, "correct horse battery", { userId: ALICE, version: 1 }, FAST);
    expect(locked.encrypted).not.toContain(toBase64(privateKeyBytes).slice(0, 20));
    const key = await unlockPrivateKey(locked, "correct horse battery", { userId: ALICE, version: 1 });
    expect(await publicKeyMatches(key, identity.publicKey)).toBe(true);
  });

  it("can change the passphrase, keeping the same key", async () => {
    const { identity, privateKeyBytes } = await createIdentity();
    const who = { userId: ALICE, version: 1 };
    const locked = await lockPrivateKey(privateKeyBytes, "first passphrase", who, FAST);
    await expect(changePassphrase(locked, "not it at all", "second passphrase", who, FAST)).rejects.toMatchObject({ code: "wrong-passphrase" });
    const relocked = await changePassphrase(locked, "first passphrase", "second passphrase", who, FAST);
    expect(await publicKeyMatches(await unlockPrivateKey(relocked, "second passphrase", who), identity.publicKey)).toBe(true);
    await expect(unlockPrivateKey(relocked, "first passphrase", who)).rejects.toBeInstanceOf(E2eeError);
  });

  it("refuses the wrong passphrase", async () => {
    const { privateKeyBytes } = await createIdentity();
    const locked = await lockPrivateKey(privateKeyBytes, "correct horse battery", { userId: ALICE, version: 1 }, FAST);
    await expect(unlockPrivateKey(locked, "wrong horse battery", { userId: ALICE, version: 1 })).rejects.toMatchObject({ code: "wrong-passphrase" });
  });

  it("a backup can't be passed off as someone else's", async () => {
    const { privateKeyBytes } = await createIdentity();
    const locked = await lockPrivateKey(privateKeyBytes, "correct horse battery", { userId: ALICE, version: 1 }, FAST);
    await expect(unlockPrivateKey(locked, "correct horse battery", { userId: CAROL, version: 1 })).rejects.toBeInstanceOf(E2eeError);
  });

  it("insists on a passphrase of at least 8 characters", async () => {
    const { privateKeyBytes } = await createIdentity();
    await expect(lockPrivateKey(privateKeyBytes, "short", { userId: ALICE, version: 1 }, FAST)).rejects.toMatchObject({ code: "bad-input" });
  });

  it("tells a matching key pair from a different one", async () => {
    const a = await createIdentity();
    const b = await createIdentity();
    expect(await publicKeyMatches(a.identity.privateKey, b.identity.publicKey)).toBe(false);
  });

  it("rejects a malformed public key", async () => {
    await expect(importPublicKey(toBase64(new Uint8Array(65)))).rejects.toBeInstanceOf(E2eeError);
    await expect(importPublicKey(toBase64(new Uint8Array(10)))).rejects.toBeInstanceOf(E2eeError);
  });
});

describe("sharing a chat key", () => {
  it("only the intended person can open it", async () => {
    const alice = (await createIdentity()).identity;
    const carol = (await createIdentity()).identity;
    const eve = (await createIdentity()).identity;
    const chatKey = await newChatKey();
    const wrapped = await wrapChatKey(chatKey, alice.privateKey, carol.publicKey, info());

    const opened = await unwrapChatKey(wrapped, carol.privateKey, alice.publicKey, info());
    const sealed = await encryptMessage(chatKey, { text: "hi" }, { conversationId: CHAT, senderId: ALICE, messageId: newId(), keyVersion: 1 });
    expect(sealed.ciphertext).toBeTruthy();
    expect(toBase64(await crypto.subtle.exportKey("raw", opened))).toBe(toBase64(await crypto.subtle.exportKey("raw", chatKey)));

    await expect(unwrapChatKey(wrapped, eve.privateKey, alice.publicKey, info())).rejects.toMatchObject({ code: "cannot-open" });
  });

  it("a key locked for one chat or version won't open as another", async () => {
    const alice = (await createIdentity()).identity;
    const carol = (await createIdentity()).identity;
    const wrapped = await wrapChatKey(await newChatKey(), alice.privateKey, carol.publicKey, info());
    await expect(unwrapChatKey(wrapped, carol.privateKey, alice.publicKey, info({ version: 2 }))).rejects.toBeInstanceOf(E2eeError);
    await expect(unwrapChatKey(wrapped, carol.privateKey, alice.publicKey, info({ conversationId: newId() }))).rejects.toBeInstanceOf(E2eeError);
  });

  it("you can lock a key for yourself (to read your own messages on another device)", async () => {
    const alice = (await createIdentity()).identity;
    const k = await newChatKey();
    const self = info({ recipientId: ALICE });
    const wrapped = await wrapChatKey(k, alice.privateKey, alice.publicKey, self);
    await expect(unwrapChatKey(wrapped, alice.privateKey, alice.publicKey, self)).resolves.toBeTruthy();
  });
});

describe("messages", () => {
  const ctx = { conversationId: CHAT, senderId: ALICE, messageId: newId(), keyVersion: 1 };

  it("round-trip text, attachments and to-do cards", async () => {
    const k = await newChatKey();
    const body = {
      text: "See the plan 📎",
      attachments: [{ id: newId(), name: "plan.pdf", type: "application/pdf", size: 1234, key: "k", iv: "i" }],
      task: { id: newId(), projectId: newId(), title: "Send the plan" },
    };
    const sealed = await encryptMessage(k, body, ctx);
    expect(atob(sealed.ciphertext)).not.toContain("plan");
    expect(await decryptMessage(k, sealed, ctx)).toEqual(body);
  });

  it("hide how long a message is", async () => {
    const k = await newChatKey();
    const short = await encryptMessage(k, { text: "ok" }, ctx);
    const longer = await encryptMessage(k, { text: "a somewhat longer message, still under a block" }, ctx);
    expect(fromBase64(short.ciphertext).length).toBe(fromBase64(longer.ciphertext).length);
  });

  it("can't be moved to another chat, sender or message id", async () => {
    const k = await newChatKey();
    const sealed = await encryptMessage(k, { text: "secret" }, ctx);
    for (const other of [{ ...ctx, conversationId: newId() }, { ...ctx, senderId: CAROL }, { ...ctx, messageId: newId() }, { ...ctx, keyVersion: 2 }]) {
      await expect(decryptMessage(k, sealed, other)).rejects.toMatchObject({ code: "cannot-open" });
    }
  });

  it("can't be read with a different key, or after tampering", async () => {
    const sealed = await encryptMessage(await newChatKey(), { text: "secret" }, ctx);
    await expect(decryptMessage(await newChatKey(), sealed, ctx)).rejects.toBeInstanceOf(E2eeError);
    const k = await newChatKey();
    const s2 = await encryptMessage(k, { text: "secret" }, ctx);
    const b = fromBase64(s2.ciphertext);
    b[5] ^= 1;
    await expect(decryptMessage(k, { iv: s2.iv, ciphertext: toBase64(b) }, ctx)).rejects.toBeInstanceOf(E2eeError);
  });

  it("drop anything unexpected another browser put in", async () => {
    const k = await newChatKey();
    const sealed = await encryptMessage(k, {
      text: "x",
      attachments: [{ id: "../../etc", name: "a", type: "t", size: 1, key: "k", iv: "i" }],
      // @ts-expect-error — extra field a hostile client might add
      html: "<script>",
    }, ctx);
    const body = await decryptMessage(k, sealed, ctx);
    expect(body).toEqual({ text: "x" });
  });
});

describe("reactions and files", () => {
  it("reactions round-trip and are the same size whatever the emoji", async () => {
    const k = await newChatKey();
    const rc = { conversationId: CHAT, messageId: newId(), userId: CAROL, keyVersion: 1 };
    const a = await encryptReaction(k, "👍", rc);
    const b = await encryptReaction(k, "🎉", rc);
    expect(await decryptReaction(k, a, rc)).toBe("👍");
    expect(a.ciphertext.length).toBe(b.ciphertext.length);
    await expect(decryptReaction(k, a, { ...rc, userId: ALICE })).rejects.toBeInstanceOf(E2eeError);
  });

  it("files are encrypted with their own key and tied to their id", async () => {
    const id = newId();
    const data = new TextEncoder().encode("hello file").buffer as ArrayBuffer;
    const sealed = await encryptFile(data, id);
    expect(new TextDecoder().decode(sealed.data)).not.toContain("hello");
    const back = await decryptFile(sealed.data, { id, key: sealed.key, iv: sealed.iv });
    expect(new TextDecoder().decode(back)).toBe("hello file");
    await expect(decryptFile(sealed.data, { id: newId(), key: sealed.key, iv: sealed.iv })).rejects.toBeInstanceOf(E2eeError);
  });
});

describe("security codes", () => {
  it("are the same for both people and change when a key changes", async () => {
    const a = { userId: ALICE, publicKey: (await createIdentity()).identity.publicKey };
    const c = { userId: CAROL, publicKey: (await createIdentity()).identity.publicKey };
    const one = await securityCode(a, c);
    expect(one).toHaveLength(12);
    expect(one.every((g) => /^\d{5}$/.test(g))).toBe(true);
    expect(await securityCode(c, a)).toEqual(one);
    const c2 = { userId: CAROL, publicKey: (await createIdentity()).identity.publicKey };
    expect(await securityCode(a, c2)).not.toEqual(one);
  });
});
