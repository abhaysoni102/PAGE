import type { Database, Measure, Strategy } from '../core/types';
import { linkedIds } from './links';
import { deadlineProgress } from './deadlines';

/**
 * Strategy health.
 *
 * A measure's attainment is (current − from) / (to − from), which handles
 * targets that go down ("cut inference latency from 180ms to 60ms") as well as
 * ones that go up, without a separate direction flag.
 *
 * Lead and lag are reported separately and never averaged together. They are
 * answering different questions: the lag measure says whether you got the
 * outcome, the lead measure says whether you are doing the thing that produces
 * it. Collapsing them into one number throws away the only early warning you
 * have.
 */

export function measureAttainment(measure: Measure): number {
  const span = measure.to - measure.from;
  if (span === 0) return measure.current >= measure.to ? 1 : 0;
  return clamp01((measure.current - measure.from) / span);
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

export interface StrategyHealth {
  /** Mean attainment of lag measures, or null when none are set. */
  lag: number | null;
  /** Mean attainment of lead measures, or null when none are set. */
  lead: number | null;
  /** Mean progress of the deadlines this strategy is linked to. */
  delivery: number | null;
  linkedDeadlines: number;
  /** Plain-language read on the combination. */
  verdict: string;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function strategyHealth(db: Database, strategy: Strategy): StrategyHealth {
  const lag = mean(strategy.measures.filter((m) => m.type === 'lag').map(measureAttainment));
  const lead = mean(strategy.measures.filter((m) => m.type === 'lead').map(measureAttainment));

  const deadlineIds = new Set(linkedIds(db.links, 'strategy', strategy.id, 'deadline'));
  const linked = db.deadlines.filter((d) => deadlineIds.has(d.id) && !d.archived);
  const delivery = mean(linked.map((d) => deadlineProgress(db, d.id).value));

  return {
    lag,
    lead,
    delivery,
    linkedDeadlines: linked.length,
    verdict: verdictFor(lag, lead, delivery),
  };
}

/**
 * The interesting cases are the mismatches, so those are named explicitly.
 * Activity without results and results without activity both mean something,
 * and neither shows up if you only look at a single percentage.
 */
function verdictFor(lag: number | null, lead: number | null, delivery: number | null): string {
  if (lag === null && lead === null && delivery === null) return 'No measures yet';

  if (lead !== null && lag !== null) {
    if (lead >= 0.6 && lag < 0.25) return 'Working hard, not yet moving the outcome — check the bet';
    if (lead < 0.25 && lag >= 0.6) return 'Outcome is moving without the planned activity — find out why';
    if (lead >= 0.6 && lag >= 0.6) return 'Activity and outcome both tracking';
    if (lead < 0.25 && lag < 0.25) return 'Stalled on both counts';
  }

  if (lead !== null && lead >= 0.5) return 'Activity on track, outcome not yet measured';
  if (lag !== null && lag >= 0.5) return 'Outcome tracking';
  if (delivery !== null && delivery >= 0.5) return 'Delivery under way';
  return 'Early';
}

export const activeStrategies = (db: Database): Strategy[] =>
  db.strategies.filter((s) => !s.archived && s.status === 'active');

/**
 * A strategy that nothing is linked to is a document, not a strategy. Worth
 * surfacing: it is the most common failure mode of every tool in this category.
 */
export function orphanStrategies(db: Database): Strategy[] {
  return db.strategies.filter((s) => {
    if (s.archived || s.status === 'retired') return false;
    const deadlines = linkedIds(db.links, 'strategy', s.id, 'deadline');
    const plans = linkedIds(db.links, 'strategy', s.id, 'plan');
    return deadlines.length === 0 && plans.length === 0;
  });
}
