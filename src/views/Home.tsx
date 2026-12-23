import { useMemo } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import { dashboard, daysSinceBackup, headline } from '../domain/metrics';
import { atRisk, deadlineRisk, dueWithin, overdue } from '../domain/deadlines';
import { nextSteps } from '../domain/plans';
import { formatDate, relativeDue } from '../core/time';
import { Instrument, Panel, Section } from '../components/Primitives';
import { Ring } from '../components/charts/Ring';
import { Meter } from '../components/charts/Meter';
import { Bars } from '../components/charts/Bars';
import { Heatmap } from '../components/charts/Heatmap';
import { SegmentedBar, type Segment } from '../components/charts/SegmentedBar';
import { Passage } from '../components/Passage';
import { OUTCOME_LABEL } from '../core/types';

/**
 * Home is a status board, not a to-do list.
 *
 * It answers three questions in order: what is wrong, what is next, and how
 * have things been going. Anything that is on pace appears without colour or
 * emphasis, so attention lands where it is needed rather than being spread
 * evenly across everything being tracked.
 */
export function HomeView() {
  const { db, fileHandle } = useStore();
  const dispatch = useDispatch();

  const stats = useMemo(() => dashboard(db), [db]);
  const risks = useMemo(() => atRisk(db).slice(0, 6), [db]);
  const late = useMemo(() => overdue(db), [db]);
  const soon = useMemo(() => dueWithin(db, db.settings.horizonDays), [db]);
  const steps = useMemo(() => nextSteps(db, 6), [db]);

  const outcomeSegments: Segment[] = [
    { key: 'shipped', label: OUTCOME_LABEL.shipped, value: stats.outcomes30.shipped ?? 0, color: 'var(--chart-1)' },
    { key: 'partial', label: OUTCOME_LABEL.partial, value: stats.outcomes30.partial ?? 0, color: 'var(--chart-2)' },
    { key: 'missed', label: OUTCOME_LABEL.missed, value: stats.outcomes30.missed ?? 0, color: 'var(--chart-3)' },
    { key: 'dropped', label: OUTCOME_LABEL.dropped, value: stats.outcomes30.dropped ?? 0, color: 'var(--chart-muted)' },
  ];

  const nothingYet = db.deadlines.length === 0 && db.strategies.length === 0 && db.plans.length === 0;

  // Shown only when it genuinely matters: there is something to lose, no linked
  // file is keeping a continuous copy, and it has been a while.
  const sinceBackup = daysSinceBackup(db);
  const backupStale =
    !nothingYet && !fileHandle && (sinceBackup === null || sinceBackup >= 30);

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>{greeting()}</h1>
          <p className="view-sub">{headline(stats)}</p>
        </div>
        <div className="view-actions">
          <button className="btn" onClick={() => navigate('deadlines')}>Deadlines</button>
          <button className="btn" data-variant="primary" onClick={() => navigate('execution')}>
            Log execution
          </button>
        </div>
      </header>

      {backupStale && (
        <div className="banner" data-tone="info">
          {sinceBackup === null
            ? 'No backup taken yet. Everything here lives in this browser only.'
            : `Last backup was ${sinceBackup} days ago.`}{' '}
          <button
            className="btn"
            data-variant="quiet"
            style={{ padding: 0, fontSize: 'inherit' }}
            onClick={() => navigate('settings')}
          >
            Take one now
          </button>
        </div>
      )}

      {nothingYet ? (
        <FirstRun />
      ) : (
        <>
          <section className="section">
            <div className="instruments">
              <Instrument
                value={stats.overdueCount}
                label="Past due"
                tone={stats.overdueCount > 0 ? 'behind' : undefined}
                note={stats.overdueCount === 0 ? 'nothing late' : 'needs a decision'}
              />
              <Instrument value={stats.dueToday} label="Due today" />
              <Instrument
                value={stats.dueSoon}
                label={`Due in ${db.settings.horizonDays} days`}
              />
              <Instrument
                value={stats.riskCount}
                label="Behind pace"
                tone={stats.criticalCount > 0 ? 'behind' : stats.riskCount > 0 ? 'watch' : undefined}
                note={stats.criticalCount > 0 ? `${stats.criticalCount} badly` : undefined}
              />
              <Instrument
                value={stats.streak}
                label="Day streak"
                note={stats.streak === 0 ? 'log something today' : 'consecutive days logged'}
              />
              <Instrument
                value={stats.shipRate30 === null ? '—' : `${Math.round(stats.shipRate30 * 100)}%`}
                label="Shipped, 30 days"
                note={stats.executions30 === 0 ? 'no records yet' : `of ${stats.executions30} logged`}
              />
            </div>
          </section>

          {(late.length > 0 || risks.length > 0) && (
            <Section
              title="Needs attention"
              note={`${late.length} past due · ${risks.length} behind pace`}
            >
              <div className="rows">
                {late.map((deadline) => (
                  <button
                    key={deadline.id}
                    className="row"
                    onClick={() => navigate('deadlines', deadline.id)}
                  >
                    <span className="row-main">
                      <span className="row-title">{deadline.title || 'Untitled'}</span>
                      <span className="row-sub">Was due {formatDate(deadline.due)}</span>
                    </span>
                    <span className="row-aside" style={{ color: 'var(--signal-behind)' }}>
                      {relativeDue(deadline.due)}
                    </span>
                  </button>
                ))}
                {risks
                  .filter((entry) => !late.some((d) => d.id === entry.deadline.id))
                  .map(({ deadline, risk }) => (
                    <button
                      key={deadline.id}
                      className="row"
                      onClick={() => navigate('deadlines', deadline.id)}
                    >
                      <span className="row-main">
                        <span className="row-title">{deadline.title || 'Untitled'}</span>
                        <span className="row-sub">
                          {risk.reason} · {formatDate(deadline.due)}
                        </span>
                      </span>
                      <span style={{ width: 90 }}>
                        <Meter
                          value={risk.actual}
                          pace={risk.expected}
                          tone={risk.level === 'critical' || risk.level === 'risk' ? 'behind' : 'watch'}
                          label={`${deadline.title}: ${Math.round(risk.actual * 100)}% done`}
                        />
                      </span>
                    </button>
                  ))}
              </div>
            </Section>
          )}

          <div className="split">
            <div>
              {stats.topLevel.length > 0 && (
                <Section title="Progress" note="rolled up from everything beneath">
                  <div className="rows">
                    {stats.topLevel.map((item) => {
                      const deadline = db.deadlines.find((d) => d.id === item.id);
                      const risk = deadline ? deadlineRisk(db, deadline) : null;
                      return (
                        <button
                          key={item.id}
                          className="row"
                          onClick={() => navigate('deadlines', item.id)}
                        >
                          <Ring
                            value={item.progress}
                            size={44}
                            tone={
                              risk?.level === 'critical' || risk?.level === 'risk'
                                ? 'behind'
                                : risk?.level === 'watch'
                                  ? 'watch'
                                  : 'neutral'
                            }
                          />
                          <span className="row-main">
                            <span className="row-title">{item.title || 'Untitled'}</span>
                            <span className="row-sub">
                              {item.due ? `Due ${formatDate(item.due)} · ${relativeDue(item.due)}` : 'No date'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Section>
              )}

              {steps.length > 0 && (
                <Section title="Next steps" note="first open step of each active plan">
                  <div className="rows">
                    {steps.map(({ plan, step }) => (
                      <div key={step.id} className="row" style={{ cursor: 'default' }}>
                        <label className="checkbox" title="Mark done">
                          <input
                            type="checkbox"
                            checked={step.done}
                            onChange={() =>
                              dispatch({ type: 'step/toggle', planId: plan.id, stepId: step.id })
                            }
                          />
                          <span className="visually-hidden">Mark {step.title} done</span>
                        </label>
                        <span className="row-main">
                          <span className="row-title">{step.title || 'Untitled step'}</span>
                          <span className="row-sub">{plan.title}</span>
                        </span>
                        <span className="row-aside">{step.due ? relativeDue(step.due) : ''}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {soon.length > 0 && late.length === 0 && risks.length === 0 && (
                <Section title="Coming up" note={`next ${db.settings.horizonDays} days`}>
                  <div className="rows">
                    {soon.slice(0, 6).map((deadline) => (
                      <button
                        key={deadline.id}
                        className="row"
                        onClick={() => navigate('deadlines', deadline.id)}
                      >
                        <span className="row-main">
                          <span className="row-title">{deadline.title || 'Untitled'}</span>
                        </span>
                        <span className="row-aside">{relativeDue(deadline.due)}</span>
                      </button>
                    ))}
                  </div>
                </Section>
              )}
            </div>

            <div className="stack">
              <Passage />

              <Panel title="Consistency" meta="last 17 weeks">
                <Heatmap days={stats.heatmap} weekStart={db.settings.weekStart} />
              </Panel>

              <Panel title="Executions logged" meta="per week">
                <Bars data={stats.weekly} caption="Executions logged per week" />
              </Panel>

              <Panel title="Outcomes" meta="last 30 days">
                <SegmentedBar segments={outcomeSegments} caption="Outcomes in the last 30 days" />
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function FirstRun() {
  return (
    <>
      <div className="split">
        <div className="stack">
          <section className="panel panel-pad prose">
            <h2 style={{ marginBottom: 'var(--u)' }}>Start with one deadline</h2>
            <p className="muted" style={{ marginBottom: 'var(--gap)' }}>
              PAGE holds four kinds of record and lets any of them point at any other.
              The quickest way in is to name one real deadline, then break it into
              smaller ones.
            </p>
            <div className="kernel">
              <div className="kernel-part">
                <div className="kernel-part-name">Deadlines</div>
                <div className="kernel-part-body">
                  Dated commitments that nest. A parent's progress is calculated from
                  its children, so a milestone cannot claim to be nearly done while
                  the work under it is untouched.
                </div>
              </div>
              <div className="kernel-part">
                <div className="kernel-part-name">Strategy</div>
                <div className="kernel-part-body">
                  Why the deadlines exist. A diagnosis, a guiding policy, and the
                  actions that follow — plus the measures that say whether it is
                  working.
                </div>
              </div>
              <div className="kernel-part">
                <div className="kernel-part-name">Plans</div>
                <div className="kernel-part-body">
                  How a deadline or strategy gets done, step by step. Plans are meant
                  to be partial: plan the next two weeks and add the rest later.
                </div>
              </div>
              <div className="kernel-part">
                <div className="kernel-part-name">Execution</div>
                <div className="kernel-part-body">
                  What actually happened, reviewed against what you expected. This is
                  where the tool earns its keep.
                </div>
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 'var(--pad)' }}>
              <button className="btn" data-variant="primary" onClick={() => navigate('deadlines')}>
                Add your first deadline
              </button>
              <button className="btn" onClick={() => navigate('settings')}>
                Load sample data
              </button>
            </div>
          </section>
        </div>
        <Passage />
      </div>
    </>
  );
}
