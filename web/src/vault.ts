// On-device storage. Your Focusmate key and your sessions live ONLY here, in this browser's IndexedDB,
// encrypted with an AES-256-GCM key that the browser generates and marks non-exportable: the raw key can
// never be read out, not even by this site's own code. Nothing in this file talks to our server.

const DB_NAME = 'focus-league';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      // Another tab is wiping this device: let go at once and reload, so no tab keeps the key in memory.
      req.result.onversionchange = () => {
        req.result.close();
        location.reload();
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

let dbp: Promise<IDBDatabase> | null = null;
const db = () => (dbp ??= open());

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const rawGet = <T>(k: string) => tx<T | undefined>('readonly', (s) => s.get(k) as IDBRequest<T | undefined>);
const rawSet = (k: string, v: unknown) => tx('readwrite', (s) => s.put(v, k));
const rawDel = (k: string) => tx('readwrite', (s) => s.delete(k));

/** The device key: generated here, stored as a non-extractable CryptoKey object. */
async function deviceKey(): Promise<CryptoKey> {
  const existing = await rawGet<CryptoKey>('device-key');
  if (existing) return existing;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await rawSet('device-key', k);
  return k;
}

interface Sealed {
  iv: Uint8Array<ArrayBuffer>;
  ct: ArrayBuffer;
}

/** Store a value encrypted with the device key. */
export async function putSecret(name: string, value: unknown): Promise<void> {
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) }, key, new TextEncoder().encode(JSON.stringify(value)));
  await rawSet('s:' + name, { iv, ct } satisfies Sealed);
}

export async function getSecret<T>(name: string): Promise<T | null> {
  const sealed = await rawGet<Sealed>('s:' + name);
  if (!sealed) return null;
  try {
    const key = await deviceKey();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData: new TextEncoder().encode(name) }, key, sealed.ct);
    return JSON.parse(new TextDecoder().decode(pt)) as T;
  } catch {
    return null;
  }
}

export const delSecret = (name: string) => rawDel('s:' + name);

/** Remove everything this site stored on this device. */
export async function wipeDevice(): Promise<void> {
  try {
    (await db()).close();
  } catch {
    /* not open */
  }
  dbp = null;
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
  localStorage.clear();
  sessionStorage.clear();
  try {
    new BroadcastChannel('focus-league').postMessage('wiped');
  } catch {
    /* old browser */
  }
}

// Other open tabs of this site reload after a wipe, dropping anything held in memory.
try {
  new BroadcastChannel('focus-league').onmessage = (e) => e.data === 'wiped' && location.reload();
} catch {
  /* old browser */
}
