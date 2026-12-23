import { useMemo, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import { OUTCOMES, OUTCOME_LABEL, type Execution, type Outcome } from '../core/types';
import { isComplete } from '../domain/executions';
import { newExecution } from '../core/factories';
import { formatDate, formatDateLong, today } from '../core/time';
import { Chip, Empty, Panel } from '../components/Primitives';
import { Modal } from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { DateField, NumberField, SelectField, TextArea, TextField } from '../components/Field';
import { LinkControls, LinkedList } from '../components/Links';

/**
 * Execution.
 *
 * Every record is an After-Action Review: what was expected, what happened,
 * why they differed, what changes next time. The four questions are the US
 * Army's, in their original order, and the fourth is the only one that changes
 * anything — the first three exist to earn it.
 *
 * Writing the expectation down before the outcome is Drucker's feedback
 * analysis, and it is the reason this view asks for the expectation at all
 * rather than just logging what got done.
 */

const AAR_QUESTIONS = [
  { key: 'expected', label: 'What did you expect to happen?' },
  { key: 'actual', label: 'What actually happened?' },
  { key: 'why', label: 'Why the difference?' },
  { key: 'nextTime', label: 'What will you do differently?' },
] as const;

const OUTCOME_TONE: Record<Outcome, 'neutral' | 'watch' | 'behind' | 'done'> = {
  shipped: 'neutral',
  partial: 'watch',
  missed: 'behind',
  dropped: 'done',
};

export function ExecutionView({ selectedId }: { selectedId?: string }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Execution | null>(null);

  const records = useMemo(
    () => db.executions.filter((e) => !e.archived).sort((a, b) => b.date.localeCompare(a.date)),
    [db.executions],
  );

  const selected = selectedId ? db.executions.find((e) => e.id === selectedId) ?? null : null;
  const incomplete = records.filter((e) => !isComplete(e)).length;

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Execution</h1>
          <p className="view-sub">
            What actually happened, reviewed against what you expected. The review is the
            part that compounds.
          </p>
        </div>
        <div className="view-actions">
          <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
            Log execution
          </button>
        </div>
      </header>

      {incomplete > 0 && (
        <div className="banner" data-tone="info">
          {incomplete} record{incomplete === 1 ? ' has' : 's have'} an unfinished review. The
          lessons only show up on the Review page once all four questions are answered.
        </div>
      )}

      {records.length === 0 ? (
        <Empty
          title="Nothing logged yet"
          action={
            <button className="btn" data-variant="primary" onClick={() => setCreating(true)}>
              Log the first one
            </button>
          }
        >
          Log anything that mattered — shipped or not. Recording a miss with an honest
          reason is worth more than recording three wins without one.
        </Empty>
      ) : (
        <div className="split">
          <div className="rows">
            {records.map((execution) => (
              <button
                key={execution.id}
                className="row"
                onClick={() => navigate('execution', execution.id)}
              >
                <span className="row-main">
                  <span className="row-title">
                    {execution.title || 'Untitled'}{' '}
                    <Chip tone={OUTCOME_TONE[execution.outcome]}>
                      {OUTCOME_LABEL[execution.outcome]}
                    </Chip>
                    {!isComplete(execution) && <Chip tone="watch">Review unfinished</Chip>}
                  </span>
                  <span className="row-sub">
                    {formatDate(execution.date)}
                    {execution.nextTime ? ` · ${execution.nextTime}` : ''}
                  </span>
                </span>
                <span className="row-aside">
                  {execution.effort ? `${execution.effort}h` : ''}
                </span>
              </button>
            ))}
          </div>

          <div className="stack">
            {selected ? (
              <ExecutionDetail execution={selected} onEdit={() => setEditing(selected)} />
            ) : (
              <Panel title="Nothing selected">
                <p className="small muted">Pick a record to read its review.</p>
              </Panel>
            )}
          </div>
        </div>
      )}

      {(creating || editing) && (
        <ExecutionForm
          existing={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(execution) => {
            if (editing) dispatch({ type: 'execution/update', id: execution.id, patch: execution });
            else {
              dispatch({ type: 'execution/add', execution });
              navigate('execution', execution.id);
            }
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ExecutionDetail({
  execution,
  onEdit,
}: {
  execution: Execution;
  onEdit: () => void;
}) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const confirm = useConfirm();

  return (
    <>
      <Panel
        title={execution.title || 'Untitled'}
        actions={<button className="btn" data-variant="quiet" onClick={onEdit}>Edit</button>}
      >
        <div className="inline" style={{ marginBottom: 'var(--pad)', gap: 'var(--u)' }}>
          <Chip tone={OUTCOME_TONE[execution.outcome]}>{OUTCOME_LABEL[execution.outcome]}</Chip>
          <span className="micro muted">{formatDateLong(execution.date)}</span>
        </div>

        <div className="aar">
          {AAR_QUESTIONS.map(({ key, label }) => (
            <div className="aar-item" key={key}>
              <div>
                <div className="aar-q">{label}</div>
                <div className="aar-a" data-empty={execution[key].trim() === ''}>
                  {execution[key].trim() || 'Not answered'}
                </div>
              </div>
            </div>
          ))}
        </div>

        {(execution.effort !== null || execution.rating !== null) && (
          <dl className="detail-grid" style={{ marginTop: 'var(--pad)' }}>
            {execution.effort !== null && (
              <>
                <dt className="detail-key">Effort</dt>
                <dd>{execution.effort} hours</dd>
              </>
            )}
            {execution.rating !== null && (
              <>
                <dt className="detail-key">Your rating</dt>
                <dd>{execution.rating} of 5</dd>
              </>
            )}
          </dl>
        )}

        <div className="btn-row" style={{ marginTop: 'var(--pad)' }}>
          <LinkControls db={db} kind="execution" id={execution.id} allow={['deadline', 'strategy', 'plan']} />
          <span className="spacer" />
          <button
            className="btn"
            data-variant="danger"
            onClick={async () => {
              const ok = await confirm({
                title: 'Delete record',
                body: `"${execution.title || 'Untitled'}" and its review will be removed. This cannot be undone.`,
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              dispatch({ type: 'execution/remove', id: execution.id });
              navigate('execution');
            }}
          >
            Delete
          </button>
        </div>
      </Panel>

      <Panel title="Linked">
        <LinkedList db={db} kind="execution" id={execution.id} only={['deadline', 'strategy', 'plan']} />
      </Panel>
    </>
  );
}

function ExecutionForm({
  existing,
  onClose,
  onSave,
}: {
  existing?: Execution;
  onClose: () => void;
  onSave: (execution: Execution) => void;
}) {
  const [draft, setDraft] = useState<Execution>(() => existing ?? newExecution({ date: today() }));

  return (
    <Modal
      title={existing ? 'Edit record' : 'Log execution'}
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
            {existing ? 'Save changes' : 'Save record'}
          </button>
        </>
      }
    >
      <TextField
        label="What was it"
        value={draft.title}
        autoFocus
        placeholder="Shipped the quantised model to the test rig"
        onChange={(title) => setDraft({ ...draft, title })}
      />

      <div className="field-row">
        <DateField label="Date" value={draft.date} onChange={(date) => setDraft({ ...draft, date: date ?? today() })} />
        <SelectField
          label="Outcome"
          value={draft.outcome}
          options={OUTCOMES.map((outcome) => ({ value: outcome, label: OUTCOME_LABEL[outcome] }))}
          onChange={(outcome) => setDraft({ ...draft, outcome })}
        />
      </div>

      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 'var(--gap)', marginTop: 'var(--u)' }}>
        <p className="field-hint" style={{ marginBottom: 'var(--gap)' }}>
          The four review questions. Answer them while it is fresh — the fourth is the one
          that pays for the other three.
        </p>

        <TextArea
          label="1 — What did you expect to happen?"
          value={draft.expected}
          rows={2}
          onChange={(expected) => setDraft({ ...draft, expected })}
        />
        <TextArea
          label="2 — What actually happened?"
          value={draft.actual}
          rows={2}
          onChange={(actual) => setDraft({ ...draft, actual })}
        />
        <TextArea
          label="3 — Why the difference?"
          value={draft.why}
          rows={2}
          hint="Judge the decision, not just the result. A good call can still lose."
          onChange={(why) => setDraft({ ...draft, why })}
        />
        <TextArea
          label="4 — What will you do differently?"
          value={draft.nextTime}
          rows={2}
          hint="Write it as a trigger and an action: when X happens, do Y."
          onChange={(nextTime) => setDraft({ ...draft, nextTime })}
        />
      </div>

      <div className="field-row">
        <NumberField
          label="Effort, hours"
          value={draft.effort}
          min={0}
          step={0.5}
          onChange={(effort) => setDraft({ ...draft, effort })}
        />
        <NumberField
          label="Your rating, 1–5"
          value={draft.rating}
          min={1}
          step={1}
          hint="How well it went, by your own judgement"
          onChange={(rating) =>
            setDraft({ ...draft, rating: rating === null ? null : Math.max(1, Math.min(5, rating)) })
          }
        />
      </div>
    </Modal>
  );
}
