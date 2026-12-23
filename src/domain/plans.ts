import { newId, nowISO } from '../core/ids';
import { daysUntil, today } from '../core/time';
import type { Database, ID, ISODate, Plan, PlanStep } from '../core/types';
import { planProgress } from './deadlines';
import { linkedIds } from './links';

export { planProgress };

/** Steps grouped by phase, preserving phase order of first appearance. */
export function groupByPhase(plan: Plan): Array<{ phase: string; steps: PlanStep[] }> {
  const order: string[] = [];
  const groups = new Map<string, PlanStep[]>();
  for (const step of [...plan.steps].sort((a, b) => a.order - b.order)) {
    const key = step.phase.trim();
    if (!groups.has(key)) {
      groups.set(key, []);
      order.push(key);
    }
    groups.get(key)!.push(step);
  }
  return order.map((phase) => ({ phase, steps: groups.get(phase)! }));
}

export function newStep(partial: Partial<PlanStep> = {}): PlanStep {
  return {
    id: newId('stp_'),
    title: '',
    due: null,
    estimateHours: null,
    done: false,
    completedAt: null,
    phase: '',
    order: 0,
    notes: '',
    ...partial,
  };
}

export function newPlan(partial: Partial<Plan> = {}): Plan {
  const stamp = nowISO();
  return {
    id: newId('pln_'),
    kind: 'plan',
    title: '',
    intent: '',
    steps: [],
    status: 'draft',
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    archived: false,
    ...partial,
  };
}

/** Steps due today or already late, across every active plan. */
export function openStepsDue(db: Database, withinDays = 0): Array<{ plan: Plan; step: PlanStep }> {
  const out: Array<{ plan: Plan; step: PlanStep }> = [];
  for (const plan of db.plans) {
    if (plan.archived || plan.status === 'abandoned' || plan.status === 'done') continue;
    for (const step of plan.steps) {
      if (step.done || !step.due) continue;
      const n = daysUntil(step.due);
      if (n <= withinDays) out.push({ plan, step });
    }
  }
  return out.sort((a, b) => (a.step.due ?? '').localeCompare(b.step.due ?? ''));
}

export function nextSteps(db: Database, limit = 6): Array<{ plan: Plan; step: PlanStep }> {
  const out: Array<{ plan: Plan; step: PlanStep }> = [];
  for (const plan of db.plans) {
    if (plan.archived || plan.status !== 'active') continue;
    const pending = [...plan.steps]
      .filter((s) => !s.done)
      .sort((a, b) => {
        if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
        if (a.due && !b.due) return -1;
        if (!a.due && b.due) return 1;
        return a.order - b.order;
      });
    if (pending[0]) out.push({ plan, step: pending[0] });
  }
  return out.slice(0, limit);
}

/** What this plan is for, in words — used as a subtitle throughout the UI. */
export function planTargets(db: Database, planId: ID): string[] {
  const deadlineIds = new Set(linkedIds(db.links, 'plan', planId, 'deadline'));
  const strategyIds = new Set(linkedIds(db.links, 'plan', planId, 'strategy'));
  return [
    ...db.deadlines.filter((d) => deadlineIds.has(d.id)).map((d) => d.title),
    ...db.strategies.filter((s) => strategyIds.has(s.id)).map((s) => s.title),
  ];
}

/**
 * Burndown series: remaining step count per day from the plan's first dated
 * step to its last, alongside the straight line it would follow if work were
 * spread evenly. The gap between the two lines is the thing worth looking at.
 */
export function burndown(plan: Plan): Array<{ date: ISODate; remaining: number; ideal: number }> {
  const dated = plan.steps.filter((s) => s.due);
  if (dated.length === 0) return [];

  const dates = dated.map((s) => s.due as ISODate).sort();
  const start = dates[0];
  const end = dates[dates.length - 1];
  const horizon = end > today() ? end : today();

  const total = plan.steps.length;
  const points: Array<{ date: ISODate; remaining: number; ideal: number }> = [];

  const cursorStart = new Date(start);
  const cursorEnd = new Date(horizon);
  const spanDays = Math.max(
    1,
    Math.round((cursorEnd.getTime() - cursorStart.getTime()) / 86_400_000),
  );
  const stepDays = Math.max(1, Math.ceil(spanDays / 40)); // cap at ~40 points

  for (let i = 0; i <= spanDays; i += stepDays) {
    const d = new Date(cursorStart);
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10) as ISODate;
    const completedByThen = plan.steps.filter(
      (s) => s.done && s.completedAt && s.completedAt.slice(0, 10) <= iso,
    ).length;
    points.push({
      date: iso,
      remaining: total - completedByThen,
      ideal: Math.max(0, total * (1 - i / spanDays)),
    });
  }
  return points;
}
