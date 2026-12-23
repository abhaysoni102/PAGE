import { nowISO } from '../core/ids';
import { today } from '../core/time';
import {
  COLLECTION,
  type Database,
  type Deadline,
  type EntityKind,
  type Execution,
  type ID,
  type Plan,
  type PlanStep,
  type Settings,
  type Strategy,
} from '../core/types';
import { canReparent, descendantsOf } from '../domain/deadlines';
import { linkExists, makeLink, pruneLinks } from '../domain/links';

/**
 * All mutations, in one place.
 *
 * A reducer rather than scattered setState calls: every change to the database
 * passes through one function, which is what makes autosave, import, and a
 * future undo stack possible without touching any view.
 */

export type Action =
  | { type: 'replaceAll'; db: Database }
  | { type: 'deadline/add'; deadline: Deadline }
  | { type: 'deadline/update'; id: ID; patch: Partial<Deadline> }
  | { type: 'deadline/remove'; id: ID; cascade: boolean }
  | { type: 'deadline/reparent'; id: ID; parentId: ID | null }
  | { type: 'strategy/add'; strategy: Strategy }
  | { type: 'strategy/update'; id: ID; patch: Partial<Strategy> }
  | { type: 'strategy/remove'; id: ID }
  | { type: 'plan/add'; plan: Plan }
  | { type: 'plan/update'; id: ID; patch: Partial<Plan> }
  | { type: 'plan/remove'; id: ID }
  | { type: 'step/add'; planId: ID; step: PlanStep }
  | { type: 'step/update'; planId: ID; stepId: ID; patch: Partial<PlanStep> }
  | { type: 'step/remove'; planId: ID; stepId: ID }
  | { type: 'step/toggle'; planId: ID; stepId: ID }
  | { type: 'step/move'; planId: ID; stepId: ID; direction: -1 | 1 }
  | { type: 'execution/add'; execution: Execution }
  | { type: 'execution/update'; id: ID; patch: Partial<Execution> }
  | { type: 'execution/remove'; id: ID }
  | { type: 'link/add'; fromKind: EntityKind; fromId: ID; toKind: EntityKind; toId: ID }
  | { type: 'link/remove'; fromKind: EntityKind; fromId: ID; toKind: EntityKind; toId: ID }
  | { type: 'settings/update'; patch: Partial<Settings> };

const touch = <T extends { updatedAt: string }>(record: T): T => ({ ...record, updatedAt: nowISO() });

function patchIn<T extends { id: ID; updatedAt: string }>(list: T[], id: ID, patch: Partial<T>): T[] {
  return list.map((item) => (item.id === id ? touch({ ...item, ...patch }) : item));
}

/**
 * Completing a deadline stamps completedAt; reopening clears it. Doing this in
 * the reducer rather than at each call site means the field cannot drift out of
 * step with the status.
 */
function applyDeadlinePatch(deadline: Deadline, patch: Partial<Deadline>): Deadline {
  const next = { ...deadline, ...patch };
  if (patch.status && patch.status !== deadline.status) {
    next.completedAt = patch.status === 'done' ? nowISO() : null;
  }
  return touch(next);
}

