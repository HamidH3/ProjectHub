// This browser's own copy of your messages key, kept in IndexedDB. The private
// key is stored as a non-exportable CryptoKey: pages (including this one) can
// use it, but nothing can read its bytes out. Also remembers the keys other
// people had when you first saw them, so you're warned if one changes.
const DB = "projecthub-e2ee";
const DEVICE = "device";
const SEEN = "seen-keys";

export type DeviceKey = { userId: string; version: number; publicKey: string; privateKey: CryptoKey };
export type SeenKey = { id: string; publicKey: string; version: number; verified: boolean };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("This browser can't store a messages key."));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DEVICE)) db.createObjectStore(DEVICE, { keyPath: "userId" });
      if (!db.objectStoreNames.contains(SEEN)) db.createObjectStore(SEEN, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Couldn't open this browser's key store."));
  });
}

async function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = work(tx.objectStore(store));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("Couldn't use this browser's key store."));
      tx.onabort = () => reject(tx.error ?? new Error("Couldn't use this browser's key store."));
    });
  } finally {
    db.close();
  }
}

export async function loadDeviceKey(userId: string): Promise<DeviceKey | null> {
  try {
    return ((await run<DeviceKey>(DEVICE, "readonly", (s) => s.get(userId))) as DeviceKey | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function saveDeviceKey(key: DeviceKey): Promise<void> {
  await run(DEVICE, "readwrite", (s) => s.put(key));
}

/** "Lock messages on this device": forget the key here (the passphrase brings it back). */
export async function forgetDeviceKey(userId: string): Promise<void> {
  await run(DEVICE, "readwrite", (s) => s.delete(userId));
}

const seenId = (me: string, them: string) => `${me}:${them}`;

export async function loadSeenKeys(me: string): Promise<Map<string, SeenKey>> {
  const all = ((await run<SeenKey[]>(SEEN, "readonly", (s) => s.getAll()).catch(() => [])) ?? []) as SeenKey[];
  const out = new Map<string, SeenKey>();
  for (const k of all) if (k.id.startsWith(`${me}:`)) out.set(k.id.slice(me.length + 1), k);
  return out;
}

export async function saveSeenKey(me: string, them: string, key: { publicKey: string; version: number; verified: boolean }): Promise<void> {
  await run(SEEN, "readwrite", (s) => s.put({ id: seenId(me, them), ...key }));
}
