import type { ISODate } from './types';

/**
 * Dates in PAGE are calendar days, handled as `YYYY-MM-DD` strings.
 *
 * Every helper here works in the user's local timezone. Using Date objects for
 * day arithmetic is the classic source of off-by-one bugs: `new Date('2026-03-01')`
 * is parsed as UTC midnight, which is the previous day in the Americas. Parsing
 * the parts by hand avoids the whole class of problem.
 */

export function toISODate(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function today(): ISODate {
  return toISODate(new Date());
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Whole days from `a` to `b`. Negative when `b` is before `a`. */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = parseISODate(b).getTime() - parseISODate(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** Days until a date from today. Negative means overdue. */
export function daysUntil(s: ISODate): number {
  return daysBetween(today(), s);
}

export function isPast(s: ISODate): boolean {
  return daysUntil(s) < 0;
}

export function isToday(s: ISODate): boolean {
  return s === today();
}

export function startOfWeek(s: ISODate, weekStart: 0 | 1 = 1): ISODate {
  const d = parseISODate(s);
  const shift = (d.getDay() - weekStart + 7) % 7;
  d.setDate(d.getDate() - shift);
  return toISODate(d);
}

export function startOfMonth(s: ISODate): ISODate {
  const d = parseISODate(s);
  d.setDate(1);
  return toISODate(d);
}

export function endOfMonth(s: ISODate): ISODate {
  const d = parseISODate(s);
  d.setMonth(d.getMonth() + 1, 0);
  return toISODate(d);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "14 Mar" or "14 Mar 2027" when the year differs from the current one. */
export function formatDate(s: ISODate | null): string {
  if (!s) return 'No date';
  const d = parseISODate(s);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return sameYear ? base : `${base} ${d.getFullYear()}`;
}

export function formatDateLong(s: ISODate): string {
  const d = parseISODate(s);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function monthLabel(s: ISODate): string {
  const d = parseISODate(s);
  return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function weekdayShort(s: ISODate): string {
  return WEEKDAYS[parseISODate(s).getDay()];
}

/**
 * Human phrasing for a due date. Reads as a status, not a calculation —
 * "in 3 days" rather than "3", "4 days late" rather than "-4".
 */
export function relativeDue(s: ISODate | null): string {
  if (!s) return 'No date';
  const n = daysUntil(s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return '1 day late';
  if (n < 0) return `${-n} days late`;
  if (n < 7) return `in ${n} days`;
  if (n < 14) return 'in 1 week';
  if (n < 60) return `in ${Math.round(n / 7)} weeks`;
  return `in ${Math.round(n / 30)} months`;
}

export function monthDays(anchor: ISODate, weekStart: 0 | 1 = 1): ISODate[] {
  const first = startOfMonth(anchor);
  const last = endOfMonth(anchor);
  const gridStart = startOfWeek(first, weekStart);
  const out: ISODate[] = [];
  let cursor = gridStart;
  // Six rows always, so the grid never changes height between months.
  for (let i = 0; i < 42; i++) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  void last;
  return out;
}

export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard++ < 1000) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}