export function reducer(db: Database, action: Action): Database {
  switch (action.type) {
    case 'replaceAll':
      return action.db;

    /* ------------------------------ deadlines ------------------------------ */

    case 'deadline/add':
      return { ...db, deadlines: [...db.deadlines, action.deadline] };

    case 'deadline/update':
      return {
        ...db,
        deadlines: db.deadlines.map((d) =>
          d.id === action.id ? applyDeadlinePatch(d, action.patch) : d,
        ),
      };

    case 'deadline/remove': {
      const doomed = new Set<ID>([action.id]);
      if (action.cascade) {
        for (const child of descendantsOf(db.deadlines, action.id)) doomed.add(child.id);
      }
      let links = db.links;
      for (const id of doomed) links = pruneLinks(links, 'deadline', id);
      return {
        ...db,
        // Children of a non-cascading delete are promoted to the grandparent.
        deadlines: db.deadlines
          .filter((d) => !doomed.has(d.id))
          .map((d) =>
            d.parentId && doomed.has(d.parentId)
              ? { ...d, parentId: db.deadlines.find((p) => p.id === action.id)?.parentId ?? null }
              : d,
          ),
        links,
      };
    }

    case 'deadline/reparent': {
      if (!canReparent(db.deadlines, action.id, action.parentId)) return db;
      return { ...db, deadlines: patchIn(db.deadlines, action.id, { parentId: action.parentId }) };
    }

    /* ------------------------------ strategies ----------------------------- */

    case 'strategy/add':
      return { ...db, strategies: [...db.strategies, action.strategy] };

    case 'strategy/update':
      return { ...db, strategies: patchIn(db.strategies, action.id, action.patch) };

    case 'strategy/remove':
      return {
        ...db,
        strategies: db.strategies.filter((s) => s.id !== action.id),
        links: pruneLinks(db.links, 'strategy', action.id),
      };

    /* --------------------------------- plans -------------------------------- */

    case 'plan/add':
      return { ...db, plans: [...db.plans, action.plan] };

    case 'plan/update':
      return { ...db, plans: patchIn(db.plans, action.id, action.patch) };

    case 'plan/remove':
      return {
        ...db,
        plans: db.plans.filter((p) => p.id !== action.id),
        links: pruneLinks(db.links, 'plan', action.id),
      };

    case 'step/add':
      return {
        ...db,
        plans: db.plans.map((plan) =>
          plan.id === action.planId
            ? touch({
                ...plan,
                steps: [
                  ...plan.steps,
                  { ...action.step, order: plan.steps.length },
                ],
              })
            : plan,
        ),
      };

    case 'step/update':
      return {
        ...db,
        plans: db.plans.map((plan) =>
          plan.id === action.planId
            ? touch({
                ...plan,
                steps: plan.steps.map((step) =>
                  step.id === action.stepId ? { ...step, ...action.patch } : step,
                ),
              })
            : plan,
        ),
      };

    case 'step/remove':
      return {
        ...db,
        plans: db.plans.map((plan) =>
          plan.id === action.planId
            ? touch({
                ...plan,
                steps: plan.steps
                  .filter((step) => step.id !== action.stepId)
                  .map((step, index) => ({ ...step, order: index })),
              })
            : plan,
        ),
      };

    case 'step/toggle':
      return {
        ...db,
        plans: db.plans.map((plan) =>
          plan.id === action.planId
            ? touch({
                ...plan,
                steps: plan.steps.map((step) =>
                  step.id === action.stepId
                    ? {
                        ...step,
                        done: !step.done,
                        // completedAt feeds the burndown, so it must be accurate.
                        completedAt: !step.done ? nowISO() : null,
                      }
                    : step,
                ),
              })
            : plan,
        ),
      };

    case 'step/move':
      return {
        ...db,
        plans: db.plans.map((plan) => {
          if (plan.id !== action.planId) return plan;
          const ordered = [...plan.steps].sort((a, b) => a.order - b.order);
          const index = ordered.findIndex((s) => s.id === action.stepId);
          const target = index + action.direction;
          if (index < 0 || target < 0 || target >= ordered.length) return plan;
          [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
          return touch({ ...plan, steps: ordered.map((step, i) => ({ ...step, order: i })) });
        }),
      };

    /* ------------------------------ executions ----------------------------- */

    case 'execution/add':
      return { ...db, executions: [...db.executions, action.execution] };

    case 'execution/update':
      return { ...db, executions: patchIn(db.executions, action.id, action.patch) };

    case 'execution/remove':
      return {
        ...db,
        executions: db.executions.filter((e) => e.id !== action.id),
        links: pruneLinks(db.links, 'execution', action.id),
      };

    /* --------------------------------- links -------------------------------- */

    case 'link/add': {
      if (action.fromKind === action.toKind && action.fromId === action.toId) return db;
      if (linkExists(db.links, action.fromKind, action.fromId, action.toKind, action.toId)) return db;
      return {
        ...db,
        links: [...db.links, makeLink(action.fromKind, action.fromId, action.toKind, action.toId)],
      };
    }

    case 'link/remove':
      return {
        ...db,
        links: db.links.filter(
          (l) =>
            !(
              (l.fromKind === action.fromKind &&
                l.fromId === action.fromId &&
                l.toKind === action.toKind &&
                l.toId === action.toId) ||
              (l.fromKind === action.toKind &&
                l.fromId === action.toId &&
                l.toKind === action.fromKind &&
                l.toId === action.fromId)
            ),
        ),
      };

    /* ------------------------------- settings ------------------------------ */

    case 'settings/update':
      return { ...db, settings: { ...db.settings, ...action.patch } };

    default:
      return db;
  }
}

/** Mark today's wisdom entry as shown, keeping the seen list bounded. */
export function recordWisdomShown(settings: Settings, id: string): Partial<Settings> {
  const seen = settings.wisdomSeen.includes(id)
    ? settings.wisdomSeen
    : [...settings.wisdomSeen, id];
  return { wisdomShownOn: today(), wisdomShownId: id, wisdomSeen: seen };
}

/** Count of every record, for Settings. */
export function recordCounts(db: Database): Record<EntityKind | 'links', number> {
  return {
    deadline: db.deadlines.length,
    strategy: db.strategies.length,
    plan: db.plans.length,
    execution: db.executions.length,
    links: db.links.length,
  };
}

export const collectionFor = (kind: EntityKind): keyof Database => COLLECTION[kind];
