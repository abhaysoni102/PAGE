import { useEffect, useRef, type ReactNode } from 'react';
import { useStore } from '../state/StoreContext';
import { VIEW_LABEL, VIEWS, hrefFor, type Route, type ViewName } from '../state/router';
import { isLive, overdue } from '../domain/deadlines';
import { openStepsDue } from '../domain/plans';

/**
 * The app frame: a rail of the eight views with live counts, and the scrolling
 * content column. Counts are the only thing in the navigation that changes, and
 * the only one that ever takes colour — overdue work turns the number crimson
 * so it is visible from whichever view you happen to be in.
 */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { db, saving, error, vaultEnabled, lock } = useStore();
  const main = useRef<HTMLElement>(null);

  // The content pane scrolls, not the document, so changing view has to reset
  // it by hand — otherwise you arrive at a new page already halfway down it.
  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [route.view, route.view === 'home' ? null : (route as { id?: string }).id]);

  const counts: Partial<Record<ViewName, { value: number; tone?: 'behind' }>> = {
    deadlines: (() => {
      const late = overdue(db).length;
      return late > 0
        ? { value: late, tone: 'behind' as const }
        : { value: db.deadlines.filter(isLive).length };
    })(),
    strategy: { value: db.strategies.filter((s) => !s.archived && s.status === 'active').length },
    plans: { value: db.plans.filter((p) => !p.archived && p.status === 'active').length },
    execution: { value: openStepsDue(db, 0).length || db.executions.filter((e) => !e.archived).length },
  };

  return (
    <div className="shell">
      <nav className="rail" aria-label="Sections">
        <div className="rail-brand">
          <a href={hrefFor('home')} style={{ textDecoration: 'none', color: 'inherit' }}>
            <span className="rail-mark">PAGE</span>
            <span className="rail-expand">Plan and Act<br />for Global Elevation</span>
          </a>
        </div>

        <ul className="rail-nav">
          {VIEWS.map((view) => {
            const count = counts[view];
            return (
              <li key={view}>
                <a
                  className="rail-link"
                  href={hrefFor(view)}
                  aria-current={route.view === view ? 'page' : undefined}
                >
                  <span>{VIEW_LABEL[view]}</span>
                  {count && count.value > 0 && (
                    <span className="rail-count" data-tone={count.tone}>{count.value}</span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>

        <div className="rail-foot">
          <span className="micro muted">
            {error ? 'Not saving' : saving ? 'Saving…' : vaultEnabled ? 'Encrypted on this device' : 'Saved on this device'}
          </span>
          {vaultEnabled && (
            <button
              className="btn"
              data-variant="quiet"
              style={{ padding: '2px 0', fontSize: 'var(--t-micro)', justifyContent: 'flex-start' }}
              onClick={lock}
            >
              Lock now
            </button>
          )}
        </div>
      </nav>

      <main className="main" ref={main}>
        {error && (
          <div className="view" style={{ paddingBottom: 0 }}>
            <div className="banner" role="alert">{error}</div>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
