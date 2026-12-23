import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import { pickAnother, pickForDay, type WisdomEntry } from '../domain/wisdom';
import { recordWisdomShown } from '../state/reducer';

/**
 * The wisdom card.
 *
 * One entry per day, the same one all day. Every entry names a source precise
 * enough to look up, and entries marked `myth` exist to correct lines that
 * circulate widely under the wrong name — a feed that repeats
 * "what gets measured gets managed" as Drucker is worse than no feed, because
 * it quietly teaches you something false.
 */

const MODE_NOTE: Record<WisdomEntry['mode'], string> = {
  quote: 'Quoted',
  practice: 'Practice',
  law: 'Observed pattern',
  myth: 'Commonly misattributed',
};

export function Passage() {
  const { db } = useStore();
  const dispatch = useDispatch();
  const daily = useMemo(() => pickForDay(db.settings), [db.settings]);
  const [override, setOverride] = useState<WisdomEntry | null>(null);
  const entry = override ?? daily.entry;

  // Record which entry was shown so tomorrow brings a different one.
  useEffect(() => {
    if (daily.fresh) {
      dispatch({ type: 'settings/update', patch: recordWisdomShown(db.settings, daily.entry.id) });
    }
    // Only when the chosen entry changes, not on every settings write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daily.entry.id, daily.fresh]);

  return (
    <aside className="passage" aria-label="Thought for the day">
      <div className="passage-body">
        <blockquote className="passage-text" data-mode={entry.mode}>
          {entry.mode === 'quote' ? `“${entry.text}”` : entry.text}
        </blockquote>

        <div className="passage-attr">
          <span className="passage-author">
            {entry.author}
            {entry.role && <span className="passage-role">, {entry.role}</span>}
          </span>
        </div>

        <div className="passage-source">
          {entry.source}
          {entry.year && !entry.source.includes(String(entry.year)) ? `, ${entry.year}` : ''}
        </div>

        {entry.note && <p className="passage-note">{entry.note}</p>}
      </div>

      <div className="passage-foot">
        <span className="micro muted">{MODE_NOTE[entry.mode]}</span>
        <span className="inline" style={{ gap: 'var(--u)' }}>
          {entry.url && (
            <a className="micro" href={entry.url} target="_blank" rel="noopener noreferrer">
              Source
            </a>
          )}
          <button
            className="btn"
            data-variant="quiet"
            onClick={() => setOverride(pickAnother(entry.id, db.settings))}
          >
            Another
          </button>
        </span>
      </div>
    </aside>
  );
}
