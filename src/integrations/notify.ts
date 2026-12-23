import { today } from '../core/time';
import type { Database } from '../core/types';
import { isLive, overdue } from '../domain/deadlines';

/**
 * Browser notifications, used sparingly on purpose.
 *
 * Only two things are worth interrupting someone for: a deadline that is due
 * today, and one that is already past. Everything else is visible on Home when
 * they choose to look. A tool that notifies about work due next week trains
 * you to dismiss it, after which it cannot notify you about anything.
 *
 * At most one notification per day, deduplicated by date in sessionStorage so a
 * reload does not re-fire it.
 */

const DEDUPE_KEY = 'page:last-notified';

export type PermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

export function permissionState(): PermissionState {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission as PermissionState;
}

export async function requestPermission(): Promise<PermissionState> {
  if (typeof Notification === 'undefined') return 'unsupported';
  const result = await Notification.requestPermission();
  return result as PermissionState;
}

export interface Brief {
  dueToday: string[];
  overdue: string[];
  isEmpty: boolean;
}

export function buildBrief(db: Database): Brief {
  const now = today();
  const dueToday = db.deadlines.filter((d) => isLive(d) && d.due === now).map((d) => d.title);
  const late = overdue(db).map((d) => d.title);
  return { dueToday, overdue: late, isEmpty: dueToday.length === 0 && late.length === 0 };
}

function briefText(brief: Brief): { title: string; body: string } {
  const parts: string[] = [];
  if (brief.overdue.length > 0) {
    parts.push(
      `${brief.overdue.length} past due: ${brief.overdue.slice(0, 3).join(', ')}` +
        (brief.overdue.length > 3 ? '…' : ''),
    );
  }
  if (brief.dueToday.length > 0) {
    parts.push(
      `Due today: ${brief.dueToday.slice(0, 3).join(', ')}` +
        (brief.dueToday.length > 3 ? '…' : ''),
    );
  }
  const title =
    brief.overdue.length > 0
      ? `${brief.overdue.length} deadline${brief.overdue.length === 1 ? '' : 's'} past due`
      : `${brief.dueToday.length} due today`;
  return { title, body: parts.join(' · ') };
}

/**
 * Fire today's notification if there is something worth saying and one has not
 * already gone out today. Returns whether anything was shown.
 */
export function maybeNotify(db: Database): boolean {
  if (!db.settings.notifications) return false;
  if (permissionState() !== 'granted') return false;

  let lastNotified: string | null = null;
  try {
    lastNotified = sessionStorage.getItem(DEDUPE_KEY);
  } catch {
    // Storage can be blocked; proceeding means at most one extra notification.
  }
  const now = today();
  if (lastNotified === now) return false;

  const brief = buildBrief(db);
  if (brief.isEmpty) return false;

  const { title, body } = briefText(brief);
  try {
    new Notification(title, { body, tag: 'page-daily-brief', icon: './favicon.svg' });
    sessionStorage.setItem(DEDUPE_KEY, now);
    return true;
  } catch {
    return false;
  }
}
