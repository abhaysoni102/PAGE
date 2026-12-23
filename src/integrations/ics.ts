import { addDays, daysUntil, today } from '../core/time';
import type { Database, Deadline, ISODate } from '../core/types';
import { isLive } from '../domain/deadlines';
import { openStepsDue } from '../domain/plans';

/**
 * Calendar export, RFC 5545.
 *
 * This is the reminder mechanism that costs nothing and needs no account: a
 * .ics file imports into Google Calendar, Outlook, Apple Calendar and
 * everything else, and those apps already know how to notify you on a phone
 * you are actually holding. PAGE does not try to compete with them.
 *
 * Deadlines are written as all-day VEVENTs with a VALARM the morning before.
 * Re-importing the same file updates rather than duplicates, because the UID
 * is derived from the record id and SEQUENCE increments with the export.
 */

const CRLF = '\r\n';
const PRODID = '-//PAGE//Plan and Act for Global Elevation//EN';

/** RFC 5545 §3.1: lines are folded at 75 octets, continuations start with a space. */
function fold(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let remaining = line;
  parts.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);
  while (remaining.length > 0) {
    parts.push(' ' + remaining.slice(0, 74));
    remaining = remaining.slice(74);
  }
  return parts.join(CRLF);
}

/** RFC 5545 §3.3.11: backslash, semicolon, comma and newline must be escaped. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const stripDashes = (date: ISODate): string => date.replace(/-/g, '');

function stamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

interface EventInput {
  uid: string;
  date: ISODate;
  summary: string;
  description: string;
  /** Hours before 09:00 on the due day to fire a reminder. Null for none. */
  alarmDaysBefore: number | null;
  sequence: number;
}

function buildEvent(input: EventInput): string {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${stamp()}`,
    `DTSTART;VALUE=DATE:${stripDashes(input.date)}`,
    // DTEND is exclusive for all-day events, so it is the following day.
    `DTEND;VALUE=DATE:${stripDashes(addDays(input.date, 1))}`,
    `SEQUENCE:${input.sequence}`,
    fold(`SUMMARY:${escapeText(input.summary)}`),
    fold(`DESCRIPTION:${escapeText(input.description)}`),
    'TRANSP:TRANSPARENT',
  ];

  if (input.alarmDaysBefore !== null) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      fold(`DESCRIPTION:${escapeText(input.summary)}`),
      `TRIGGER:-PT${input.alarmDaysBefore * 24}H`,
      'END:VALARM',
    );
  }

  lines.push('END:VEVENT');
  return lines.join(CRLF);
}

export interface IcsOptions {
  /** Include steps from active plans that have their own dates. */
  includePlanSteps: boolean;
  /** Days before a deadline to set the reminder. 0 disables alarms. */
  alarmDaysBefore: number;
  /** Skip deadlines further out than this. 0 means no limit. */
  withinDays: number;
}

export const DEFAULT_ICS_OPTIONS: IcsOptions = {
  includePlanSteps: true,
  alarmDaysBefore: 1,
  withinDays: 0,
};

export function buildCalendar(db: Database, options: IcsOptions = DEFAULT_ICS_OPTIONS): string {
  const sequence = Math.floor(Date.now() / 60_000);
  const events: string[] = [];

  const withinRange = (date: ISODate): boolean => {
    if (options.withinDays <= 0) return true;
    const n = daysUntil(date);
    return n <= options.withinDays;
  };

  for (const deadline of db.deadlines) {
    if (!isLive(deadline) || !deadline.due || !withinRange(deadline.due)) continue;
    events.push(
      buildEvent({
        uid: `deadline-${deadline.id}@page.local`,
        date: deadline.due,
        summary: deadline.title,
        description: [deadline.detail, '', 'Tracked in PAGE.'].filter(Boolean).join('\n'),
        alarmDaysBefore: options.alarmDaysBefore > 0 ? options.alarmDaysBefore : null,
        sequence,
      }),
    );
  }

  if (options.includePlanSteps) {
    for (const plan of db.plans) {
      if (plan.archived || plan.status !== 'active') continue;
      for (const step of plan.steps) {
        if (step.done || !step.due || !withinRange(step.due)) continue;
        events.push(
          buildEvent({
            uid: `step-${step.id}@page.local`,
            date: step.due,
            summary: `${step.title} — ${plan.title}`,
            description: step.notes || `Step in plan: ${plan.title}`,
            alarmDaysBefore: null,
            sequence,
          }),
        );
      }
    }
  }

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:PAGE',
    'X-WR-CALDESC:Deadlines and plan steps from PAGE',
    ...events,
    'END:VCALENDAR',
  ].join(CRLF) + CRLF;
}

export function downloadCalendar(db: Database, options?: IcsOptions): void {
  const body = buildCalendar(db, options);
  const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `page-${today()}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function countExportable(db: Database, options: IcsOptions = DEFAULT_ICS_OPTIONS): number {
  const deadlines = db.deadlines.filter((d: Deadline) => isLive(d) && d.due).length;
  const steps = options.includePlanSteps ? openStepsDue(db, 3650).length : 0;
  return deadlines + steps;
}
