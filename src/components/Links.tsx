import { useMemo, useState } from 'react';
import {
  ENTITY_KINDS, ENTITY_LABEL,
  type Database, type Entity, type EntityKind, type ID,
} from '../core/types';
import { linkedIds } from '../domain/links';
import { useDispatch } from '../state/StoreContext';
import { navigate, type ViewName } from '../state/router';
import { Modal } from './Modal';
import { Chip } from './Primitives';

/**
 * Linking any record to any other.
 *
 * Deadlines nest through a parent, which is a tree. Everything else connects
 * through a single undirected link table, so a strategy can point at many
 * deadlines and each of those deadlines shows the strategy back without any
 * mirror row being written.
 */

const VIEW_FOR: Record<EntityKind, ViewName> = {
  deadline: 'deadlines',
  strategy: 'strategy',
  plan: 'plans',
  execution: 'execution',
};

function titleOf(entity: Entity): string {
  return entity.title.trim() || 'Untitled';
}

function collectionOf(db: Database, kind: EntityKind): Entity[] {
  switch (kind) {
    case 'deadline': return db.deadlines;
    case 'strategy': return db.strategies;
    case 'plan': return db.plans;
    case 'execution': return db.executions;
  }
}

export function LinkedList({
  db,
  kind,
  id,
  only,
}: {
  db: Database;
  kind: EntityKind;
  id: ID;
  /** Restrict to certain kinds. Defaults to all four. */
  only?: EntityKind[];
}) {
  const dispatch = useDispatch();
  const kinds = only ?? ENTITY_KINDS;

  const groups = kinds
    .map((wantKind) => {
      const ids = new Set(linkedIds(db.links, kind, id, wantKind));
      const items = collectionOf(db, wantKind).filter((e) => ids.has(e.id) && !e.archived);
      return { wantKind, items };
    })
    .filter((group) => group.items.length > 0);

  if (groups.length === 0) {
    return <p className="micro muted">Nothing linked yet.</p>;
  }

  return (
    <div className="stack-tight">
      {groups.map(({ wantKind, items }) => (
        <div key={wantKind}>
          <div className="micro muted" style={{ marginBottom: 3 }}>
            {ENTITY_LABEL[wantKind]}
            {items.length > 1 ? 's' : ''}
          </div>
          <div className="chip-row">
            {items.map((item) => (
              <span key={item.id} className="inline" style={{ gap: 2 }}>
                <button
                  type="button"
                  className="chip"
                  onClick={() => navigate(VIEW_FOR[wantKind], item.id)}
                  title={`Open ${titleOf(item)}`}
                >
                  {titleOf(item)}
                </button>
                <button
                  type="button"
                  className="btn"
                  data-variant="quiet"
                  style={{ padding: '0 4px', fontSize: 'var(--t-micro)' }}
                  aria-label={`Unlink ${titleOf(item)}`}
                  title="Unlink"
                  onClick={() =>
                    dispatch({
                      type: 'link/remove',
                      fromKind: kind, fromId: id,
                      toKind: wantKind, toId: item.id,
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LinkPicker({
  db,
  kind,
  id,
  onClose,
  allow,
}: {
  db: Database;
  kind: EntityKind;
  id: ID;
  onClose: () => void;
  allow?: EntityKind[];
}) {
  const dispatch = useDispatch();
  const kinds = allow ?? ENTITY_KINDS;
  const [activeKind, setActiveKind] = useState<EntityKind>(kinds[0]);
  const [query, setQuery] = useState('');

  const already = useMemo(
    () => new Set(linkedIds(db.links, kind, id, activeKind)),
    [db.links, kind, id, activeKind],
  );

  const candidates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return collectionOf(db, activeKind)
      .filter((entity) => !entity.archived)
      .filter((entity) => !(activeKind === kind && entity.id === id))
      .filter((entity) => (needle ? titleOf(entity).toLowerCase().includes(needle) : true))
      .sort((a, b) => titleOf(a).localeCompare(titleOf(b)))
      .slice(0, 60);
  }, [db, activeKind, query, kind, id]);

  return (
    <Modal title="Link to" onClose={onClose}>
      <div className="chip-row" style={{ marginBottom: 'var(--gap)' }}>
        {kinds.map((candidateKind) => (
          <button
            key={candidateKind}
            type="button"
            className="chip"
            data-tone={candidateKind === activeKind ? 'action' : undefined}
            aria-pressed={candidateKind === activeKind}
            onClick={() => setActiveKind(candidateKind)}
          >
            {ENTITY_LABEL[candidateKind]}s
          </button>
        ))}
      </div>

      <input
        className="input"
        placeholder={`Search ${ENTITY_LABEL[activeKind].toLowerCase()}s`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        style={{ marginBottom: 'var(--gap)' }}
      />

      {candidates.length === 0 ? (
        <p className="small muted">
          No {ENTITY_LABEL[activeKind].toLowerCase()}s to link. Create one first.
        </p>
      ) : (
        <div className="rows" style={{ maxHeight: 340, overflowY: 'auto' }}>
          {candidates.map((entity) => {
            const linked = already.has(entity.id);
            return (
              <button
                key={entity.id}
                type="button"
                className="row"
                onClick={() =>
                  dispatch({
                    type: linked ? 'link/remove' : 'link/add',
                    fromKind: kind, fromId: id,
                    toKind: activeKind, toId: entity.id,
                  })
                }
              >
                <span className="row-main">
                  <span className="row-title">{titleOf(entity)}</span>
                </span>
                {linked ? <Chip tone="action">Linked</Chip> : <span className="row-aside">Link</span>}
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/** Button plus picker, the pairing used on every detail panel. */
export function LinkControls({
  db,
  kind,
  id,
  allow,
}: {
  db: Database;
  kind: EntityKind;
  id: ID;
  allow?: EntityKind[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Link
      </button>
      {open && (
        <LinkPicker db={db} kind={kind} id={id} allow={allow} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
