/** Short, sortable, collision-resistant ids. No dependency needed. */

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function randomPart(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/**
 * Time-prefixed id: the first 8 characters are the creation time in base 36,
 * so ids sort chronologically as plain strings. The suffix makes collisions
 * effectively impossible.
 */
export function newId(prefix = ''): string {
  const time = Date.now().toString(36).padStart(8, '0');
  return `${prefix}${time}${randomPart(6)}`;
}

export const nowISO = (): string => new Date().toISOString();
