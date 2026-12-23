import {
  DEFAULT_SETTINGS,
  EMPTY_DB,
  SCHEMA_VERSION,
  type Database,
} from './types';

/**
 * Forward migration of stored data.
 *
 * Every version of PAGE that changes the shape of the database adds a step
 * here. Data written by an older build must keep opening; the alternative —
 * silently discarding records that do not match the current type — is how
 * personal tools lose a year of someone's notes.
 *
 * Migrations run in order from the stored version to SCHEMA_VERSION.
 */

type Step = (db: Record<string, unknown>) => Record<string, unknown>;

const STEPS: Record<number, Step> = {
  // Example of the shape future steps take:
  // 1: (db) => ({ ...db, reviews: [], schemaVersion: 2 }),
};

/** Fill in anything a partial or hand-edited file is missing. */
function reconcile(input: Record<string, unknown>): Database {
  const base = structuredClone(EMPTY_DB);
  const settings = (input.settings ?? {}) as Record<string, unknown>;
  return {
    schemaVersion: SCHEMA_VERSION,
    deadlines: Array.isArray(input.deadlines) ? (input.deadlines as Database['deadlines']) : base.deadlines,
    strategies: Array.isArray(input.strategies) ? (input.strategies as Database['strategies']) : base.strategies,
    plans: Array.isArray(input.plans) ? (input.plans as Database['plans']) : base.plans,
    executions: Array.isArray(input.executions) ? (input.executions as Database['executions']) : base.executions,
    links: Array.isArray(input.links) ? (input.links as Database['links']) : base.links,
    settings: {
      ...DEFAULT_SETTINGS,
      ...settings,
      emailDigest: {
        ...DEFAULT_SETTINGS.emailDigest,
        ...((settings.emailDigest ?? {}) as object),
      },
    } as Database['settings'],
  };
}

export function migrate(raw: unknown): Database {
  if (typeof raw !== 'object' || raw === null) return structuredClone(EMPTY_DB);

  let working = raw as Record<string, unknown>;
  let version = typeof working.schemaVersion === 'number' ? working.schemaVersion : 0;

  while (version < SCHEMA_VERSION) {
    const step = STEPS[version];
    if (!step) break;
    working = step(working);
    version = typeof working.schemaVersion === 'number' ? working.schemaVersion : version + 1;
  }

  return reconcile(working);
}
