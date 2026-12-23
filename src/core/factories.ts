import { newId, nowISO } from './ids';
import { today } from './time';
import type {
  Deadline, Execution, Measure, Plan, PlanStep, Strategy,
} from './types';

/** Constructors for each entity, so defaults live in exactly one place. */

export function newDeadline(partial: Partial<Deadline> = {}): Deadline {
  const stamp = nowISO();
  return {
    id: newId('ddl_'),
    kind: 'deadline',
    title: '',
    detail: '',
    due: null,
    start: null,
    parentId: null,
    status: 'open',
    priority: 1,
    weight: 1,
    tags: [],
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    archived: false,
    ...partial,
  };
}

export function newStrategy(partial: Partial<Strategy> = {}): Strategy {
  const stamp = nowISO();
  return {
    id: newId('str_'),
    kind: 'strategy',
    title: '',
    diagnosis: '',
    policy: '',
    actions: '',
    horizon: '',
    status: 'draft',
    measures: [],
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    archived: false,
    ...partial,
  };
}

export function newMeasure(partial: Partial<Measure> = {}): Measure {
  return {
    id: newId('msr_'),
    label: '',
    type: 'lead',
    from: 0,
    to: 100,
    current: 0,
    unit: '',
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

export function newPlanStep(partial: Partial<PlanStep> = {}): PlanStep {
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

export function newExecution(partial: Partial<Execution> = {}): Execution {
  const stamp = nowISO();
  return {
    id: newId('exe_'),
    kind: 'execution',
    title: '',
    date: today(),
    outcome: 'shipped',
    expected: '',
    actual: '',
    why: '',
    nextTime: '',
    effort: null,
    rating: null,
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    archived: false,
    ...partial,
  };
}
