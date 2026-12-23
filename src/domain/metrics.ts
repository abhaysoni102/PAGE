import { addDays, today } from '../core/time';
import type { Database, ISODate } from '../core/types';
import { atRisk, deadlineProgress, dueWithin, isLive, overdue } from './deadlines';
import { currentStreak, dailyCounts, inRange, outcomeCounts, shipRate } from './executions';
import { openStepsDue } from './plans';
import { activeStrategies, orphanStrategies } from './strategies';

/**
 * Everything Home needs, computed in one pass so the dashboard has a single
 * source of truth and the view layer does no arithmetic of its own.
 */

export interface Dashboard {
  dueToday: number;
  overdueCount: number;
  dueSoon: number;
  liveDeadlines: number;
  stepsDueNow: number;
  activeStrategyCount: number;
  orphanStrategyCount: number;
  riskCount: number;
  criticalCount: number;
  streak: number;
  shipRate30: number | null;
  executions30: number;
  outcomes30: Record<string, number>;
  heatmap: Array<{ date: ISODate; count: number }>;
  /** Progress of each top-level deadline, for the rings. */
  topLevel: Array<{ id: string; title: string; progress: number; due: ISODate | null }>;
  /** Completed executions per week over the last 12 weeks. */
  weekly: Array<{ label: string; value: number }>;
}

export function dashboard(db: Database): Dashboard {
  const now = today();
  const horizon = db.settings.horizonDays;
  const risks = atRisk(db);
  const last30 = inRange(db, addDays(now, -29), now);

  const tops = db.deadlines
    .filter((d) => !d.archived && d.parentId === null && d.status !== 'dropped')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
    .slice(0, 6)
    .map((d) => ({
      id: d.id,
      title: d.title,
      progress: deadlineProgress(db, d.id).value,
      due: d.due,
    }));

  return {
    dueToday: db.deadlines.filter((d) => isLive(d) && d.due === now).length,
    overdueCount: overdue(db).length,
    dueSoon: dueWithin(db, horizon).length,
    liveDeadlines: db.deadlines.filter(isLive).length,
    stepsDueNow: openStepsDue(db, 0).length,
    activeStrategyCount: activeStrategies(db).length,
    orphanStrategyCount: orphanStrategies(db).length,
    riskCount: risks.length,
    criticalCount: risks.filter((r) => r.risk.level === 'critical').length,
    streak: currentStreak(db),
    shipRate30: shipRate(last30),
    executions30: last30.length,
    outcomes30: outcomeCounts(last30),
    heatmap: dailyCounts(db, 119), // 17 weeks, fits a tidy grid
    topLevel: tops,
    weekly: weeklyCounts(db, 12),
  };
}

function weeklyCounts(db: Database, weeks: number): Array<{ label: string; value: number }> {
  const out: Array<{ label: string; value: number }> = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const end = addDays(today(), -i * 7);
    const start = addDays(end, -6);
    out.push({
      label: start.slice(5).replace('-', '/'),
      value: inRange(db, start, end).length,
    });
  }
  return out;
}

/** Days since the last backup, or null if one has never been taken. */
export function daysSinceBackup(db: Database): number | null {
  const stamp = db.settings.lastBackupAt;
  if (!stamp) return null;
  return Math.floor((Date.now() - new Date(stamp).getTime()) / 86_400_000);
}

/**
 * One line summarising where things stand, shown under the greeting on Home.
 * Ordered by what actually needs attention first.
 */
export function headline(d: Dashboard): string {
  if (d.overdueCount > 0) {
    return `${d.overdueCount} ${d.overdueCount === 1 ? 'deadline is' : 'deadlines are'} past due.`;
  }
  if (d.criticalCount > 0) {
    return `${d.criticalCount} ${d.criticalCount === 1 ? 'deadline is' : 'deadlines are'} badly behind pace.`;
  }
  if (d.dueToday > 0) {
    return `${d.dueToday} due today.`;
  }
  if (d.riskCount > 0) {
    return `${d.riskCount} behind pace, nothing overdue.`;
  }
  if (d.liveDeadlines === 0) {
    return 'Nothing tracked yet.';
  }
  return 'Everything on pace.';
}
