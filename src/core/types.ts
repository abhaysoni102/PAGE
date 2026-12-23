/**
 * PAGE — core domain types.
 *
 * This file (and everything else in core/ and domain/) imports nothing from
 * React or any UI library. That is deliberate: the data model and the rules
 * that operate on it should outlive any decision about how to draw them.
 */

export type ID = string;

/** Calendar day, `YYYY-MM-DD`. Deliberately not a Date: no timezone drift. */
export type ISODate = string;

/** Full instant, `YYYY-MM-DDTHH:mm:ss.sssZ`. Used for audit fields only. */
export type ISODateTime = string;

/** The four things PAGE tracks. Any one can link to any other. */
export type EntityKind = 'deadline' | 'strategy' | 'plan' | 'execution';

export const ENTITY_KINDS: EntityKind[] = ['deadline', 'strategy', 'plan', 'execution'];

export const ENTITY_LABEL: Record<EntityKind, string> = {
  deadline: 'Deadline',
  strategy: 'Strategy',
  plan: 'Plan',
  execution: 'Execution',
};

/* ------------------------------------------------------------------ */
/* Shared                                                              */
/* ------------------------------------------------------------------ */

export interface Timestamped {
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** Archived records stay in the file but drop out of every default view. */
  archived: boolean;
}

/** 0 none · 1 low · 2 medium · 3 high. Numeric so it sorts without a lookup. */
export type Priority = 0 | 1 | 2 | 3;

export const PRIORITY_LABEL: Record<Priority, string> = {
  0: 'None',
  1: 'Low',
  2: 'Medium',
  3: 'High',
};

/* ------------------------------------------------------------------ */
/* Deadline                                                            */
/* ------------------------------------------------------------------ */

export type DeadlineStatus = 'open' | 'active' | 'blocked' | 'done' | 'dropped';

export const DEADLINE_STATUSES: DeadlineStatus[] = ['open', 'active', 'blocked', 'done', 'dropped'];

export const DEADLINE_STATUS_LABEL: Record<DeadlineStatus, string> = {
  open: 'Open',
  active: 'Active',
  blocked: 'Blocked',
  done: 'Done',
  dropped: 'Dropped',
};

/**
 * A dated commitment. Deadlines nest: a parent's progress is computed from its
 * children rather than set by hand, so a milestone cannot claim to be 80% done
 * while everything under it is untouched.
 */
export interface Deadline extends Timestamped {
  id: ID;
  kind: 'deadline';
  title: string;
  detail: string;
  /** The date it is due. Null means "no date yet" — it still rolls up. */
  due: ISODate | null;
  /** Optional start, used to judge pace. Falls back to createdAt. */
  start: ISODate | null;
  /** Null for a top-level deadline. */
  parentId: ID | null;
  status: DeadlineStatus;
  priority: Priority;
  /** Relative weight among siblings when rolling progress upward. */
  weight: number;
  tags: string[];
  completedAt: ISODateTime | null;
}

/* ------------------------------------------------------------------ */
/* Strategy                                                            */
/* ------------------------------------------------------------------ */

export type StrategyStatus = 'draft' | 'active' | 'paused' | 'retired';

export const STRATEGY_STATUSES: StrategyStatus[] = ['draft', 'active', 'paused', 'retired'];

/**
 * A measure attached to a strategy.
 *
 * `lag` measures are the outcome you actually want and can only watch.
 * `lead` measures are the activity you control that predicts the lag.
 * Tracking only lag measures is how strategies quietly fail — you find out
 * you missed at the point where you can no longer do anything about it.
 */
export interface Measure {
  id: ID;
  label: string;
  type: 'lag' | 'lead';
  /** Baseline at the time the measure was set. */
  from: number;
  /** Target. */
  to: number;
  /** Where it stands now. */
  current: number;
  unit: string;
}

/**
 * A strategy in PAGE is Rumelt's kernel, not a slogan: an honest diagnosis of
 * the situation, a guiding policy for dealing with it, and the coherent
 * actions that follow. All three fields are prose, kept short on purpose.
 */
export interface Strategy extends Timestamped {
  id: ID;
  kind: 'strategy';
  title: string;
  /** What is actually going on — the obstacle, named plainly. */
  diagnosis: string;
  /** The approach chosen for dealing with the diagnosis. */
  policy: string;
  /** What will be done, and explicitly what will not. */
  actions: string;
  /** Free-text horizon, e.g. "2027 H1" or "next 90 days". */
  horizon: string;
  status: StrategyStatus;
  measures: Measure[];
  tags: string[];
}

/* ------------------------------------------------------------------ */
/* Plan                                                                */
/* ------------------------------------------------------------------ */

export type PlanStatus = 'draft' | 'active' | 'done' | 'abandoned';

export const PLAN_STATUSES: PlanStatus[] = ['draft', 'active', 'done', 'abandoned'];

