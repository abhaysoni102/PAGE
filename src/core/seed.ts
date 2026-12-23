import { addDays, today } from './time';
import { newDeadline, newExecution, newMeasure, newPlan, newPlanStep, newStrategy } from './factories';
import { makeLink } from '../domain/links';
import { DEFAULT_SETTINGS, SCHEMA_VERSION, type Database } from './types';

/**
 * Sample data.
 *
 * Deliberately shaped to show the one thing a screenshot cannot: a parent
 * deadline whose progress comes from its children, a strategy whose lead
 * measure is moving while its lag measure is not, and a review that records a
 * lesson. Loading it is the fastest way to see what the tool is for.
 */
export function buildSampleData(): Database {
  const t = today();

  const release = newDeadline({
    title: 'Ship the edge detector v1',
    detail: 'A quantised real-time detector running on the Jetson, with benchmarks someone else can reproduce.',
    start: addDays(t, -24),
    due: addDays(t, 38),
    priority: 3,
  });

  const dataset = newDeadline({
    title: 'Dataset frozen and documented',
    parentId: release.id,
    start: addDays(t, -24),
    due: addDays(t, -3),
    status: 'done',
    weight: 1,
  });

  const training = newDeadline({
    title: 'Training run reproducible end to end',
    parentId: release.id,
    start: addDays(t, -10),
    due: addDays(t, 9),
    status: 'active',
    priority: 3,
    weight: 2,
  });

  const quantise = newDeadline({
    title: 'INT8 quantisation within 2% of baseline',
    parentId: release.id,
    start: addDays(t, 5),
    due: addDays(t, 26),
    weight: 2,
  });

  const writeup = newDeadline({
    title: 'Benchmarks written up',
    parentId: release.id,
    due: addDays(t, 36),
    weight: 1,
  });

  const strategy = newStrategy({
    title: 'One deep artefact, not five shallow ones',
    diagnosis:
      'Solid fundamentals on paper, but nothing a reviewer can clone and run in under a minute. Breadth is reading as inexperience.',
    policy:
      'Go narrow. One deployable artefact, benchmarked honestly, documented well enough that someone else reproduces it without asking.',
    actions:
      'Finish the detector end to end before starting anything new. Publish the benchmarks including the cases where it does worse. No new side projects until v1 ships.',
    horizon: 'Next 90 days',
    status: 'active',
    measures: [
      newMeasure({ label: 'Reproducible runs logged', type: 'lead', from: 0, to: 12, current: 7, unit: '' }),
      newMeasure({ label: 'Deep-work blocks per week', type: 'lead', from: 2, to: 8, current: 6, unit: '' }),
      newMeasure({ label: 'mAP on the held-out set', type: 'lag', from: 61, to: 74, current: 63, unit: '%' }),
      newMeasure({ label: 'Inference latency', type: 'lag', from: 180, to: 60, current: 142, unit: 'ms' }),
    ],
  });

  const plan = newPlan({
    title: 'Training reproducibility',
    intent: 'Anyone can clone the repo and reproduce the reported numbers from a single command.',
    status: 'active',
    steps: [
      newPlanStep({ title: 'Pin every dependency version', phase: 'Phase 1 — determinism', order: 0, done: true, completedAt: new Date(Date.now() - 8 * 86400000).toISOString(), estimateHours: 2, due: addDays(t, -8) }),
      newPlanStep({ title: 'Seed every source of randomness', phase: 'Phase 1 — determinism', order: 1, done: true, completedAt: new Date(Date.now() - 5 * 86400000).toISOString(), estimateHours: 3, due: addDays(t, -5) }),
      newPlanStep({ title: 'Write the one-command training entry point', phase: 'Phase 1 — determinism', order: 2, estimateHours: 4, due: addDays(t, 1) }),
      newPlanStep({ title: 'Verify two runs agree to three decimals', phase: 'Phase 2 — proof', order: 3, estimateHours: 3, due: addDays(t, 4) }),
      newPlanStep({ title: 'Record the environment in the README', phase: 'Phase 2 — proof', order: 4, estimateHours: 2, due: addDays(t, 7) }),
      newPlanStep({ title: 'Have someone else run it cold', phase: 'Phase 2 — proof', order: 5, estimateHours: 2, due: addDays(t, 9) }),
    ],
  });

  const win = newExecution({
    title: 'Dataset freeze shipped with a datasheet',
    date: addDays(t, -3),
    outcome: 'shipped',
    expected: 'Two days to freeze the splits and write a short datasheet.',
    actual: 'Four days. Found 340 near-duplicate frames across the train and validation splits.',
    why: 'I had never checked for duplicates because the capture script was supposed to prevent them. It did not, and nothing verified that assumption.',
    nextTime: 'When freezing any split, run the duplicate check before writing the datasheet, not after.',
    effort: 19,
    rating: 4,
  });

  const miss = newExecution({
    title: 'First quantisation attempt',
    date: addDays(t, -11),
    outcome: 'missed',
    expected: 'Post-training quantisation would land within 2% of the float baseline.',
    actual: 'Lost 6.1% mAP. Most of the drop was in the small-object class.',
    why: 'Per-tensor scaling flattened the activation range in the early layers. I reached for the default path without checking which layers were sensitive.',
    nextTime: 'Profile per-layer activation ranges before choosing a quantisation scheme, and budget a week rather than two days.',
    effort: 14,
    rating: 2,
  });

  const links = [
    makeLink('strategy', strategy.id, 'deadline', release.id),
    makeLink('strategy', strategy.id, 'deadline', training.id),
    makeLink('strategy', strategy.id, 'deadline', quantise.id),
    makeLink('plan', plan.id, 'deadline', training.id),
    makeLink('plan', plan.id, 'strategy', strategy.id),
    makeLink('execution', win.id, 'deadline', dataset.id),
    makeLink('execution', win.id, 'strategy', strategy.id),
    makeLink('execution', miss.id, 'deadline', quantise.id),
    makeLink('execution', miss.id, 'strategy', strategy.id),
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    deadlines: [release, dataset, training, quantise, writeup],
    strategies: [strategy],
    plans: [plan],
    executions: [win, miss],
    links,
    settings: { ...DEFAULT_SETTINGS },
  };
}
