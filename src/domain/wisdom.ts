import { today } from '../core/time';
import { WISDOM, WISDOM_BY_ID, type WisdomEntry } from '../data/wisdom';
import type { Settings } from '../core/types';

export type { WisdomEntry } from '../data/wisdom';

/**
 * Picking the entry of the day.
 *
 * One per calendar day, stable within the day (so refreshing does not reshuffle
 * it), and no repeat until the corpus has been exhausted. The shuffle is seeded
 * from the date itself, which means the choice is deterministic without storing
 * a queue — and the "seen" list only has to record what has been shown.
 */

/** xmushash-style 32-bit hash. Deterministic across browsers, unlike Math.random. */
function hashString(value: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export interface WisdomPick {
  entry: WisdomEntry;
  /** True when this is a freshly chosen entry for today rather than a repeat. */
  fresh: boolean;
}

export function pickForDay(settings: Settings, date = today()): WisdomPick {
  // Already chosen today — keep showing the same one.
  if (settings.wisdomShownOn === date && settings.wisdomShownId) {
    const existing = WISDOM_BY_ID.get(settings.wisdomShownId);
    if (existing) return { entry: existing, fresh: false };
  }

  const seen = new Set(settings.wisdomSeen);
  let pool = WISDOM.filter((entry) => !seen.has(entry.id));
  // Everything has been shown: start the cycle again.
  if (pool.length === 0) pool = WISDOM;

  const index = hashString(date) % pool.length;
  return { entry: pool[index], fresh: true };
}

/** Next entry on demand, skipping the current one. Used by the "another" button. */
export function pickAnother(currentId: string | null, settings: Settings): WisdomEntry {
  const seen = new Set(settings.wisdomSeen);
  let pool = WISDOM.filter((entry) => entry.id !== currentId && !seen.has(entry.id));
  if (pool.length === 0) pool = WISDOM.filter((entry) => entry.id !== currentId);
  if (pool.length === 0) return WISDOM[0];
  const index = hashString(`${today()}:${currentId ?? ''}:${seen.size}`) % pool.length;
  return pool[index];
}

export const corpusSize = (): number => WISDOM.length;

export function countByMode(): Record<string, number> {
  return WISDOM.reduce<Record<string, number>>((acc, entry) => {
    acc[entry.mode] = (acc[entry.mode] ?? 0) + 1;
    return acc;
  }, {});
}
