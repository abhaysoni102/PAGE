import {
  VAULT_ITERATIONS, decodeSalt, decryptWithKey, deriveVaultKey,
  encodeSalt, encryptWithKey, newSalt,
} from './crypto';
import type { Database } from './types';

/**
 * The vault — optional passphrase protection for the stored database.
 *
 * What this does and does not do, stated plainly, because the difference is
 * the whole point:
 *
 *   It DOES encrypt the records at rest. With the vault on, what sits in
 *   IndexedDB is AES-256-GCM ciphertext. Someone with your unlocked laptop
 *   who opens the browser's developer tools sees base64, not your deadlines.
 *
 *   It does NOT pretend to be a login. A "login screen" on a static site is
 *   theatre: the check runs in JavaScript the viewer controls, so it can be
 *   stepped over in a debugger, and the data sits in plain view underneath it
 *   regardless. There is no server here to authenticate against, so the only
 *   honest protection is making the stored bytes unreadable without a secret
 *   that is never stored.
 *
 * The key lives in this module's scope for the life of the page and is never
 * written anywhere. Closing the tab forgets it.
 *
 * There is no recovery. A forgotten passphrase means the records are gone, by
 * construction — anything that could restore them could also be used against
 * you. The UI therefore makes you take a backup before switching this on.
 */

export interface VaultEnvelope {
  __page_vault: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export function isVaultEnvelope(value: unknown): value is VaultEnvelope {
  return typeof value === 'object' && value !== null && (value as VaultEnvelope).__page_vault === 1;
}

/** Held in memory only, for as long as the page is open. */
let sessionKey: CryptoKey | null = null;
let sessionSalt: Uint8Array | null = null;
let sessionIterations = VAULT_ITERATIONS;

export const isUnlocked = (): boolean => sessionKey !== null;

export function forgetKey(): void {
  sessionKey = null;
  sessionSalt = null;
}

/** Turn an unlocked database into the envelope that gets stored. */
export async function seal(data: Database): Promise<VaultEnvelope> {
  if (!sessionKey || !sessionSalt) throw new Error('The vault is locked.');
  const { iv, ciphertext } = await encryptWithKey(data, sessionKey);
  return {
    __page_vault: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: sessionIterations,
    salt: encodeSalt(sessionSalt),
    iv,
    ciphertext,
  };
}

/**
 * Try a passphrase against a stored envelope. On success the derived key is
 * kept for the rest of the session; on failure nothing is retained.
 *
 * GCM authenticates as well as encrypts, so a wrong passphrase fails here
 * rather than producing plausible-looking rubbish.
 */
export async function unlock(envelope: VaultEnvelope, passphrase: string): Promise<Database> {
  const salt = decodeSalt(envelope.salt);
  const iterations = envelope.iterations ?? VAULT_ITERATIONS;
  const key = await deriveVaultKey(passphrase, salt, iterations);
  const data = (await decryptWithKey(envelope, key)) as Database;
  sessionKey = key;
  sessionSalt = salt;
  sessionIterations = iterations;
  return data;
}

/** Switch the vault on with a new passphrase. */
export async function enable(passphrase: string): Promise<void> {
  const salt = newSalt();
  sessionKey = await deriveVaultKey(passphrase, salt, VAULT_ITERATIONS);
  sessionSalt = salt;
  sessionIterations = VAULT_ITERATIONS;
}

/**
 * Replace the passphrase. A fresh salt is generated rather than reused, so the
 * new key is unrelated to the old one.
 */
export async function changePassphrase(
  envelope: VaultEnvelope,
  current: string,
  next: string,
): Promise<Database> {
  const data = await unlock(envelope, current); // throws on a wrong current
  await enable(next);
  return data;
}

/** Confirm a passphrase without changing session state beyond unlocking. */
export async function verify(envelope: VaultEnvelope, passphrase: string): Promise<boolean> {
  try {
    await unlock(envelope, passphrase);
    return true;
  } catch {
    return false;
  }
}

/**
 * Rough strength signal for the passphrase field.
 *
 * Length dominates: a long passphrase of common words beats a short one with
 * substitutions, so length is weighted heavily and character classes lightly.
 * This is guidance in the UI, never a gate.
 */
export function passphraseStrength(value: string): {
  score: 0 | 1 | 2 | 3;
  label: string;
  hint: string;
} {
  const length = value.length;
  const classes =
    Number(/[a-z]/.test(value)) + Number(/[A-Z]/.test(value)) +
    Number(/[0-9]/.test(value)) + Number(/[^A-Za-z0-9]/.test(value));

  if (length === 0) return { score: 0, label: '', hint: '' };
  if (length < 10) {
    return { score: 0, label: 'Too short', hint: 'Use at least four words, or twelve characters.' };
  }
  if (length < 16 && classes < 3) {
    return { score: 1, label: 'Weak', hint: 'Longer is worth more than complicated. Try a short sentence.' };
  }
  if (length < 20) {
    return { score: 2, label: 'Reasonable', hint: 'A few more words would make it much harder to guess.' };
  }
  return { score: 3, label: 'Strong', hint: 'Long enough that guessing is impractical.' };
}
