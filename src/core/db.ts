import { EMPTY_DB, SCHEMA_VERSION, type Database } from './types';
import { migrate } from './migrations';
import { isUnlocked, isVaultEnvelope, seal, type VaultEnvelope } from './vault';

/**
 * Persistence.
 *
 * The whole database is one JSON value held in IndexedDB under a single key.
 * That is a deliberate simplification: PAGE is single-user and the dataset is
 * measured in thousands of records, not millions, so the cost of rewriting the
 * document on every change is a fraction of a millisecond — and in exchange,
 * every read is synchronous against an in-memory copy and every write is
 * atomic. Splitting into object stores per entity would buy nothing here and
 * would make a consistent export much harder.
 *
 * IndexedDB rather than localStorage because localStorage is capped at a few
 * megabytes, is synchronous (so it blocks the main thread), and stores only
 * strings. IndexedDB has a quota measured in hundreds of megabytes and stores
 * structured values directly.
 */

const DB_NAME = 'page';
const DB_VERSION = 1;
const STORE = 'state';
const KEY = 'database';

let connection: IDBDatabase | null = null;

function open(): Promise<IDBDatabase> {
  if (connection) return Promise.resolve(connection);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      connection = request.result;
      connection.onversionchange = () => {
        connection?.close();
        connection = null;
      };
      resolve(connection);
    };
    request.onerror = () => reject(request.error ?? new Error('IndexedDB refused to open'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another open tab'));
  });
}

/** True when this browser can persist at all (private windows sometimes cannot). */
export async function isAvailable(): Promise<boolean> {
  try {
    await open();
    return true;
  } catch {
    return false;
  }
}

async function readRaw(): Promise<unknown> {
  const db = await open();
  return new Promise<unknown>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * What is actually in storage: either a readable database, or a sealed vault
 * that needs a passphrase first.
 */
export type Stored =
  | { locked: false; db: Database }
  | { locked: true; envelope: VaultEnvelope };

export async function load(): Promise<Stored> {
  const raw = await readRaw();
  if (!raw) return { locked: false, db: structuredClone(EMPTY_DB) };
  if (isVaultEnvelope(raw)) return { locked: true, envelope: raw };
  return { locked: false, db: migrate(raw) };
}

async function writeRaw(value: unknown): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Write aborted — storage may be full'));
  });
}

/**
 * Save, encrypting first whenever the vault is on.
 *
 * The check is made here rather than at each call site so there is exactly one
 * path to disk. A new view that forgets about the vault cannot accidentally
 * write plaintext over a sealed database.
 */
export async function save(data: Database): Promise<void> {
  const stamped = { ...data, schemaVersion: SCHEMA_VERSION };
  await writeRaw(isUnlocked() ? await seal(stamped) : stamped);
}

/** Write plaintext regardless of vault state. Used only when turning it off. */
export async function savePlain(data: Database): Promise<void> {
  await writeRaw({ ...data, schemaVersion: SCHEMA_VERSION });
}

/** True when the stored database is sealed. */
export async function isVaultEnabled(): Promise<boolean> {
  return isVaultEnvelope(await readRaw());
}

/** The sealed envelope, for unlocking or for changing the passphrase. */
export async function readEnvelope(): Promise<VaultEnvelope | null> {
  const raw = await readRaw();
  return isVaultEnvelope(raw) ? raw : null;
}

export async function clear(): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Ask the browser not to evict this origin's data when disk runs low.
 * Chrome and Firefox grant this silently once the site has been used a little;
 * there is nothing to do if it is refused beyond telling the user to export.
 */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

/**
 * Whether this origin's storage is exempt from eviction.
 *
 * Browsers may clear "best effort" storage when the disk runs low. Persistent
 * storage is never cleared without the user asking. Chrome grants it silently
 * once a site has been used a little or installed; Firefox prompts.
 */
export async function isPersisted(): Promise<boolean> {
  if (!navigator.storage?.persisted) return false;
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

export async function estimateUsage(): Promise<{ usedBytes: number; quotaBytes: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage, quota } = await navigator.storage.estimate();
  return { usedBytes: usage ?? 0, quotaBytes: quota ?? 0 };
}
