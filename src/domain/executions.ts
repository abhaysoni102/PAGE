import { addDays, daysBetween, today } from '../core/time';
import type { Database, Execution, ISODate, Outcome } from '../core/types';

/**
 * Execution records and what can be learned from a pile of them.
 *
 * The After-Action Review's four questions are the schema, in the order the
 * US Army's original format uses: what was planned, what really happened, why,
 * and what to do differently. Keeping "why" as its own field is what separates
 * a log from a feedback loop — the first three questions describe, only the
 * fourth changes anything.
 */

export const isComplete = (e: Execution): boolean =>
  e.expected.trim() !== '' && e.actual.trim() !== '' && e.why.trim() !== '' && e.nextTime.trim() !== '';

export function recent(db: Database, limit = 10): Execution[] {
  return db.executions
    .filter((e) => !e.archived)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export function inRange(db: Database, from: ISODate, to: ISODate): Execution[] {
  return db.executions.filter((e) => !e.archived && e.date >= from && e.date <= to);
}

export function outcomeCounts(executions: Execution[]): Record<Outcome, number> {
  const counts: Record<Outcome, number> = { shipped: 0, partial: 0, missed: 0, dropped: 0 };
  for (const e of executions) counts[e.outcome]++;
  return counts;
}

/** Share of executions that shipped outright. Null when there is nothing to judge. */
export function shipRate(executions: Execution[]): number | null {
  const judged = executions.filter((e) => e.outcome !== 'dropped');
  if (judged.length === 0) return null;
  return judged.filter((e) => e.outcome === 'shipped').length / judged.length;
}

/** Executions per day over a window, for the consistency heatmap. */
export function dailyCounts(db: Database, days: number): Array<{ date: ISODate; count: number }> {
  const start = addDays(today(), -(days - 1));
  const tally = new Map<ISODate, number>();
  for (const e of db.executions) {
    if (e.archived || e.date < start) continue;
    tally.set(e.date, (tally.get(e.date) ?? 0) + 1);
  }
  const out: Array<{ date: ISODate; count: number }> = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    out.push({ date, count: tally.get(date) ?? 0 });
  }
  return out;
}

/** Consecutive days up to today with at least one execution logged. */
export function currentStreak(db: Database): number {
  const dates = new Set(db.executions.filter((e) => !e.archived).map((e) => e.date));
  let streak = 0;
  let cursor = today();
  // Today not being logged yet shouldn't break a streak before the day is over.
  if (!dates.has(cursor)) cursor = addDays(cursor, -1);
  while (dates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function longestStreak(db: Database): number {
  const dates = [...new Set(db.executions.filter((e) => !e.archived).map((e) => e.date))].sort();
  let best = 0;
  let run = 0;
  let previous: ISODate | null = null;
  for (const date of dates) {
    run = previous && daysBetween(previous, date) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return best;
}

/**
 * The `nextTime` field across recent reviews, newest first.
 *
 * This is the most valuable view in the app and the cheapest to build: the
 * lessons are already written, they are just scattered across records. Reading
 * them in one list before planning the next thing is the entire return on
 * having filled the field in.
 */
export function lessons(db: Database, limit = 25): Array<{ execution: Execution; lesson: string }> {
  return db.executions
    .filter((e) => !e.archived && e.nextTime.trim() !== '')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit)
    .map((execution) => ({ execution, lesson: execution.nextTime.trim() }));
}

export function totalEffort(executions: Execution[]): number {
  return executions.reduce((sum, e) => sum + (e.effort ?? 0), 0);
}

export function averageRating(executions: Execution[]): number | null {
  const rated = executions.filter((e) => typeof e.rating === 'number');
  if (rated.length === 0) return null;
  return rated.reduce((sum, e) => sum + (e.rating as number), 0) / rated.length;
}