export interface PlanStep {
  id: ID;
  title: string;
  due: ISODate | null;
  /** Rough size in hours. Used for burndown; null is fine. */
  estimateHours: number | null;
  done: boolean;
  completedAt: ISODateTime | null;
  /** Free-text grouping, e.g. "Phase 1" or "Research". Empty = ungrouped. */
  phase: string;
  order: number;
  notes: string;
}

/**
 * A plan is the "how" for a deadline or a strategy. It is explicitly allowed
 * to be partial — you can plan the first two weeks of a six-month deadline and
 * add the rest later, which is how planning actually works.
 */
export interface Plan extends Timestamped {
  id: ID;
  kind: 'plan';
  title: string;
  /** One line: what this plan is trying to make true. */
  intent: string;
  steps: PlanStep[];
  status: PlanStatus;
  tags: string[];
}

/* ------------------------------------------------------------------ */
/* Execution                                                           */
/* ------------------------------------------------------------------ */

export type Outcome = 'shipped' | 'partial' | 'missed' | 'dropped';

export const OUTCOMES: Outcome[] = ['shipped', 'partial', 'missed', 'dropped'];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  shipped: 'Shipped',
  partial: 'Partial',
  missed: 'Missed',
  dropped: 'Dropped',
};

/**
 * A record of something actually done, structured as an After-Action Review:
 * what was expected, what happened, why the gap, what changes next time.
 *
 * The four questions are the whole point. An execution log without the "why"
 * is a diary; with it, it is a feedback loop.
 */
export interface Execution extends Timestamped {
  id: ID;
  kind: 'execution';
  title: string;
  date: ISODate;
  outcome: Outcome;
  /** AAR 1 — What did I expect to happen? */
  expected: string;
  /** AAR 2 — What actually happened? */
  actual: string;
  /** AAR 3 — Why the difference? */
  why: string;
  /** AAR 4 — What will I do differently? */
  nextTime: string;
  /** Hours spent. Null if not tracked. */
  effort: number | null;
  /** 1–5. How well this went, by your own judgement at the time. */
  rating: number | null;
  tags: string[];
}

/* ------------------------------------------------------------------ */
/* Links                                                               */
/* ------------------------------------------------------------------ */

/**
 * An undirected association between any two entities.
 *
 * Deadlines nest through `parentId` because a tree needs one unambiguous
 * parent. Everything else connects through this table, which is what makes
 * "strategy → many deadlines, and vice versa" possible without a schema
 * change for each pairing.
 */
export interface Link {
  id: ID;
  fromKind: EntityKind;
  fromId: ID;
  toKind: EntityKind;
  toId: ID;
  createdAt: ISODateTime;
}

export type Entity = Deadline | Strategy | Plan | Execution;

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export interface EmailDigestSettings {
  enabled: boolean;
  /** EmailJS service id — yours, stored only on this device. */
  serviceId: string;
  templateId: string;
  publicKey: string;
  toEmail: string;
  /** Don't send more than one digest per this many hours. */
  minIntervalHours: number;
  lastSentAt: ISODateTime | null;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  /** 0 = Sunday, 1 = Monday. */
  weekStart: 0 | 1;
  /** Browser notifications for same-day and overdue deadlines only. */
  notifications: boolean;
  /** Days ahead that count as "soon" on Home. */
  horizonDays: number;
  /** Minutes of inactivity before the vault re-locks. 0 disables auto-lock. */
  vaultAutoLockMinutes: number;
  /** When a backup was last taken, so a stale one can be pointed out. */
  lastBackupAt: ISODateTime | null;
  emailDigest: EmailDigestSettings;
  /** Which wisdom entry was shown, and on what day, so it changes daily. */
  wisdomShownOn: ISODate | null;
  wisdomShownId: string | null;
  /** Ids already seen, so the rotation does not repeat until it has to. */
  wisdomSeen: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  weekStart: 1,
  notifications: false,
  horizonDays: 7,
  vaultAutoLockMinutes: 15,
  lastBackupAt: null,
  emailDigest: {
    enabled: false,
    serviceId: '',
    templateId: '',
    publicKey: '',
    toEmail: '',
    minIntervalHours: 20,
    lastSentAt: null,
  },
  wisdomShownOn: null,
  wisdomShownId: null,
  wisdomSeen: [],
};

/* ------------------------------------------------------------------ */
/* The whole database, as one value                                    */
/* ------------------------------------------------------------------ */

export const SCHEMA_VERSION = 1;

export interface Database {
  schemaVersion: number;
  deadlines: Deadline[];
  strategies: Strategy[];
  plans: Plan[];
  executions: Execution[];
  links: Link[];
  settings: Settings;
}

export const EMPTY_DB: Database = {
  schemaVersion: SCHEMA_VERSION,
  deadlines: [],
  strategies: [],
  plans: [],
  executions: [],
  links: [],
  settings: DEFAULT_SETTINGS,
};

/** Collection name for each entity kind, so generic code can index Database. */
export const COLLECTION: Record<EntityKind, keyof Database> = {
  deadline: 'deadlines',
  strategy: 'strategies',
  plan: 'plans',
  execution: 'executions',
};
