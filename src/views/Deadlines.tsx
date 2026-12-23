import { useMemo, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { navigate } from '../state/router';
import {
  DEADLINE_STATUSES, DEADLINE_STATUS_LABEL, PRIORITY_LABEL,
  type Deadline, type DeadlineStatus, type ID, type Priority,
} from '../core/types';
import {
  ancestorsOf, buildTree, canReparent, childrenOf, deadlineProgress, deadlineRisk, descendantsOf,
  flattenTree, isClosed, MAX_DEPTH,
} from '../domain/deadlines';
import { newDeadline } from '../core/factories';
import { formatDate, relativeDue, today } from '../core/time';
import { Meter } from '../components/charts/Meter';
import { Chip, Empty, Panel } from '../components/Primitives';
import { Modal } from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { DateField, NumberField, SelectField, TextArea, TextField } from '../components/Field';
import { LinkControls, LinkedList } from '../components/Links';

/**
 * Deadlines.
 *
 * The tree is the view. Adding a child from a row is one click, because the
 * single most valuable habit this tool can encourage is breaking a far-off
 * commitment into dated pieces — which is also the practice with the clearest
 * evidence behind it in the research on deadlines and procrastination.
 */
export function DeadlinesView({ selectedId }: { selectedId?: string }) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const [collapsed, setCollapsed] = useState<Set<ID>>(new Set());
  const [showClosed, setShowClosed] = useState(false);
  const [editing, setEditing] = useState<Deadline | null>(null);
  const [addingUnder, setAddingUnder] = useState<ID | null | undefined>(undefined);

  const visible = useMemo(
    () => (showClosed ? db.deadlines : db.deadlines.filter((d) => !isClosed(d))),
    [db.deadlines, showClosed],
  );

  const rows = useMemo(
    () => flattenTree(buildTree(visible), collapsed),
    [visible, collapsed],
  );

  const selected = selectedId ? db.deadlines.find((d) => d.id === selectedId) ?? null : null;

  const toggleCollapse = (id: ID) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const closedCount = db.deadlines.filter((d) => isClosed(d) && !d.archived).length;

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Deadlines</h1>
          <p className="view-sub">
            Dated commitments, nested up to {MAX_DEPTH} levels. Progress on a parent is
            calculated from what sits beneath it.
          </p>
        </div>
        <div className="view-actions">
          {closedCount > 0 && (
            <button className="btn" onClick={() => setShowClosed((v) => !v)}>
              {showClosed ? 'Hide closed' : `Show closed (${closedCount})`}
            </button>
          )}
          <button className="btn" data-variant="primary" onClick={() => setAddingUnder(null)}>
            New deadline
          </button>
        </div>
      </header>

      {db.deadlines.length === 0 ? (
        <Empty
          title="No deadlines yet"
          action={
            <button className="btn" data-variant="primary" onClick={() => setAddingUnder(null)}>
              Add a deadline
            </button>
          }
        >
          Name one real commitment with a date. Then break it into smaller dated pieces —
          several spaced deadlines beat one at the end.
        </Empty>
      ) : (
        <div className="split">
          <section className="tree" aria-label="Deadline tree">
            {rows.map(({ deadline, depth, children }) => {
              const progress = deadlineProgress(db, deadline.id);
              const risk = deadlineRisk(db, deadline);
              const tone =
                risk.level === 'critical' || risk.level === 'risk'
                  ? 'behind'
                  : risk.level === 'watch'
                    ? 'watch'
                    : 'neutral';
              const hasChildren = children.length > 0;
              return (
                <div
                  className="tree-row"
                  key={deadline.id}
                  data-selected={deadline.id === selectedId}
                  data-done={deadline.status === 'done'}
                  style={{ paddingLeft: depth * 18 }}
                >
                  <button
                    className="tree-toggle"
                    onClick={() => hasChildren && toggleCollapse(deadline.id)}
                    aria-label={hasChildren ? (collapsed.has(deadline.id) ? 'Expand' : 'Collapse') : undefined}
                    aria-expanded={hasChildren ? !collapsed.has(deadline.id) : undefined}
                    disabled={!hasChildren}
                  >
                    {hasChildren ? (collapsed.has(deadline.id) ? '▸' : '▾') : '·'}
                  </button>

                  <div className="tree-main">
                    <div className="tree-title">
                      <button
                        className="tree-title-text"
                        onClick={() => navigate('deadlines', deadline.id)}
                      >
                        {deadline.title || 'Untitled'}
                      </button>
                      {deadline.status === 'blocked' && <Chip tone="watch">Blocked</Chip>}
                      {deadline.status === 'dropped' && <Chip tone="done">Dropped</Chip>}
                    </div>
                    <div className="tree-sub">
                      {progress.source === 'children' && (
                        <span>{progress.leafDone}/{progress.leafTotal} beneath</span>
                      )}
                      {progress.source === 'plans' && <span>from linked plan</span>}
                      {risk.level !== 'none' && <span>{risk.reason}</span>}
                      {deadline.priority === 3 && <span>High priority</span>}
                    </div>
                  </div>

                  <div className="tree-right">
                    <span className="tree-meter">
                      <Meter
                        value={progress.value}
                        pace={deadline.due && !isClosed(deadline) ? risk.expected : null}
                        tone={tone}
                        label={`${deadline.title}: ${Math.round(progress.value * 100)}% done`}
                      />
                    </span>
                    <span className="tree-due" data-tone={tone === 'neutral' ? undefined : tone}>
                      {deadline.due ? relativeDue(deadline.due) : '—'}
                    </span>
                    <button
                      className="btn"
                      data-variant="quiet"
                      title="Add a deadline under this one"
                      aria-label={`Add a deadline under ${deadline.title}`}
                      onClick={() => setAddingUnder(deadline.id)}
                      disabled={depth >= MAX_DEPTH - 1}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          <div className="stack">
            {selected ? (
              <DeadlineDetail
                deadline={selected}
                onEdit={() => setEditing(selected)}
                onAddChild={() => setAddingUnder(selected.id)}
              />
            ) : (
              <Panel title="Nothing selected">
                <p className="small muted">
                  Pick a deadline to see its detail, its links and the plans attached to it.
                </p>
              </Panel>
            )}
          </div>
        </div>
      )}

      {addingUnder !== undefined && (
        <DeadlineForm
          parentId={addingUnder}
          onClose={() => setAddingUnder(undefined)}
          onSave={(deadline) => {
            dispatch({ type: 'deadline/add', deadline });
            setAddingUnder(undefined);
            navigate('deadlines', deadline.id);
          }}
        />
      )}

      {editing && (
        <DeadlineForm
          existing={editing}
          parentId={editing.parentId}
          onClose={() => setEditing(null)}
          onSave={(deadline) => {
            dispatch({ type: 'deadline/update', id: deadline.id, patch: deadline });
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function DeadlineDetail({
  deadline,
  onEdit,
  onAddChild,
}: {
  deadline: Deadline;
  onEdit: () => void;
  onAddChild: () => void;
}) {
  const { db } = useStore();
  const dispatch = useDispatch();
  const confirm = useConfirm();
  const progress = deadlineProgress(db, deadline.id);
  const risk = deadlineRisk(db, deadline);
  const ancestors = ancestorsOf(db.deadlines, deadline.id);
  const kids = childrenOf(db.deadlines, deadline.id);

  return (
    <>
      <Panel
        title={deadline.title || 'Untitled'}
        actions={
          <span className="inline" style={{ gap: 'var(--u)' }}>
            <button className="btn" data-variant="quiet" onClick={onEdit}>Edit</button>
          </span>
        }
      >
        {ancestors.length > 0 && (
          <p className="micro muted" style={{ marginBottom: 'var(--gap)' }}>
            {ancestors.map((a) => a.title || 'Untitled').join(' / ')}
          </p>
        )}

        {deadline.detail && (
          <p className="small" style={{ marginBottom: 'var(--gap)', whiteSpace: 'pre-wrap' }}>
            {deadline.detail}
          </p>
        )}

        <div style={{ marginBottom: 'var(--gap)' }}>
          <Meter
            value={progress.value}
            pace={deadline.due && !isClosed(deadline) ? risk.expected : null}
            tone={risk.level === 'watch' ? 'watch' : risk.level === 'none' ? 'neutral' : 'behind'}
          />
          <div className="micro muted" style={{ marginTop: 5, display: 'flex', justifyContent: 'space-between' }}>
            <span>{Math.round(progress.value * 100)}% complete</span>
            <span>
              {progress.source === 'children'
                ? 'from child deadlines'
                : progress.source === 'plans'
                  ? 'from linked plans'
                  : progress.source === 'status'
                    ? 'set by status'
                    : 'no evidence of progress yet'}
            </span>
          </div>
        </div>

        <dl className="detail-grid">
          <dt className="detail-key">Status</dt>
          <dd>
            <select
              className="select"
              value={deadline.status}
              onChange={(event) =>
                dispatch({
                  type: 'deadline/update',
                  id: deadline.id,
                  patch: { status: event.target.value as DeadlineStatus },
                })
              }
            >
              {DEADLINE_STATUSES.map((status) => (
                <option key={status} value={status}>{DEADLINE_STATUS_LABEL[status]}</option>
              ))}
            </select>
          </dd>

          <dt className="detail-key">Due</dt>
          <dd>{deadline.due ? `${formatDate(deadline.due)} · ${relativeDue(deadline.due)}` : 'No date'}</dd>

          <dt className="detail-key">Pace</dt>
          <dd>{risk.level === 'none' ? (deadline.due ? 'On pace' : '—') : risk.reason}</dd>

          <dt className="detail-key">Priority</dt>
          <dd>{PRIORITY_LABEL[deadline.priority]}</dd>

          {kids.length > 0 && (
            <>
              <dt className="detail-key">Beneath</dt>
              <dd>{kids.length} deadline{kids.length === 1 ? '' : 's'}</dd>
            </>
          )}
        </dl>

        <div className="btn-row" style={{ marginTop: 'var(--pad)' }}>
          <button className="btn" onClick={onAddChild}>Add child</button>
          <LinkControls db={db} kind="deadline" id={deadline.id} allow={['strategy', 'plan', 'execution']} />
          <span className="spacer" />
          <button
            className="btn"
            data-variant="danger"
            onClick={async () => {
              const descendants = descendantsOf(db.deadlines, deadline.id).length;
              const ok = await confirm({
                title: 'Delete deadline',
                body:
                  descendants > 0
                    ? `"${deadline.title || 'Untitled'}" and the ${descendants} deadline${descendants === 1 ? '' : 's'} beneath it will be removed. This cannot be undone.`
                    : `"${deadline.title || 'Untitled'}" will be removed. This cannot be undone.`,
                confirmLabel: descendants > 0 ? `Delete ${descendants + 1} deadlines` : 'Delete',
                destructive: true,
              });
              if (!ok) return;
              dispatch({ type: 'deadline/remove', id: deadline.id, cascade: true });
              navigate('deadlines');
            }}
          >
            Delete
          </button>
        </div>
      </Panel>

      <Panel title="Linked">
        <LinkedList db={db} kind="deadline" id={deadline.id} only={['strategy', 'plan', 'execution']} />
      </Panel>
    </>
  );
}

function DeadlineForm({
  existing,
  parentId,
  onClose,
  onSave,
}: {
  existing?: Deadline;
  parentId: ID | null;
  onClose: () => void;
  onSave: (deadline: Deadline) => void;
}) {
  const { db } = useStore();
  const [draft, setDraft] = useState<Deadline>(
    () => existing ?? newDeadline({ parentId, start: today() }),
  );

  const parentOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [{ value: '', label: 'No parent (top level)' }];
    for (const candidate of db.deadlines) {
      if (candidate.archived) continue;
      if (existing && candidate.id === existing.id) continue;
      if (existing && !canReparent(db.deadlines, existing.id, candidate.id)) continue;
      options.push({ value: candidate.id, label: candidate.title || 'Untitled' });
    }
    return options;
  }, [db.deadlines, existing]);

  const parent = db.deadlines.find((d) => d.id === draft.parentId);

  return (
    <Modal
      title={existing ? 'Edit deadline' : 'New deadline'}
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
            {existing ? 'Save changes' : 'Add deadline'}
          </button>
        </>
      }
    >
      <TextField
        label="Title"
        value={draft.title}
        autoFocus
        placeholder="Submit the thesis draft"
        onChange={(title) => setDraft({ ...draft, title })}
      />

      <TextArea
        label="Detail"
        value={draft.detail}
        rows={2}
        hint="Why this exists and what done looks like. Useful to read back when the date gets close."
        onChange={(detail) => setDraft({ ...draft, detail })}
      />

      <div className="field-row">
        <DateField
          label="Start"
          value={draft.start}
          hint="Used to judge pace"
          onChange={(start) => setDraft({ ...draft, start })}
        />
        <DateField
          label="Due"
          value={draft.due}
          onChange={(due) => setDraft({ ...draft, due })}
        />
      </div>

      <div className="field-row">
        <SelectField
          label="Status"
          value={draft.status}
          options={DEADLINE_STATUSES.map((status) => ({ value: status, label: DEADLINE_STATUS_LABEL[status] }))}
          onChange={(status) => setDraft({ ...draft, status })}
        />
        <SelectField
          label="Priority"
          value={String(draft.priority) as '0' | '1' | '2' | '3'}
          options={([0, 1, 2, 3] as Priority[]).map((p) => ({ value: String(p) as '0', label: PRIORITY_LABEL[p] }))}
          onChange={(value) => setDraft({ ...draft, priority: Number(value) as Priority })}
        />
      </div>

      <SelectField
        label="Sits under"
        value={draft.parentId ?? ''}
        options={parentOptions}
        hint={parent ? `Progress will roll up into "${parent.title || 'Untitled'}"` : undefined}
        onChange={(value) => setDraft({ ...draft, parentId: value === '' ? null : value })}
      />

      {draft.parentId && (
        <NumberField
          label="Weight among siblings"
          value={draft.weight}
          min={0}
          step={0.5}
          hint="How much of the parent this represents. Leave at 1 unless some pieces are much larger than others."
          onChange={(weight) => setDraft({ ...draft, weight: weight ?? 1 })}
        />
      )}
    </Modal>
  );
}
