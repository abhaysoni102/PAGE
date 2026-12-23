import { useMemo, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import {
  STRATEGY_STATUSES, type Measure, type Strategy, type StrategyStatus,
} from '../core/types';
import { measureAttainment, orphanStrategies, strategyHealth } from '../domain/strategies';
import { newMeasure, newStrategy } from '../core/factories';
import { Chip, Empty, Panel } from '../components/Primitives';
import { Modal } from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { NumberField, SelectField, TextArea, TextField } from '../components/Field';
import { LinkControls, LinkedList } from '../components/Links';
import { Meter } from '../components/charts/Meter';

/**
 * Strategy.
 *
 * Three prose fields rather than a goal list, because a strategy that cannot
 * state its diagnosis is a wish. The measures are split into lead and lag and
 * reported separately — the mismatch between them is the signal. Plenty of
 * activity with no movement in the outcome means the bet is wrong, and that is
 * worth knowing early.
 */
export function StrategyView({ selectedId }: { selectedId?: string }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const [editing, setEditing] = useState<Strategy | null>(null);
  const [creating, setCreating] = useState(false);

  const selected = selectedId ? db.strategies.find((s) => s.id === selectedId) ?? null : null;
  const orphans = useMemo(() => new Set(orphanStrategies(db).map((s) => s.id)), [db]);
  const live = db.strategies.filter((s) => !s.archived);

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Strategy</h1>
          <p className="view-sub">
            What you are doing and why, stated so it can be checked. Each one links to the
            deadlines and plans that carry it out.
          </p>
        </div>
        <div className="view-actions">
          <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
            New strategy
          </button>
        </div>
      </header>

      {live.length === 0 ? (
        <Empty
          title="No strategies yet"
          action={
            <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
              Write one
            </button>
          }
        >
          A strategy here is three things: an honest diagnosis of what is in the way, the
          approach you are taking to it, and the actions that follow. If you cannot fill
          the first field, that is itself the finding.
        </Empty>
      ) : (
        <div className="split">
          <div className="rows">
            {live.map((strategy) => {
              const health = strategyHealth(db, strategy);
              return (
                <button
                  key={strategy.id}
                  className="row"
                  onClick={() => navigate('strategy', strategy.id)}
                  style={{ alignItems: 'flex-start' }}
                >
                  <span className="row-main">
                    <span className="row-title">
                      {strategy.title || 'Untitled'}{' '}
                      {strategy.status !== 'active' && (
                        <Chip tone="done">{strategy.status}</Chip>
                      )}
                      {orphans.has(strategy.id) && (
                        <Chip tone="watch" title="Nothing is linked to this strategy">
                          Nothing linked
                        </Chip>
                      )}
                    </span>
                    <span className="row-sub">
                      {health.verdict}
                      {strategy.horizon ? ` · ${strategy.horizon}` : ''}
                    </span>
                  </span>
                  <span className="row-aside">
                    {health.linkedDeadlines > 0
                      ? `${health.linkedDeadlines} deadline${health.linkedDeadlines === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="stack">
            {selected ? (
              <StrategyDetail strategy={selected} onEdit={() => setEditing(selected)} />
            ) : (
              <Panel title="Nothing selected">
                <p className="small muted">
                  Pick a strategy to see its kernel, its measures and what is linked to it.
                </p>
              </Panel>
            )}
          </div>
        </div>
      )}

      {(creating || editing) && (
        <StrategyForm
          existing={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(strategy) => {
            if (editing) dispatch({ type: 'strategy/update', id: strategy.id, patch: strategy });
            else {
              dispatch({ type: 'strategy/add', strategy });
              navigate('strategy', strategy.id);
            }
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function StrategyDetail({ strategy, onEdit }: { strategy: Strategy; onEdit: () => void }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const health = strategyHealth(db, strategy);
  const confirm = useConfirm();
  const [addingMeasure, setAddingMeasure] = useState(false);

  const update = (patch: Partial<Strategy>) =>
    dispatch({ type: 'strategy/update', id: strategy.id, patch });

  const lead = strategy.measures.filter((m) => m.type === 'lead');
  const lag = strategy.measures.filter((m) => m.type === 'lag');

  return (
    <>
      <Panel
        title={strategy.title || 'Untitled'}
        actions={<button className="btn" data-variant="quiet" onClick={onEdit}>Edit</button>}
      >
        <div className="kernel">
          <KernelPart name="Diagnosis" body={strategy.diagnosis} prompt="What is actually in the way?" />
          <KernelPart name="Guiding policy" body={strategy.policy} prompt="The approach you are taking to it." />
          <KernelPart name="Coherent actions" body={strategy.actions} prompt="What will be done — and what will not." />
        </div>

        <dl className="detail-grid" style={{ marginTop: 'var(--pad)' }}>
          <dt className="detail-key">Status</dt>
          <dd>
            <select
              className="select"
              value={strategy.status}
              onChange={(event) => update({ status: event.target.value as StrategyStatus })}
            >
              {STRATEGY_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </dd>
          <dt className="detail-key">Horizon</dt>
          <dd>{strategy.horizon || '—'}</dd>
          <dt className="detail-key">Read</dt>
          <dd>{health.verdict}</dd>
        </dl>

        <div className="btn-row" style={{ marginTop: 'var(--pad)' }}>
          <LinkControls db={db} kind="strategy" id={strategy.id} allow={['deadline', 'plan', 'execution']} />
          <span className="spacer" />
          <button
            className="btn"
            data-variant="danger"
            onClick={async () => {
              const ok = await confirm({
                title: 'Delete strategy',
                body: `"${strategy.title || 'Untitled'}" and its measures will be removed, along with its links. This cannot be undone.`,
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              dispatch({ type: 'strategy/remove', id: strategy.id });
              navigate('strategy');
            }}
          >
            Delete
          </button>
        </div>
      </Panel>

      <Panel
        title="Measures"
        actions={
          <button className="btn" data-variant="quiet" onClick={() => setAddingMeasure(true)}>
            Add
          </button>
        }
      >
        {strategy.measures.length === 0 ? (
          <p className="small muted">
            No measures yet. A lag measure is the outcome you want; a lead measure is the
            activity you control that predicts it. Set at least one of each — the gap
            between them is what tells you whether the strategy is working.
          </p>
        ) : (
          <div className="stack">
            {lead.length > 0 && (
              <MeasureGroup
                title="Lead — activity you control"
                measures={lead}
                strategyId={strategy.id}
                onUpdate={(measures) => update({ measures })}
                all={strategy.measures}
              />
            )}
            {lag.length > 0 && (
              <MeasureGroup
                title="Lag — the outcome itself"
                measures={lag}
                strategyId={strategy.id}
                onUpdate={(measures) => update({ measures })}
                all={strategy.measures}
              />
            )}
          </div>
        )}
      </Panel>

      <Panel title="Linked">
        <LinkedList db={db} kind="strategy" id={strategy.id} only={['deadline', 'plan', 'execution']} />
      </Panel>

      {addingMeasure && (
        <MeasureForm
          onClose={() => setAddingMeasure(false)}
          onSave={(measure) => {
            update({ measures: [...strategy.measures, measure] });
            setAddingMeasure(false);
          }}
        />
      )}
    </>
  );
}

function KernelPart({ name, body, prompt }: { name: string; body: string; prompt: string }) {
  return (
    <div className="kernel-part">
      <div className="kernel-part-name">{name}</div>
      <div className="kernel-part-body" style={!body ? { color: 'var(--ink-3)', fontStyle: 'italic' } : undefined}>
        {body || prompt}
      </div>
    </div>
  );
}

function MeasureGroup({
  title,
  measures,
  onUpdate,
  all,
}: {
  title: string;
  measures: Measure[];
  strategyId: string;
  onUpdate: (measures: Measure[]) => void;
  all: Measure[];
}) {
  return (
    <div>
      <div className="micro muted" style={{ marginBottom: 6 }}>{title}</div>
      <div className="stack-tight">
        {measures.map((measure) => {
          const attainment = measureAttainment(measure);
          return (
            <div key={measure.id} className="measure-item">
              <div
                className="small"
                style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--u)' }}
              >
                <span className="truncate">{measure.label || 'Untitled measure'}</span>
                <span className="num muted" style={{ whiteSpace: 'nowrap' }}>
                  {measure.current}
                  {measure.unit} / {measure.to}
                  {measure.unit}
                </span>
              </div>
              <div style={{ marginTop: 4 }}>
                <Meter value={attainment} label={`${measure.label}: ${Math.round(attainment * 100)}%`} />
              </div>
              <div className="inline" style={{ marginTop: 5, gap: 6 }}>
                <input
                  className="input"
                  type="number"
                  style={{ width: 92, padding: '3px 6px', fontSize: 'var(--t-micro)' }}
                  value={measure.current}
                  aria-label={`Current value for ${measure.label}`}
                  onChange={(event) =>
                    onUpdate(
                      all.map((m) =>
                        m.id === measure.id ? { ...m, current: Number(event.target.value) } : m,
                      ),
                    )
                  }
                />
                <span className="micro muted">from {measure.from}{measure.unit}</span>
                <span className="spacer" />
                <button
                  className="btn"
                  data-variant="quiet"
                  onClick={() => onUpdate(all.filter((m) => m.id !== measure.id))}
                  aria-label={`Remove ${measure.label}`}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MeasureForm({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (measure: Measure) => void;
}) {
  const [draft, setDraft] = useState<Measure>(() => newMeasure());

  return (
    <Modal
      title="Add measure"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn"
            data-variant="primary"
            disabled={draft.label.trim() === ''}
            onClick={() => onSave({ ...draft, label: draft.label.trim() })}
          >
            Add measure
          </button>
        </>
      }
    >
      <SelectField
        label="Kind"
        value={draft.type}
        options={[
          { value: 'lead', label: 'Lead — activity you control' },
          { value: 'lag', label: 'Lag — the outcome itself' },
        ]}
        hint="Lead measures predict; lag measures confirm. Track both or you find out too late."
        onChange={(type) => setDraft({ ...draft, type })}
      />

      <TextField
        label="Label"
        value={draft.label}
        autoFocus
        placeholder={draft.type === 'lead' ? 'Papers read per week' : 'Benchmark accuracy'}
        onChange={(label) => setDraft({ ...draft, label })}
      />

      <div className="field-row">
        <NumberField
          label="From"
          value={draft.from}
          hint="Baseline today"
          onChange={(from) => setDraft({ ...draft, from: from ?? 0 })}
        />
        <NumberField
          label="To"
          value={draft.to}
          hint="Target"
          onChange={(to) => setDraft({ ...draft, to: to ?? 0 })}
        />
        <TextField
          label="Unit"
          value={draft.unit}
          placeholder="%"
          onChange={(unit) => setDraft({ ...draft, unit })}
        />
      </div>

      <p className="field-hint">
        Targets that go down work the same way — set From 180 and To 60 for a latency
        measure, and attainment is calculated in the right direction.
      </p>
    </Modal>
  );
}

function StrategyForm({
  existing,
  onClose,
  onSave,
}: {
  existing?: Strategy;
  onClose: () => void;
  onSave: (strategy: Strategy) => void;
}) {
  const [draft, setDraft] = useState<Strategy>(() => existing ?? newStrategy());

  return (
    <Modal
      title={existing ? 'Edit strategy' : 'New strategy'}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn"
            data-variant="primary"
            disabled={draft.title.trim() === ''}
            onClick={() => onSave({ ...draft, title: draft.title.trim() })}
          >
            {existing ? 'Save changes' : 'Add strategy'}
          </button>
        </>
      }
    >
      <TextField
        label="Title"
        value={draft.title}
        autoFocus
        placeholder="Get hired into a computer vision role"
        onChange={(title) => setDraft({ ...draft, title })}
      />

      <div className="field-row">
        <TextField
          label="Horizon"
          value={draft.horizon}
          placeholder="2027 H1"
          hint="Free text — a quarter, a year, 90 days"
          onChange={(horizon) => setDraft({ ...draft, horizon })}
        />
        <SelectField
          label="Status"
          value={draft.status}
          options={STRATEGY_STATUSES.map((status) => ({
            value: status,
            label: status.charAt(0).toUpperCase() + status.slice(1),
          }))}
          onChange={(status) => setDraft({ ...draft, status })}
        />
      </div>

      <TextArea
        label="Diagnosis"
        value={draft.diagnosis}
        rows={3}
        hint="What is actually in the way. Name the obstacle, not the goal."
        placeholder="Strong fundamentals, but no shipped artefact a reviewer can run in under a minute."
        onChange={(diagnosis) => setDraft({ ...draft, diagnosis })}
      />

      <TextArea
        label="Guiding policy"
        value={draft.policy}
        rows={3}
        hint="The approach you are taking to that obstacle."
        placeholder="Build depth in one narrow area rather than breadth across many."
        onChange={(policy) => setDraft({ ...draft, policy })}
      />

      <TextArea
        label="Coherent actions"
        value={draft.actions}
        rows={3}
        hint="What follows from the policy — including what you are deliberately not doing."
        placeholder="Ship one deployable detector with benchmarks. No new side projects until it is done."
        onChange={(actions) => setDraft({ ...draft, actions })}
      />
    </Modal>
  );
}
