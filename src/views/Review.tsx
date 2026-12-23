import { useMemo, useState } from 'react';
import { useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import { addDays, formatDate, today } from '../core/time';
import {
  averageRating, currentStreak, inRange, lessons, longestStreak,
  outcomeCounts, shipRate, totalEffort,
} from '../domain/executions';
import { atRisk } from '../domain/deadlines';
import { orphanStrategies, strategyHealth } from '../domain/strategies';
import { OUTCOME_LABEL } from '../core/types';
import { Empty, Instrument, Panel, Section } from '../components/Primitives';
import { SegmentedBar, type Segment } from '../components/charts/SegmentedBar';
import { Bars } from '../components/charts/Bars';
import { Meter } from '../components/charts/Meter';

/**
 * Review.
 *
 * The lessons list is the most valuable thing in the app and the cheapest to
 * build — the answers to "what will you do differently" are already written,
 * they are just scattered across records. Reading them in one column before
 * planning the next thing is the entire return on having filled the field in.
 *
 * The window selector exists because a review has a cadence. Deming's point
 * about the study step is that it is where the value is, and it only happens
 * if there is somewhere to do it.
 */

const WINDOWS = [
  { days: 7, label: 'Week' },
  { days: 30, label: 'Month' },
  { days: 90, label: 'Quarter' },
  { days: 365, label: 'Year' },
] as const;

export function ReviewView() {
  const { db } = useStore();
  const [window, setWindow] = useState<number>(30);

  const from = addDays(today(), -(window - 1));
  const records = useMemo(() => inRange(db, from, today()), [db, from]);
  const learned = useMemo(() => lessons(db, 40), [db]);
  const counts = outcomeCounts(records);
  const rate = shipRate(records);
  const rating = averageRating(records);
  const effort = totalEffort(records);
  const risks = useMemo(() => atRisk(db), [db]);
  const orphans = useMemo(() => orphanStrategies(db), [db]);
  const strategies = db.strategies.filter((s) => !s.archived && s.status === 'active');

  const segments: Segment[] = [
    { key: 'shipped', label: OUTCOME_LABEL.shipped, value: counts.shipped, color: 'var(--chart-1)' },
    { key: 'partial', label: OUTCOME_LABEL.partial, value: counts.partial, color: 'var(--chart-2)' },
    { key: 'missed', label: OUTCOME_LABEL.missed, value: counts.missed, color: 'var(--chart-3)' },
    { key: 'dropped', label: OUTCOME_LABEL.dropped, value: counts.dropped, color: 'var(--chart-muted)' },
  ];

  const effortByWeek = useMemo(() => {
    const buckets: Array<{ label: string; value: number }> = [];
    const weeks = Math.min(16, Math.max(4, Math.ceil(window / 7)));
    for (let i = weeks - 1; i >= 0; i--) {
      const end = addDays(today(), -i * 7);
      const start = addDays(end, -6);
      buckets.push({
        label: start.slice(5).replace('-', '/'),
        value: Math.round(totalEffort(inRange(db, start, end))),
      });
    }
    return buckets;
  }, [db, window]);

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Review</h1>
          <p className="view-sub">
            What you said you would do differently, collected in one place. Read this before
            planning the next thing.
          </p>
        </div>
        <div className="view-actions">
          {WINDOWS.map((option) => (
            <button
              key={option.days}
              className="btn"
              data-variant={window === option.days ? 'primary' : undefined}
              aria-pressed={window === option.days}
              onClick={() => setWindow(option.days)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      <section className="section">
        <div className="instruments">
          <Instrument value={records.length} label="Logged" note={`since ${formatDate(from)}`} />
          <Instrument
            value={rate === null ? '—' : `${Math.round(rate * 100)}%`}
            label="Shipped"
            note={rate === null ? 'nothing judged yet' : 'of records with an outcome'}
          />
          <Instrument
            value={rating === null ? '—' : rating.toFixed(1)}
            label="Average rating"
            note={rating === null ? 'none rated' : 'out of 5, your own'}
          />
          <Instrument value={effort ? `${Math.round(effort)}h` : '—'} label="Effort logged" />
          <Instrument value={currentStreak(db)} label="Current streak" note={`best ${longestStreak(db)}`} />
          <Instrument
            value={risks.length}
            label="Behind pace"
            tone={risks.some((r) => r.risk.level === 'critical') ? 'behind' : undefined}
          />
        </div>
      </section>

      <div className="split">
        <div>
          <Section title="Lessons" note={`${learned.length} recorded`}>
            {learned.length === 0 ? (
              <Empty title="No lessons recorded yet">
                Each execution record asks what you will do differently. Those answers collect
                here. The value is in reading them back, not in writing them.
              </Empty>
            ) : (
              <div className="rows">
                {learned.map(({ execution, lesson }) => (
                  <button
                    key={execution.id}
                    className="row"
                    style={{ alignItems: 'flex-start' }}
                    onClick={() => navigate('execution', execution.id)}
                  >
                    <span className="row-main">
                      <span className="small" style={{ fontWeight: 500, whiteSpace: 'normal' }}>
                        {lesson}
                      </span>
                      <span className="row-sub" style={{ marginTop: 3 }}>
                        {execution.title || 'Untitled'} · {formatDate(execution.date)} ·{' '}
                        {OUTCOME_LABEL[execution.outcome]}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Section>

          {strategies.length > 0 && (
            <Section title="Strategy check" note="activity against outcome">
              <div className="stack">
                {strategies.map((strategy) => {
                  const health = strategyHealth(db, strategy);
                  return (
                    <div className="panel panel-pad" key={strategy.id}>
                      <div
                        className="inline"
                        style={{ justifyContent: 'space-between', marginBottom: 'var(--u)' }}
                      >
                        <button
                          className="tree-title-text strong"
                          onClick={() => navigate('strategy', strategy.id)}
                        >
                          {strategy.title || 'Untitled'}
                        </button>
                        <span className="micro muted">{strategy.horizon}</span>
                      </div>
                      <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
                        {health.verdict}
                      </p>
                      <div className="stack-tight">
                        <MeasureLine label="Lead — activity" value={health.lead} />
                        <MeasureLine label="Lag — outcome" value={health.lag} />
                        <MeasureLine label="Delivery — linked deadlines" value={health.delivery} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}
        </div>

        <div className="stack">
          <Panel title="Outcomes" meta={`last ${window} days`}>
            <SegmentedBar segments={segments} caption={`Outcomes over the last ${window} days`} />
          </Panel>

          <Panel title="Effort" meta="hours logged per week">
            <Bars data={effortByWeek} caption="Hours logged per week" unit="h" />
          </Panel>

          {orphans.length > 0 && (
            <Panel title="Unconnected strategies">
              <p className="small muted" style={{ marginBottom: 'var(--u)' }}>
                Nothing is linked to these, so nothing is carrying them out.
              </p>
              <div className="chip-row">
                {orphans.map((strategy) => (
                  <button
                    key={strategy.id}
                    className="chip"
                    data-tone="watch"
                    onClick={() => navigate('strategy', strategy.id)}
                  >
                    {strategy.title || 'Untitled'}
                  </button>
                ))}
              </div>
            </Panel>
          )}

          <Panel title="Review prompts">
            <ol className="stack-tight small muted" style={{ listStyle: 'none' }}>
              <li>Which lesson below have you now written more than once?</li>
              <li>Where did activity go up without the outcome moving?</li>
              <li>What is on the list that should simply be dropped?</li>
              <li>Which deadline is behind because the plan was wrong, not the effort?</li>
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function MeasureLine({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <div className="micro" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span className="muted">{label}</span>
        <span className="num">{value === null ? 'not set' : `${Math.round(value * 100)}%`}</span>
      </div>
      {value !== null && (
        <div style={{ marginTop: 3 }}>
          <Meter value={value} label={`${label}: ${Math.round(value * 100)}%`} />
        </div>
      )}
    </div>
  );
}
