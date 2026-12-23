import { useMemo, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import { PLAN_STATUSES, type Plan, type PlanStatus, type PlanStep } from '../core/types';
import { burndown, groupByPhase, planProgress, planTargets } from '../domain/plans';
import { newPlan, newPlanStep } from '../core/factories';
import { formatDate, relativeDue, daysUntil } from '../core/time';
import { Chip, Empty, Panel } from '../components/Primitives';
import { Modal } from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { DateField, NumberField, SelectField, TextArea, TextField } from '../components/Field';
import { LinkControls, LinkedList } from '../components/Links';
import { Meter } from '../components/charts/Meter';
import { Burndown } from '../components/charts/Burndown';

/**
 * Plans.
 *
 * A plan is allowed to be incomplete, which is the point: you can lay out the
 * first phase of a six-month deadline and add the rest when you know more.
 * Steps can be added inline from a single field, because a planning tool that
 * needs a dialog per step does not get used while thinking.
 */
export function PlansView({ selectedId }: { selectedId?: string }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);

  const selected = selectedId ? db.plans.find((p) => p.id === selectedId) ?? null : null;
  const live = db.plans.filter((p) => !p.archived);

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Plans</h1>
          <p className="view-sub">
            How a deadline or a strategy actually gets done. Plans may be partial —
            fill in the next stretch and extend them as you go.
          </p>
        </div>
        <div className="view-actions">
          <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
            New plan
          </button>
        </div>
      </header>

      {live.length === 0 ? (
        <Empty
          title="No plans yet"
          action={
            <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
              Write a plan
            </button>
          }
        >
          Link a plan to a deadline and its completed steps will drive that deadline's
          progress automatically. You do not have to plan the whole thing at once.
        </Empty>
      ) : (
        <div className="split">
          <div className="rows">
            {live.map((plan) => {
              const progress = planProgress(plan);
              const targets = planTargets(db, plan.id);
              return (
                <button key={plan.id} className="row" onClick={() => navigate('plans', plan.id)}>
                  <span className="row-main">
                    <span className="row-title">
                      {plan.title || 'Untitled'}{' '}
                      {plan.status !== 'active' && <Chip tone="done">{plan.status}</Chip>}
                    </span>
                    <span className="row-sub">
                      {progress.done}/{progress.total} steps
                      {targets.length > 0 ? ` · for ${targets.join(', ')}` : ' · not linked to anything'}
                    </span>
                  </span>
                  <span style={{ width: 80 }}>
                    <Meter value={progress.value} label={`${plan.title}: ${progress.done} of ${progress.total}`} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="stack">
            {selected ? (
              <PlanDetail plan={selected} onEdit={() => setEditing(selected)} />
            ) : (
              <Panel title="Nothing selected">
                <p className="small muted">Pick a plan to work through its steps.</p>
              </Panel>
            )}
          </div>
        </div>
      )}

      {(creating || editing) && (
        <PlanForm
          existing={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(plan) => {
            if (editing) dispatch({ type: 'plan/update', id: plan.id, patch: plan });
            else {
              dispatch({ type: 'plan/add', plan });
              navigate('plans', plan.id);
            }
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function PlanDetail({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const confirm = useConfirm();
  const progress = planProgress(plan);
  const phases = groupByPhase(plan);
  const series = useMemo(() => burndown(plan), [plan]);
  const [draftStep, setDraftStep] = useState('');
  const [draftPhase, setDraftPhase] = useState('');
  const [editingStep, setEditingStep] = useState<PlanStep | null>(null);

  const addStep = () => {
    const title = draftStep.trim();
    if (!title) return;
    dispatch({
      type: 'step/add',
      planId: plan.id,
      step: newPlanStep({ title, phase: draftPhase.trim() }),
    });
    setDraftStep('');
  };

  return (
    <>
      <Panel
        title={plan.title || 'Untitled'}
        actions={<button className="btn" data-variant="quiet" onClick={onEdit}>Edit</button>}
      >
        {plan.intent && (
          <p className="small" style={{ marginBottom: 'var(--gap)' }}>{plan.intent}</p>
        )}

        <Meter value={progress.value} label={`${progress.done} of ${progress.total} steps done`} />
        <div
          className="micro muted"
          style={{ marginTop: 5, display: 'flex', justifyContent: 'space-between' }}
        >
          <span>{progress.done} of {progress.total} steps</span>
          <span>
            <select
              className="select"
              style={{ padding: '2px 6px', fontSize: 'var(--t-micro)', width: 'auto' }}
              value={plan.status}
              aria-label="Plan status"
              onChange={(event) =>
                dispatch({
                  type: 'plan/update',
                  id: plan.id,
                  patch: { status: event.target.value as PlanStatus },
                })
              }
            >
              {PLAN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </span>
        </div>

        <div className="btn-row" style={{ marginTop: 'var(--pad)' }}>
          <LinkControls db={db} kind="plan" id={plan.id} allow={['deadline', 'strategy', 'execution']} />
          <span className="spacer" />
          <button
            className="btn"
            data-variant="danger"
            onClick={async () => {
              const ok = await confirm({
                title: 'Delete plan',
                body: `"${plan.title || 'Untitled'}" and its ${plan.steps.length} step${plan.steps.length === 1 ? '' : 's'} will be removed. This cannot be undone.`,
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              dispatch({ type: 'plan/remove', id: plan.id });
              navigate('plans');
            }}
          >
            Delete
          </button>
        </div>
      </Panel>

      <Panel title="Steps" meta={`${progress.total} total`}>
        {phases.map(({ phase, steps }) => (
          <div key={phase || 'ungrouped'} style={{ marginBottom: 'var(--gap)' }}>
            {phase && <div className="micro muted" style={{ marginBottom: 5 }}>{phase}</div>}
            <ul className="stack-tight">
              {steps.map((step, index) => {
                const late = step.due && !step.done && daysUntil(step.due) < 0;
                return (
                  <li key={step.id} className="inline" style={{ gap: 8, alignItems: 'flex-start' }}>
                    <label className="checkbox" style={{ paddingTop: 1 }}>
                      <input
                        type="checkbox"
                        checked={step.done}
                        onChange={() => dispatch({ type: 'step/toggle', planId: plan.id, stepId: step.id })}
                      />
                      <span className="visually-hidden">Mark {step.title} done</span>
                    </label>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <button
                        className="tree-title-text small"
                        style={step.done ? { color: 'var(--ink-3)', textDecoration: 'line-through' } : undefined}
                        onClick={() => setEditingStep(step)}
                      >
                        {step.title || 'Untitled step'}
                      </button>
                      {(step.due || step.estimateHours || step.done) && (
                        <span className="micro muted" style={{ display: 'block' }}>
                          {step.done
                            ? step.completedAt
                              ? `Done ${formatDate(step.completedAt.slice(0, 10))}`
                              : 'Done'
                            : step.due && (
                                <span style={late ? { color: 'var(--signal-behind)' } : undefined}>
                                  {relativeDue(step.due)}
                                </span>
                              )}
                          {(step.done || step.due) && step.estimateHours ? ' · ' : ''}
                          {step.estimateHours ? `${step.estimateHours}h` : ''}
                        </span>
                      )}
                    </span>
                    <span className="inline" style={{ gap: 0 }}>
                      <button
                        className="btn"
                        data-variant="quiet"
                        aria-label="Move up"
                        disabled={index === 0 && phases[0]?.phase === phase}
                        onClick={() => dispatch({ type: 'step/move', planId: plan.id, stepId: step.id, direction: -1 })}
                      >
                        ↑
                      </button>
                      <button
                        className="btn"
                        data-variant="quiet"
                        aria-label="Move down"
                        onClick={() => dispatch({ type: 'step/move', planId: plan.id, stepId: step.id, direction: 1 })}
                      >
                        ↓
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 'var(--gap)' }}>
          <div className="inline" style={{ gap: 6 }}>
            <input
              className="input"
              placeholder="Add a step and press Enter"
              value={draftStep}
              onChange={(event) => setDraftStep(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') addStep();
              }}
              style={{ flex: 2 }}
            />
            <input
              className="input"
              placeholder="Phase"
              value={draftPhase}
              onChange={(event) => setDraftPhase(event.target.value)}
              style={{ flex: 1 }}
              aria-label="Phase for new steps"
            />
            <button className="btn" onClick={addStep} disabled={draftStep.trim() === ''}>Add</button>
          </div>
          <p className="field-hint" style={{ marginTop: 5 }}>
            Dates and estimates are optional — click a step to add them. Estimates weight the
            progress bar and feed the burndown.
          </p>
        </div>
      </Panel>

      {series.length >= 2 && (
        <Panel title="Burndown" meta="steps remaining against an even pace">
          <Burndown points={series} />
        </Panel>
      )}

      <Panel title="Linked">
        <LinkedList db={db} kind="plan" id={plan.id} only={['deadline', 'strategy', 'execution']} />
      </Panel>

      {editingStep && (
        <StepForm
          step={editingStep}
          onClose={() => setEditingStep(null)}
          onDelete={() => {
            dispatch({ type: 'step/remove', planId: plan.id, stepId: editingStep.id });
            setEditingStep(null);
          }}
          onSave={(patch) => {
            dispatch({ type: 'step/update', planId: plan.id, stepId: editingStep.id, patch });
            setEditingStep(null);
          }}
        />
      )}
    </>
  );
}

function StepForm({
  step,
  onClose,
  onSave,
  onDelete,
}: {
  step: PlanStep;
  onClose: () => void;
  onSave: (patch: Partial<PlanStep>) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<PlanStep>(step);

  return (
    <Modal
      title="Step"
      onClose={onClose}
      footer={
        <>
          <button className="btn" data-variant="danger" onClick={onDelete}>Delete step</button>
          <span className="inline" style={{ gap: 'var(--u)' }}>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn" data-variant="primary" onClick={() => onSave(draft)}>Save</button>
          </span>
        </>
      }
    >
      <TextField
        label="Step"
        value={draft.title}
        autoFocus
        onChange={(title) => setDraft({ ...draft, title })}
      />
      <div className="field-row">
        <DateField label="Due" value={draft.due} onChange={(due) => setDraft({ ...draft, due })} />
        <NumberField
          label="Estimate, hours"
          value={draft.estimateHours}
          min={0}
          step={0.5}
          hint="Weights progress"
          onChange={(estimateHours) => setDraft({ ...draft, estimateHours })}
        />
        <TextField
          label="Phase"
          value={draft.phase}
          placeholder="Phase 1"
          onChange={(phase) => setDraft({ ...draft, phase })}
        />
      </div>
      <TextArea
        label="Notes"
        value={draft.notes}
        rows={2}
        onChange={(notes) => setDraft({ ...draft, notes })}
      />
      {draft.done && draft.completedAt && (
        <p className="field-hint">Completed {formatDate(draft.completedAt.slice(0, 10))}.</p>
      )}
    </Modal>
  );
}

function PlanForm({
  existing,
  onClose,
  onSave,
}: {
  existing?: Plan;
  onClose: () => void;
  onSave: (plan: Plan) => void;
}) {
  const [draft, setDraft] = useState<Plan>(() => existing ?? newPlan({ status: 'active' }));

  return (
    <Modal
      title={existing ? 'Edit plan' : 'New plan'}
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
            {existing ? 'Save changes' : 'Add plan'}
          </button>
        </>
      }
    >
      <TextField
        label="Title"
        value={draft.title}
        autoFocus
        placeholder="Thesis draft — first pass"
        onChange={(title) => setDraft({ ...draft, title })}
      />
      <TextArea
        label="Intent"
        value={draft.intent}
        rows={2}
        hint="One line: what this plan is trying to make true."
        onChange={(intent) => setDraft({ ...draft, intent })}
      />
      <SelectField
        label="Status"
        value={draft.status}
        options={PLAN_STATUSES.map((status) => ({
          value: status,
          label: status.charAt(0).toUpperCase() + status.slice(1),
        }))}
        onChange={(status) => setDraft({ ...draft, status })}
      />
      <p className="field-hint">
        After saving, use Link to attach this plan to the deadline or strategy it serves.
      </p>
    </Modal>
  );
}
