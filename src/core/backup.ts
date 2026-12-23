import { decryptJSON, encryptJSON, isEncryptedEnvelope } from './crypto';
import { migrate } from './migrations';
import { today } from './time';
import type { Database } from './types';
import { isUnlocked, isVaultEnvelope, seal, unlock as unlockVault } from './vault';

/**
 * Export and import.
 *
 * Two routes out of the app, because they solve different problems:
 *
 *  - Download a file. Works everywhere. Good for archives and for moving to
 *    another machine.
 *  - Link a file on disk via the File System Access API, after which PAGE
 *    writes straight through to it on every change. The data then lives as a
 *    real file you can put in Dropbox, back up, or open in a text editor —
 *    rather than inside a browser profile you cannot see. Chrome, Edge and
 *    Opera support this; Firefox and Safari do not, and fall back to download.
 */

export interface BackupFile {
  format: 'page.backup.v1';
  exportedAt: string;
  app: 'PAGE';
  data: Database;
}

function download(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function backupFilename(encrypted: boolean): string {
  return `page-backup-${today()}${encrypted ? '.enc' : ''}.json`;
}

export async function exportToDownload(data: Database, passphrase?: string): Promise<void> {
  const payload: BackupFile = {
    format: 'page.backup.v1',
    exportedAt: new Date().toISOString(),
    app: 'PAGE',
    data,
  };
  const body = passphrase
    ? JSON.stringify(await encryptJSON(payload, passphrase), null, 2)
    : JSON.stringify(payload, null, 2);
  download(backupFilename(Boolean(passphrase)), body);
}

export async function importFromText(text: string, passphrase?: string): Promise<Database> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }

  // Two encrypted shapes can arrive here: a backup you gave a passphrase to at
  // download time, and a live vault file written by write-through. Both are
  // AES-GCM; they differ only in which envelope wraps them.
  if (isEncryptedEnvelope(parsed)) {
    if (!passphrase) throw new Error('This backup is encrypted. Enter its passphrase.');
    parsed = await decryptJSON(parsed, passphrase);
  } else if (isVaultEnvelope(parsed)) {
    if (!passphrase) {
      throw new Error('This file is from an encrypted PAGE. Enter that passphrase.');
    }
    parsed = await unlockVault(parsed, passphrase);
  }

  const container = parsed as Partial<BackupFile>;
  const body = container?.format === 'page.backup.v1' ? container.data : parsed;
  if (!body || typeof body !== 'object') throw new Error('No PAGE data found in that file.');
  return migrate(body);
}

/* ---------------- File System Access API ---------------- */

type FileHandle = FileSystemFileHandle;

export const supportsFileLink = (): boolean =>
  typeof window !== 'undefined' && 'showSaveFilePicker' in window;

const PICKER_OPTIONS = {
  suggestedName: 'page-data.json',
  types: [{ description: 'PAGE data', accept: { 'application/json': ['.json'] as string[] } }],
};

export async function pickFileToWrite(): Promise<FileHandle | null> {
  if (!supportsFileLink()) return null;
  try {
    // @ts-expect-error -- showSaveFilePicker is not yet in the DOM lib types.
    return (await window.showSaveFilePicker(PICKER_OPTIONS)) as FileHandle;
  } catch {
    return null; // user cancelled
  }
}

export async function pickFileToRead(): Promise<FileHandle | null> {
  if (typeof window === 'undefined' || !('showOpenFilePicker' in window)) return null;
  try {
    // @ts-expect-error -- showOpenFilePicker is not yet in the DOM lib types.
    const [handle] = await window.showOpenFilePicker({ ...PICKER_OPTIONS, multiple: false });
    return (handle ?? null) as FileHandle;
  } catch {
    return null;
  }
}

/**
 * Write the linked file.
 *
 * With the vault on this writes the sealed envelope, not plaintext. That keeps
 * the file safe to put in a synced folder — OneDrive, Dropbox, iCloud — which
 * is the whole point of linking one: the copy follows you between machines
 * without the contents being readable by the sync provider, or by anyone who
 * finds the file.
 */
export async function writeThrough(handle: FileHandle, data: Database): Promise<void> {
  const body = isUnlocked()
    ? await seal(data)
    : ({
        format: 'page.backup.v1',
        exportedAt: new Date().toISOString(),
        app: 'PAGE',
        data,
      } satisfies BackupFile);
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(body, null, 2));
  await writable.close();
}

export async function readHandle(handle: FileHandle, passphrase?: string): Promise<Database> {
  const file = await handle.getFile();
  return importFromText(await file.text(), passphrase);
}

/**
 * A linked handle must be re-permitted after the browser restarts. Handles can
 * be kept in IndexedDB across sessions, but the permission cannot, so this is
 * called before each attempt to write.
 */
export async function ensureWritePermission(handle: FileHandle): Promise<boolean> {
  const options = { mode: 'readwrite' as const };
  // @ts-expect-error -- queryPermission is not yet in the DOM lib types.
  if ((await handle.queryPermission(options)) === 'granted') return true;
  // @ts-expect-error -- requestPermission is not yet in the DOM lib types.
  return (await handle.requestPermission(options)) === 'granted';
}
