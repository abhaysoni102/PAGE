import { useEffect } from 'react';
import { useStore } from './state/StoreContext';
import { useRoute } from './state/router';
import { Shell } from './components/Shell';
import { HomeView } from './views/Home';
import { DeadlinesView } from './views/Deadlines';
import { StrategyView } from './views/Strategy';
import { PlansView } from './views/Plans';
import { ExecutionView } from './views/Execution';
import { ReviewView } from './views/Review';
import { CalendarView } from './views/Calendar';
import { SettingsView } from './views/Settings';
import { LockScreen } from './components/LockScreen';
import { useIdleLock } from './core/idle';
import { maybeNotify } from './integrations/notify';
import { isDue, sendDigest } from './integrations/email';

/** Applies the theme preference to the document, following the OS when asked to. */
function useTheme(preference: 'light' | 'dark' | 'system') {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = preference === 'dark' || (preference === 'system' && media.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    if (preference !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preference]);
}

export function App() {
  const { db, status, dispatch, lock, vaultEnabled } = useStore();
  const route = useRoute();
  useTheme(db.settings.theme);
  useIdleLock(vaultEnabled && status === 'ready', db.settings.vaultAutoLockMinutes, lock);

  // Both of these run once, after load, and only when switched on.
  useEffect(() => {
    if (status !== 'ready') return;
    maybeNotify(db);
    if (isDue(db.settings.emailDigest)) {
      void sendDigest(db).then((result) => {
        if (result.ok) {
          dispatch({
            type: 'settings/update',
            patch: {
              emailDigest: { ...db.settings.emailDigest, lastSentAt: new Date().toISOString() },
            },
          });
        }
      });
    }
    // Intentionally keyed to load alone: this must not re-fire on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (status === 'loading') {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--ink-3)' }}>
        <span className="small">Opening your data…</span>
      </div>
    );
  }

  if (status === 'locked') return <LockScreen />;

  return (
    <Shell route={route}>
      {route.view === 'home' && <HomeView />}
      {route.view === 'deadlines' && <DeadlinesView selectedId={route.id} />}
      {route.view === 'strategy' && <StrategyView selectedId={route.id} />}
      {route.view === 'plans' && <PlansView selectedId={route.id} />}
      {route.view === 'execution' && <ExecutionView selectedId={route.id} />}
      {route.view === 'review' && <ReviewView />}
      {route.view === 'calendar' && <CalendarView />}
      {route.view === 'settings' && <SettingsView />}
    </Shell>
  );
}
