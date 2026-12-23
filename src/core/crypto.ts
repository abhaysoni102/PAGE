/**
 * Optional passphrase encryption for backup files.
 *
 * AES-256-GCM with a key derived by PBKDF2-SHA256 at 310,000 iterations
 * (the figure OWASP recommends for PBKDF2-HMAC-SHA256). Both primitives come
 * from WebCrypto, which is in every current browser — no dependency, and no
 * hand-rolled cryptography.
 *
 * A fresh 16-byte salt and 12-byte IV are generated per export and stored in
 * the clear alongside the ciphertext, which is how both are meant to be used:
 * they need to be unique, not secret. The passphrase is never stored.
 */

const PBKDF2_ITERATIONS = 310_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedEnvelope {
  format: 'page.encrypted.v1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJSON(value: unknown, passphrase: string): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const plaintext = encoder.encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource,
  );
  return {
    format: 'page.encrypted.v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptJSON(envelope: EncryptedEnvelope, passphrase: string): Promise<unknown> {
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const key = await deriveKey(passphrase, salt, envelope.iterations ?? PBKDF2_ITERATIONS);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      fromBase64(envelope.ciphertext) as BufferSource,
    );
  } catch {
    // GCM authentication failed: wrong passphrase, or the file was altered.
    throw new Error('Wrong passphrase, or this backup has been modified.');
  }
  return JSON.parse(decoder.decode(plaintext));
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as EncryptedEnvelope).format === 'page.encrypted.v1'
  );
}

/* ------------------------------------------------------------------ */
/* Vault primitives — a key derived once, reused for many writes       */
/* ------------------------------------------------------------------ */

/**
 * Deriving a key costs about half a second by design — that cost is what makes
 * a stolen database expensive to attack by guessing. It is therefore paid once
 * at unlock, and the resulting CryptoKey is reused for every save while the
 * app is open.
 *
 * The key is non-extractable, so even a script running on the page cannot read
 * the raw bytes back out of it.
 */
export async function deriveVaultKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable
    ['encrypt', 'decrypt'],
  );
}

export const newSalt = (): Uint8Array => crypto.getRandomValues(new Uint8Array(SALT_BYTES));

export const VAULT_ITERATIONS = PBKDF2_ITERATIONS;

export async function encryptWithKey(
  value: unknown,
  key: CryptoKey,
): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoder.encode(JSON.stringify(value)) as BufferSource,
  );
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(bytes)) };
}

export async function decryptWithKey(
  payload: { iv: string; ciphertext: string },
  key: CryptoKey,
): Promise<unknown> {
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(payload.iv) as BufferSource },
      key,
      fromBase64(payload.ciphertext) as BufferSource,
    );
  } catch {
    throw new Error('Wrong passphrase.');
  }
  return JSON.parse(decoder.decode(plaintext));
}

export const encodeSalt = toBase64;
export const decodeSalt = fromBase64;
