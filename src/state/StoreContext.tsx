import {
  createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState,
  type ReactNode,
} from 'react';
import * as db from '../core/db';
import { EMPTY_DB, type Database } from '../core/types';
import { ensureWritePermission, writeThrough } from '../core/backup';
import { forgetKey, unlock as unlockVault, type VaultEnvelope } from '../core/vault';
import { reducer, type Action } from './reducer';

/**
 * The store.
 *
 * Loads once from IndexedDB, then holds the whole database in memory. Writes
 * are debounced by 300ms so a burst of keystrokes in a text field becomes one
 * disk write rather than thirty, and flushed on pagehide so nothing is lost if
 * the tab closes mid-debounce.
 *
 * When the vault is on, the load arrives sealed and nothing is readable until
 * a passphrase has been supplied. The decrypted database then lives in memory
 * exactly as it otherwise would; only what reaches disk differs.
 */

type Status = 'loading' | 'ready' | 'locked' | 'unavailable';

interface StoreValue {
  db: Database;
  dispatch: (action: Action) => void;
  status: Status;
  error: string | null;
  fileHandle: FileSystemFileHandle | null;
  setFileHandle: (handle: FileSystemFileHandle | null) => void;
  saving: boolean;
  /** True when a passphrase protects the stored database. */
  vaultEnabled: boolean;
  /** The sealed payload, present only while locked or for a passphrase change. */
  envelope: VaultEnvelope | null;
  unlock: (passphrase: string) => Promise<boolean>;
  lock: () => void;
  /** Re-read storage after the vault has been switched on or off. */
  refreshVault: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

const SAVE_DEBOUNCE_MS = 300;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, EMPTY_DB);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | null>(null);
  const [saving, setSaving] = useState(false);
  const [envelope, setEnvelope] = useState<VaultEnvelope | null>(null);

  const hydrated = useRef(false);
  const timer = useRef<number | null>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await db.load();
        if (cancelled) return;
        if (stored.locked) {
          setEnvelope(stored.envelope);
          setStatus('locked');
        } else {
          dispatch({ type: 'replaceAll', db: stored.db });
          setStatus('ready');
        }
        void db.requestPersistence();
      } catch (cause) {
        if (cancelled) return;
        setStatus('unavailable');
        setError(
          cause instanceof Error
            ? `Storage is unavailable: ${cause.message}. Changes will be lost when this tab closes.`
            : 'Storage is unavailable. Changes will be lost when this tab closes.',
        );
      } finally {
        setTimeout(() => {
          hydrated.current = true;
        }, 0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const flush = useCallback(async (value: Database) => {
    setSaving(true);
    try {
      await db.save(value);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save to this browser.');
    }
    // Safe with the vault on: writeThrough seals the payload first, so the
    // linked file holds ciphertext rather than plaintext.
    if (fileHandle) {
      try {
        if (await ensureWritePermission(fileHandle)) await writeThrough(fileHandle, value);
      } catch {
        /* ignore — the browser copy is authoritative */
      }
    }
    setSaving(false);
  }, [fileHandle]);

  useEffect(() => {
    if (!hydrated.current || status !== 'ready') return;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void flush(latest.current);
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [state, status, flush]);

  useEffect(() => {
    const onHide = () => {
      if (hydrated.current && status === 'ready') void db.save(latest.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [status]);

  const unlock = useCallback(async (passphrase: string): Promise<boolean> => {
    if (!envelope) return false;
    try {
      const data = await unlockVault(envelope, passphrase);
      dispatch({ type: 'replaceAll', db: data });
      setStatus('ready');
      return true;
    } catch {
      return false;
    }
  }, [envelope]);

  const lock = useCallback(() => {
    // Flush first: anything typed since the last debounce must not be lost.
    void db.save(latest.current).finally(() => {
      forgetKey();
      dispatch({ type: 'replaceAll', db: EMPTY_DB });
      void db.readEnvelope().then((found) => {
        setEnvelope(found);
        setStatus(found ? 'locked' : 'ready');
      });
    });
  }, []);

  const refreshVault = useCallback(async () => {
    setEnvelope(await db.readEnvelope());
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      db: state, dispatch, status, error, fileHandle, setFileHandle, saving,
      vaultEnabled: envelope !== null, envelope, unlock, lock, refreshVault,
    }),
    [state, status, error, fileHandle, saving, envelope, unlock, lock, refreshVault],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside <StoreProvider>');
  return value;
}

export function useDb(): Database {
  return useStore().db;
}

export function useDispatch(): (action: Action) => void {
  return useStore().dispatch;
}
