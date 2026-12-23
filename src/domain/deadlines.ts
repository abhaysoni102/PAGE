import { daysBetween, daysUntil, today } from '../core/time';
import type { Database, Deadline, ID, ISODate, Plan } from '../core/types';
import { linkedIds } from './links';

/**
 * Deadlines: the tree, the rollup, and the pace check.
 *
 * Two rules do most of the work here:
 *
 *  1. A parent's progress is computed from its children, never typed in. This
 *     is borrowed from how Linear derives an initiative's percentage from its
 *     member projects, and it is the difference between a hierarchy that
 *     tells you something and one that is decoration.
 *
 *  2. Risk is measured against pace, not against the date. A deadline three
 *     months out with nothing done is already in trouble; one due tomorrow at
 *     90% is fine. Comparing progress to elapsed time surfaces the first case
 *     while it can still be fixed, which a date-sorted list never does.
 */

export const MAX_DEPTH = 5;

export interface DeadlineNode {
  deadline: Deadline;
  children: DeadlineNode[];
  depth: number;
}

const LIVE_STATUSES = new Set(['open', 'active', 'blocked']);

export const isLive = (d: Deadline): boolean => !d.archived && LIVE_STATUSES.has(d.status);
export const isClosed = (d: Deadline): boolean => d.status === 'done' || d.status === 'dropped';

export function childrenOf(deadlines: Deadline[], parentId: ID | null): Deadline[] {
  return deadlines
    .filter((d) => !d.archived && d.parentId === parentId)
    .sort(compareDeadlines);
}

/** Due date first, then priority, then title. Undated items sink to the bottom. */
export function compareDeadlines(a: Deadline, b: Deadline): number {
  if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
  if (a.due && !b.due) return -1;
  if (!a.due && b.due) return 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.title.localeCompare(b.title);
}

export function buildTree(deadlines: Deadline[], rootId: ID | null = null, depth = 0): DeadlineNode[] {
  if (depth > MAX_DEPTH) return [];
  return childrenOf(deadlines, rootId).map((deadline) => ({
    deadline,
    depth,
    children: buildTree(deadlines, deadline.id, depth + 1),
  }));
}

