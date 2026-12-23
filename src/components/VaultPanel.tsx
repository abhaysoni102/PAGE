import { useState } from 'react';
import { useStore } from '../state/StoreContext';
import { exportToDownload } from '../core/backup';
import { save as saveDb, savePlain } from '../core/db';
import {
  changePassphrase, enable as enableVault, forgetKey, passphraseStrength, unlock as unlockVault,
} from '../core/vault';
import { Panel } from './Primitives';
import { NumberField } from './Field';
import { useToast } from './Toasts';

/**
 * Turning the vault on and off.
 *
 * The flow forces a backup before enabling. That is not bureaucracy: there is
 * no recovery path, so the moment the passphrase is set, forgetting it means
 * losing everything. Taking the backup first is the only safety net that can
 * exist for a scheme whose whole value is that no one else holds a key.
 */
export function VaultPanel() {
  const { db, dispatch, vaultEnabled, envelope, refreshVault, lock } = useStore();
  const toast = useToast();

  const [mode, setMode] = useState<'idle' | 'enabling' | 'changing' | 'disabling'>('idle');
  const [backedUp, setBackedUp] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const strength = passphraseStrength(next);
  const matches = next.length > 0 && next === confirm;

  const reset = () => {
    setMode('idle');
    setBackedUp(false);
    setCurrent('');
    setNext('');
    setConfirm('');
    setProblem(null);
  };

  const onEnable = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await enableVault(next);
      await saveDb(db);          // writes sealed, because the key now exists
      await refreshVault();
      toast.push('Encryption is on. Your records are now sealed on this device.');
      reset();
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : 'Could not enable encryption.');
    }
    setBusy(false);
  };

  const onChange = async () => {
    if (!envelope) return;
    setBusy(true);
    setProblem(null);
    try {
      const data = await changePassphrase(envelope, current, next);
      dispatch({ type: 'replaceAll', db: data });
      await saveDb(data);
      await refreshVault();
      toast.push('Passphrase changed.');
      reset();
    } catch {
      setProblem('That is not the current passphrase.');
    }
    setBusy(false);
  };

  const onDisable = async () => {
    if (!envelope) return;
    setBusy(true);
    setProblem(null);
    try {
      const data = await unlockVault(envelope, current); // verifies before acting
      forgetKey();
      await savePlain(data);
      dispatch({ type: 'replaceAll', db: data });
      await refreshVault();
      toast.push('Encryption is off. Records are stored unencrypted again.');
      reset();
    } catch {
      setProblem('That is not the current passphrase.');
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  return (
    <div data-vault-panel>
    <Panel title={vaultEnabled ? 'Encryption — on' : 'Encryption — off'}>
      {!vaultEnabled && mode === 'idle' && (
        <>
          <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
            Encrypts your records where they sit, with a key derived from a passphrase you
            choose. With it on, anyone opening this browser's developer tools sees
            ciphertext instead of your deadlines.
          </p>
          <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
            It is not a login. There is no server here to check a password against, so a
            sign-in screen would be decoration that anyone could step over. Encrypting the
            stored bytes is the protection that actually holds.
          </p>
          <button className="btn" onClick={() => setMode('enabling')}>Turn on encryption</button>
        </>
      )}

      {mode === 'enabling' && (
        <>
          <div className="banner" style={{ marginBottom: 'var(--gap)' }}>
            <strong>There is no recovery.</strong> If you forget this passphrase, the
            records cannot be read again — not by you, not by anyone. That is the point of
            it, and it is why a backup comes first.
          </div>

          <ol className="stack" style={{ listStyle: 'none' }}>
            <li>
              <div className="small strong" style={{ marginBottom: 5 }}>1 — Take a backup</div>
              <div className="btn-row">
                <button
                  className="btn"
                  data-variant={backedUp ? undefined : 'primary'}
                  onClick={async () => {
                    await exportToDownload(db);
                    setBackedUp(true);
                    toast.push('Backup downloaded. Keep it somewhere you will find it.');
                  }}
                >
                  {backedUp ? 'Download another copy' : 'Download a backup first'}
                </button>
                {backedUp && <span className="chip" data-tone="action">Saved</span>}
              </div>
            </li>

            <li style={{ opacity: backedUp ? 1 : 0.45, pointerEvents: backedUp ? 'auto' : 'none' }}>
              <div className="small strong" style={{ marginBottom: 5 }}>2 — Choose a passphrase</div>
              <div className="field">
                <label className="field-label" htmlFor="vault-new">Passphrase</label>
                <input
                  id="vault-new"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={next}
                  onChange={(event) => setNext(event.target.value)}
                />
                {strength.label && (
                  <span
                    className="field-hint"
                    style={strength.score === 0 ? { color: 'var(--signal-behind)' } : undefined}
                  >
                    {strength.label} — {strength.hint}
                  </span>
                )}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="vault-confirm">Type it again</label>
                <input
                  id="vault-confirm"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
                {confirm.length > 0 && !matches && (
                  <span className="field-hint" style={{ color: 'var(--signal-behind)' }}>
                    These do not match.
                  </span>
                )}
              </div>
            </li>
          </ol>

          {problem && (
            <p className="small" style={{ color: 'var(--signal-behind)' }}>{problem}</p>
          )}

          <div className="btn-row" style={{ marginTop: 'var(--gap)' }}>
            <button className="btn" onClick={reset} disabled={busy}>Cancel</button>
            <button
              className="btn"
              data-variant="primary"
              disabled={!backedUp || !matches || strength.score === 0 || busy}
              onClick={onEnable}
            >
              {busy ? 'Encrypting…' : 'Turn on encryption'}
            </button>
          </div>
        </>
      )}

      {vaultEnabled && mode === 'idle' && (
        <>
          <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
            Records are sealed with AES-256-GCM. The key is derived from your passphrase
            each time you unlock and is held in memory only — closing the tab forgets it.
          </p>

          <NumberField
            label="Lock again after"
            value={db.settings.vaultAutoLockMinutes}
            min={0}
            hint="Minutes of no typing or clicking. 0 turns auto-locking off."
            onChange={(minutes) =>
              dispatch({
                type: 'settings/update',
                patch: { vaultAutoLockMinutes: Math.max(0, minutes ?? 0) },
              })
            }
          />

          <div className="btn-row">
            <button className="btn" onClick={lock}>Lock now</button>
            <button className="btn" onClick={() => setMode('changing')}>Change passphrase</button>
            <button className="btn" data-variant="danger" onClick={() => setMode('disabling')}>
              Turn off
            </button>
          </div>
        </>
      )}

      {(mode === 'changing' || mode === 'disabling') && (
        <>
          <div className="field">
            <label className="field-label" htmlFor="vault-current">Current passphrase</label>
            <input
              id="vault-current"
              className="input"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={current}
              onChange={(event) => {
                setCurrent(event.target.value);
                setProblem(null);
              }}
            />
          </div>

          {mode === 'changing' && (
            <>
              <div className="field">
                <label className="field-label" htmlFor="vault-next">New passphrase</label>
                <input
                  id="vault-next"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={next}
                  onChange={(event) => setNext(event.target.value)}
                />
                {strength.label && (
                  <span className="field-hint">{strength.label} — {strength.hint}</span>
                )}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="vault-next-confirm">Type it again</label>
                <input
                  id="vault-next-confirm"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </div>
            </>
          )}

          {mode === 'disabling' && (
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              Your records will be stored unencrypted again, readable by anything that can
              reach this browser profile.
            </p>
          )}

          {problem && (
            <p className="small" style={{ color: 'var(--signal-behind)', marginBottom: 'var(--u)' }}>
              {problem}
            </p>
          )}

          <div className="btn-row">
            <button className="btn" onClick={reset} disabled={busy}>Cancel</button>
            <button
              className="btn"
              data-variant={mode === 'disabling' ? 'danger' : 'primary'}
              disabled={busy || current === '' || (mode === 'changing' && (!matches || strength.score === 0))}
              onClick={mode === 'changing' ? onChange : onDisable}
            >
              {busy ? 'Working…' : mode === 'changing' ? 'Change passphrase' : 'Turn off encryption'}
            </button>
          </div>
        </>
      )}
    </Panel>
    </div>
  );
}


