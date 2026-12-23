import { useState, type FormEvent } from 'react';
import { useStore } from '../state/StoreContext';
import { clear as clearStorage } from '../core/db';

/**
 * The lock screen.
 *
 * Shown instead of the app when the stored database is sealed. There is
 * nothing to look at behind it: the records are ciphertext until a passphrase
 * decrypts them, so this is not a screen hiding loaded data, it is the only
 * state the app can be in before the key exists.
 *
 * Deriving the key is deliberately slow — about half a second — which is also
 * what makes guessing expensive. The button says so rather than appearing to
 * hang.
 */
export function LockScreen() {
  const { unlock } = useStore();
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [showReset, setShowReset] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!passphrase || busy) return;
    setBusy(true);
    setFailed(false);
    const ok = await unlock(passphrase);
    if (!ok) {
      setFailed(true);
      setAttempts((n) => n + 1);
      setPassphrase('');
    }
    setBusy(false);
  };

  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '100%',
        padding: 'var(--gap)',
        background: 'var(--canvas)',
      }}
    >
      <div style={{ width: 'min(420px, 100%)' }}>
        <div style={{ marginBottom: 'calc(var(--u) * 6)' }}>
          <span className="rail-mark" style={{ fontSize: 'var(--t-display)' }}>PAGE</span>
          <p className="small muted" style={{ marginTop: 'var(--u)' }}>
            Your records are encrypted on this device. Enter the passphrase to open them.
          </p>
        </div>

        <form className="panel panel-pad" onSubmit={onSubmit}>
          <div className="field">
            <label className="field-label" htmlFor="vault-passphrase">Passphrase</label>
            <input
              id="vault-passphrase"
              className="input"
              type="password"
              autoFocus
              autoComplete="current-password"
              value={passphrase}
              onChange={(event) => {
                setPassphrase(event.target.value);
                setFailed(false);
              }}
            />
            {failed && (
              <span className="field-hint" style={{ color: 'var(--signal-behind)' }}>
                That passphrase does not open this database.
              </span>
            )}
          </div>

          <button
            className="btn"
            data-variant="primary"
            type="submit"
            disabled={busy || passphrase === ''}
            style={{ width: '100%', justifyContent: 'center' }}
          >
            {busy ? 'Deriving key…' : 'Unlock'}
          </button>
        </form>

        {attempts >= 3 && !showReset && (
          <p className="micro muted" style={{ marginTop: 'var(--gap)', textAlign: 'center' }}>
            There is no way to recover a forgotten passphrase — that is what makes the
            encryption worth having.{' '}
            <button
              className="btn"
              data-variant="quiet"
              style={{ padding: 0, fontSize: 'var(--t-micro)' }}
              onClick={() => setShowReset(true)}
            >
              Start over instead
            </button>
          </p>
        )}

        {showReset && (
          <div className="banner" style={{ marginTop: 'var(--gap)' }} role="alert">
            <p style={{ marginBottom: 'var(--u)' }}>
              Starting over deletes the encrypted database from this browser permanently.
              Everything in it is lost. If you have a backup file, you can restore it
              afterwards from Settings.
            </p>
            <div className="btn-row">
              <button className="btn" onClick={() => setShowReset(false)}>Keep it</button>
              <button
                className="btn"
                data-variant="danger"
                onClick={async () => {
                  await clearStorage();
                  window.location.reload();
                }}
              >
                Delete and start over
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