/** Depth-first flatten, so the tree can be rendered as rows. */
export function flattenTree(nodes: DeadlineNode[], collapsed: Set<ID> = new Set()): DeadlineNode[] {
  const out: DeadlineNode[] = [];
  const walk = (list: DeadlineNode[]) => {
    for (const node of list) {
      out.push(node);
      if (!collapsed.has(node.deadline.id)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

export function ancestorsOf(deadlines: Deadline[], id: ID): Deadline[] {
  const byId = new Map(deadlines.map((d) => [d.id, d]));
  const out: Deadline[] = [];
  let cursor = byId.get(id)?.parentId ?? null;
  let guard = 0;
  while (cursor && guard++ < MAX_DEPTH + 2) {
    const parent = byId.get(cursor);
    if (!parent) break;
    out.unshift(parent);
    cursor = parent.parentId;
  }
  return out;
}

export function descendantsOf(deadlines: Deadline[], id: ID): Deadline[] {
  const out: Deadline[] = [];
  const walk = (parentId: ID) => {
    for (const d of deadlines) {
      if (d.parentId === parentId) {
        out.push(d);
        walk(d.id);
      }
    }
  };
  walk(id);
  return out;
}

export function depthOf(deadlines: Deadline[], id: ID): number {
  return ancestorsOf(deadlines, id).length;
}

/**
 * Whether `id` may be moved under `newParentId`.
 * Rejects cycles, self-parenting, and anything that would exceed MAX_DEPTH.
 */
export function canReparent(deadlines: Deadline[], id: ID, newParentId: ID | null): boolean {
  if (newParentId === null) return true;
  if (newParentId === id) return false;
  if (descendantsOf(deadlines, id).some((d) => d.id === newParentId)) return false;
  const subtreeHeight = (() => {
    let max = 0;
    const walk = (parentId: ID, level: number) => {
      max = Math.max(max, level);
      for (const d of deadlines) if (d.parentId === parentId) walk(d.id, level + 1);
    };
    walk(id, 0);
    return max;
  })();
  return depthOf(deadlines, newParentId) + 1 + subtreeHeight <= MAX_DEPTH;
}

/* ------------------------------------------------------------------ */
/* Progress                                                            */
/* ------------------------------------------------------------------ */

export interface Progress {
  /** 0–1. */
  value: number;
  /** Where the number came from, so the UI can be honest about it. */
  source: 'status' | 'children' | 'plans' | 'none';
  /** Leaf deadlines beneath this one, done and total. */
  leafDone: number;
  leafTotal: number;
}

/** Completion of a plan, weighted by estimates when they are present. */
export function planProgress(plan: Plan): { value: number; done: number; total: number } {
  const steps = plan.steps;
  if (steps.length === 0) return { value: 0, done: 0, total: 0 };
  const hasEstimates = steps.some((s) => typeof s.estimateHours === 'number' && s.estimateHours > 0);
  const done = steps.filter((s) => s.done).length;
  if (!hasEstimates) return { value: done / steps.length, done, total: steps.length };
  const weight = (h: number | null) => (typeof h === 'number' && h > 0 ? h : 1);
  const totalWeight = steps.reduce((sum, s) => sum + weight(s.estimateHours), 0);
  const doneWeight = steps.filter((s) => s.done).reduce((sum, s) => sum + weight(s.estimateHours), 0);
  return { value: totalWeight ? doneWeight / totalWeight : 0, done, total: steps.length };
}

/**
 * Progress for one deadline.
 *
 * Resolution order: an explicit done/dropped status wins; otherwise children
 * decide; otherwise linked plans decide; otherwise there is no evidence of
 * progress and the honest answer is zero.
 */
export function deadlineProgress(db: Database, id: ID, seen: Set<ID> = new Set()): Progress {
  if (seen.has(id)) return { value: 0, source: 'none', leafDone: 0, leafTotal: 0 };
  seen.add(id);

  const deadline = db.deadlines.find((d) => d.id === id);
  if (!deadline) return { value: 0, source: 'none', leafDone: 0, leafTotal: 0 };

  if (deadline.status === 'done') return { value: 1, source: 'status', leafDone: 1, leafTotal: 1 };
  if (deadline.status === 'dropped') return { value: 0, source: 'status', leafDone: 0, leafTotal: 0 };

  const kids = childrenOf(db.deadlines, id).filter((c) => c.status !== 'dropped');
  if (kids.length > 0) {
    let weighted = 0;
    let totalWeight = 0;
    let leafDone = 0;
    let leafTotal = 0;
    for (const child of kids) {
      const w = child.weight > 0 ? child.weight : 1;
      const p = deadlineProgress(db, child.id, seen);
      weighted += p.value * w;
      totalWeight += w;
      leafDone += p.leafDone;
      leafTotal += p.leafTotal;
    }
    return {
      value: totalWeight ? weighted / totalWeight : 0,
      source: 'children',
      leafDone,
      leafTotal,
    };
  }

  const planIds = new Set(linkedIds(db.links, 'deadline', id, 'plan'));
  const plans = db.plans.filter((p) => planIds.has(p.id) && !p.archived && p.status !== 'abandoned');
  if (plans.length > 0) {
    const totals = plans.reduce(
      (acc, plan) => {
        const p = planProgress(plan);
        return { done: acc.done + p.done, total: acc.total + p.total, sum: acc.sum + p.value, n: acc.n + 1 };
      },
      { done: 0, total: 0, sum: 0, n: 0 },
    );
    if (totals.total > 0) {
      return { value: totals.sum / totals.n, source: 'plans', leafDone: 0, leafTotal: 1 };
    }
  }

  return { value: 0, source: 'none', leafDone: 0, leafTotal: 1 };
}

/* ------------------------------------------------------------------ */
/* Risk                                                                */
/* ------------------------------------------------------------------ */

export type RiskLevel = 'none' | 'watch' | 'risk' | 'critical';

export interface Risk {
  level: RiskLevel;
  /** Progress the calendar says you should be at, 0–1. */
  expected: number;
  /** Progress you are actually at, 0–1. */
  actual: number;
  /** expected − actual. Positive means behind. */
  slippage: number;
  daysLeft: number | null;
  reason: string;
}

const NO_RISK: Risk = {
  level: 'none', expected: 0, actual: 0, slippage: 0, daysLeft: null, reason: '',
};

export function deadlineRisk(db: Database, deadline: Deadline): Risk {
  if (isClosed(deadline) || deadline.archived) return NO_RISK;

  const actual = deadlineProgress(db, deadline.id).value;

  if (!deadline.due) {
    return { ...NO_RISK, actual, reason: 'No date set' };
  }

  const daysLeft = daysUntil(deadline.due);

  if (daysLeft < 0) {
    return {
      level: 'critical',
      expected: 1,
      actual,
      slippage: 1 - actual,
      daysLeft,
      reason: `${-daysLeft} ${-daysLeft === 1 ? 'day' : 'days'} past due`,
    };
  }

  const start = deadline.start ?? deadline.createdAt.slice(0, 10) as ISODate;
  const span = Math.max(1, daysBetween(start, deadline.due));
  const elapsed = Math.max(0, daysBetween(start, today()));
  const expected = Math.min(1, elapsed / span);
  const slippage = expected - actual;

  let level: RiskLevel = 'none';
  if (slippage >= 0.45) level = 'critical';
  else if (slippage >= 0.25) level = 'risk';
  else if (slippage >= 0.12) level = 'watch';

  // A near date with little to show for it is urgent regardless of the span.
  if (daysLeft <= 3 && actual < 0.5 && level !== 'critical') level = 'risk';

  const reason =
    level === 'none'
      ? 'On pace'
      : `${Math.round(slippage * 100)}% behind pace`;

  return { level, expected, actual, slippage, daysLeft, reason };
}

/** Every live deadline that is behind, worst first. Drives the Home list. */
export function atRisk(db: Database): Array<{ deadline: Deadline; risk: Risk }> {
  return db.deadlines
    .filter(isLive)
    .map((deadline) => ({ deadline, risk: deadlineRisk(db, deadline) }))
    .filter(({ risk }) => risk.level !== 'none')
    .sort((a, b) => b.risk.slippage - a.risk.slippage);
}

export function dueWithin(db: Database, days: number): Deadline[] {
  return db.deadlines
    .filter((d) => isLive(d) && d.due !== null)
    .filter((d) => {
      const n = daysUntil(d.due as ISODate);
      return n >= 0 && n <= days;
    })
    .sort(compareDeadlines);
}

export function overdue(db: Database): Deadline[] {
  return db.deadlines
    .filter((d) => isLive(d) && d.due !== null && daysUntil(d.due as ISODate) < 0)
    .sort(compareDeadlines);
}

export function dueOn(db: Database, date: ISODate): Deadline[] {
  return db.deadlines.filter((d) => !d.archived && d.due === date).sort(compareDeadlines);
}
