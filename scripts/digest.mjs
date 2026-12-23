#!/usr/bin/env node
/**
 * Builds a plain-text digest from an exported PAGE backup.
 *
 * Used by .github/workflows/digest.yml, and runnable by hand:
 *   node scripts/digest.mjs data/page-data.json
 *
 * Kept dependency-free and separate from the app's TypeScript so the workflow
 * does not need an install step.
 */
import { readFileSync } from 'node:fs';

const path = process.argv[2];
if (!path) {
  console.error('usage: node scripts/digest.mjs <backup.json>');
  process.exit(1);
}

const file = JSON.parse(readFileSync(path, 'utf8'));
if (file.format === 'page.encrypted.v1') {
  console.error('That backup is encrypted. Export without a passphrase for this workflow.');
  process.exit(1);
}
const db = file.data ?? file;

const today = new Date().toISOString().slice(0, 10);
const daysUntil = (date) =>
  Math.round((new Date(`${date}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);

const LIVE = new Set(['open', 'active', 'blocked']);
const live = (db.deadlines ?? []).filter((d) => !d.archived && LIVE.has(d.status));

const overdue = live.filter((d) => d.due && daysUntil(d.due) < 0)
  .sort((a, b) => a.due.localeCompare(b.due));
const horizon = db.settings?.horizonDays ?? 7;
const soon = live.filter((d) => d.due && daysUntil(d.due) >= 0 && daysUntil(d.due) <= horizon)
  .sort((a, b) => a.due.localeCompare(b.due));

const steps = [];
for (const plan of db.plans ?? []) {
  if (plan.archived || plan.status !== 'active') continue;
  for (const step of plan.steps ?? []) {
    if (!step.done && step.due && daysUntil(step.due) <= horizon) {
      steps.push(`  · ${step.title} (${plan.title}) — ${step.due}`);
    }
  }
}

const lines = [];
lines.push(
  overdue.length > 0
    ? `PAGE — ${overdue.length} past due`
    : soon.length > 0
      ? `PAGE — ${soon.length} due within ${horizon} days`
      : 'PAGE — all clear',
);
lines.push('');

if (overdue.length > 0) {
  lines.push(`PAST DUE (${overdue.length})`);
  for (const d of overdue) lines.push(`  · ${d.title} — was due ${d.due} (${-daysUntil(d.due)}d)`);
  lines.push('');
}
if (soon.length > 0) {
  lines.push(`DUE WITHIN ${horizon} DAYS (${soon.length})`);
  for (const d of soon) lines.push(`  · ${d.title} — ${d.due}`);
  lines.push('');
}
if (steps.length > 0) {
  lines.push('OPEN PLAN STEPS');
  lines.push(...steps.slice(0, 15));
  lines.push('');
}
if (overdue.length === 0 && soon.length === 0 && steps.length === 0) {
  lines.push('Nothing due and nothing overdue.');
  lines.push('');
}
lines.push(`— generated ${today}`);

console.log(lines.join('\n'));
