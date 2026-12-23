import { useEffect, useRef, useState } from 'react';
import { useDispatch, useStore } from '../state/StoreContext';
import {
  exportToDownload, importFromText, pickFileToRead, pickFileToWrite,
  readHandle, supportsFileLink, writeThrough,
} from '../core/backup';
import { clear as clearDb, estimateUsage, isPersisted, requestPersistence } from '../core/db';
import { buildSampleData } from '../core/seed';
import { EMPTY_DB, type Settings } from '../core/types';
import { recordCounts } from '../state/reducer';
import { corpusSize, countByMode } from '../domain/wisdom';
import { permissionState, requestPermission } from '../integrations/notify';
import { buildDigest, isConfigured, sendDigest } from '../integrations/email';
import { navigate } from '../state/router';
import { formatDate } from '../core/time';
import { Panel, Section } from '../components/Primitives';
import { Modal } from '../components/Modal';
import { useConfirm } from '../components/Confirm';
import { NumberField, SelectField, TextField } from '../components/Field';
import { useToast } from '../components/Toasts';
import { VaultPanel } from '../components/VaultPanel';

/**
 * Settings, and the honest account of where your data is.
 *
 * Export is given more prominence than anything else on this page. A tool that
 * keeps everything in one browser profile is one cleared cache away from
 * losing a year of someone's work, and saying so plainly is better than
 * discovering it.
 */
export function SettingsView() {
  const { db, fileHandle, setFileHandle } = useStore();
  const dispatch = useDispatch();
  const toast = useToast();
  const confirm = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);

  const [usage, setUsage] = useState<{ usedBytes: number; quotaBytes: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [importing, setImporting] = useState<string | null>(null);
  const [showDigest, setShowDigest] = useState(false);
  const [notifyState, setNotifyState] = useState(permissionState());

  useEffect(() => {
    void estimateUsage().then(setUsage);
    void isPersisted().then(setPersisted);
  }, [db]);

  const counts = recordCounts(db);
  const total = counts.deadline + counts.strategy + counts.plan + counts.execution;

  const update = (patch: Partial<Settings>) => dispatch({ type: 'settings/update', patch });

  const onFileChosen = async (file: File) => {
    try {
      const next = await importFromText(await file.text(), passphrase || undefined);
      dispatch({ type: 'replaceAll', db: next });
      toast.push('Data imported. Everything that was here has been replaced.');
      setImporting(null);
      setPassphrase('');
    } catch (cause) {
      setImporting(cause instanceof Error ? cause.message : 'Could not read that file.');
    }
  };

  return (
    <div className="view">
      <header className="view-head">
        <div className="view-head-text">
          <h1>Settings</h1>
          <p className="view-sub">
            Your data, how it is stored, and the two things that can notify you.
          </p>
        </div>
      </header>

      <Section title="Your data" note={`${total} records`}>
        <div className="panel-grid">
          <Panel title="Where it lives">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              Everything is in this browser's IndexedDB on this machine. Nothing is sent
              anywhere — there is no server to send it to. That also means clearing site
              data for this origin deletes it, so keep a backup.
            </p>
            <dl className="detail-grid">
              <dt className="detail-key">Deadlines</dt><dd className="num">{counts.deadline}</dd>
              <dt className="detail-key">Strategies</dt><dd className="num">{counts.strategy}</dd>
              <dt className="detail-key">Plans</dt><dd className="num">{counts.plan}</dd>
              <dt className="detail-key">Executions</dt><dd className="num">{counts.execution}</dd>
              <dt className="detail-key">Links</dt><dd className="num">{counts.links}</dd>
              {usage && (
                <>
                  <dt className="detail-key">Space used</dt>
                  <dd className="num">
                    {(usage.usedBytes / 1024).toFixed(0)} KB
                    {usage.quotaBytes > 0 && (
                      <span className="muted">
                        {' '}of {(usage.quotaBytes / 1073741824).toFixed(1)} GB allowed
                      </span>
                    )}
                  </dd>
                </>
              )}
              <dt className="detail-key">Last backup</dt>
              <dd>
                {fileHandle
                  ? `Continuous — written to ${fileHandle.name}`
                  : db.settings.lastBackupAt === null
                    ? 'Never'
                    : `${formatDate(db.settings.lastBackupAt.slice(0, 10))}`}
              </dd>
              <dt className="detail-key">Eviction</dt>
              <dd>
                {persisted === null
                  ? '—'
                  : persisted
                    ? 'Protected — the browser will not clear this automatically'
                    : 'Not protected'}
              </dd>
            </dl>

            {persisted === false && (
              <>
                <p className="field-hint" style={{ margin: 'var(--gap) 0 var(--u)' }}>
                  Without this, a browser short of disk space may clear the data on its own.
                  Chrome usually grants it once a site has been used a little, or once it is
                  installed as an app.
                </p>
                <button
                  className="btn"
                  onClick={async () => {
                    const granted = await requestPersistence();
                    setPersisted(granted);
                    toast.push(
                      granted
                        ? 'Storage is now protected from automatic clearing.'
                        : 'The browser declined for now. Using PAGE a few more times usually earns it.',
                      granted ? 'neutral' : 'behind',
                    );
                  }}
                >
                  Ask for protection
                </button>
              </>
            )}
          </Panel>

          <Panel title="Back up and restore">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              A backup is one JSON file holding everything. Add a passphrase and it is
              encrypted with AES-256-GCM before it leaves the page.
            </p>

            <TextField
              label="Passphrase, optional"
              value={passphrase}
              placeholder="Leave empty for a plain file"
              hint="Needed again to restore. It is not stored anywhere."
              onChange={setPassphrase}
            />

            <div className="btn-row">
              <button
                className="btn"
                data-variant="primary"
                onClick={async () => {
                  await exportToDownload(db, passphrase || undefined);
                  update({ lastBackupAt: new Date().toISOString() });
                  toast.push(passphrase ? 'Encrypted backup downloaded.' : 'Backup downloaded.');
                }}
              >
                Download backup
              </button>
              <button className="btn" onClick={() => fileInput.current?.click()}>
                Restore from file
              </button>
            </div>

            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onFileChosen(file);
                event.target.value = '';
              }}
            />

            {importing && (
              <p className="small" style={{ color: 'var(--signal-behind)', marginTop: 'var(--u)' }}>
                {importing}
              </p>
            )}
          </Panel>

          <Panel title="Keep a live copy on disk">
            {supportsFileLink() ? (
              <>
                <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
                  Link a file and PAGE writes to it on every change, so your data also exists
                  as an ordinary file you can put in a synced folder or open in an editor.
                  {fileHandle ? '' : ' The browser will ask you to pick a location.'}
                </p>
                <div className="btn-row">
                  {fileHandle ? (
                    <>
                      <span className="chip" data-tone="action">Linked: {fileHandle.name}</span>
                      <button className="btn" onClick={() => setFileHandle(null)}>Unlink</button>
                    </>
                  ) : (
                    <button
                      className="btn"
                      onClick={async () => {
                        const handle = await pickFileToWrite();
                        if (!handle) return;
                        await writeThrough(handle, db);
                        setFileHandle(handle);
                        toast.push(`Writing through to ${handle.name}.`);
                      }}
                    >
                      Choose a file
                    </button>
                  )}
                  <button
                    className="btn"
                    onClick={async () => {
                      const handle = await pickFileToRead();
                      if (!handle) return;
                      try {
                        dispatch({ type: 'replaceAll', db: await readHandle(handle) });
                        setFileHandle(handle);
                        toast.push(`Opened ${handle.name}.`);
                      } catch (cause) {
                        toast.push(
                          cause instanceof Error ? cause.message : 'Could not open that file.',
                          'behind',
                        );
                      }
                    }}
                  >
                    Open a file
                  </button>
                </div>
                <p className="field-hint" style={{ marginTop: 'var(--u)' }}>
                  The link lasts for this session; the browser asks again after a restart.
                </p>
              </>
            ) : (
              <p className="small muted">
                This browser does not support writing directly to a file — that is Chrome,
                Edge and Opera only. Use Download backup instead; it works everywhere.
              </p>
            )}
          </Panel>

          <Panel title="Start over">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              Load the sample data to see how the four record types connect, or clear
              everything and begin from nothing.
            </p>
            <div className="btn-row">
              <button
                className="btn"
                onClick={async () => {
                  if (total > 0) {
                    const ok = await confirm({
                      title: 'Load sample data',
                      body: `This replaces the ${total} records currently here. Download a backup first if you want to keep them.`,
                      confirmLabel: 'Replace with sample data',
                    });
                    if (!ok) return;
                  }
                  dispatch({ type: 'replaceAll', db: { ...buildSampleData(), settings: db.settings } });
                  toast.push('Sample data loaded.');
                  navigate('home');
                }}
              >
                Load sample data
              </button>
              <button
                className="btn"
                data-variant="danger"
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Delete everything',
                    body: `All ${total} records will be permanently deleted from this browser. Download a backup first if you want one. This cannot be undone.`,
                    confirmLabel: 'Delete everything',
                    destructive: true,
                  });
                  if (!ok) return;
                  await clearDb();
                  dispatch({ type: 'replaceAll', db: { ...EMPTY_DB, settings: db.settings } });
                  toast.push('All records deleted.');
                }}
              >
                Delete everything
              </button>
            </div>
          </Panel>
        </div>
      </Section>

      <Section title="Protecting it" note="encryption at rest">
        <div className="panel-grid">
          <VaultPanel />
          <Panel title="What this does and does not cover">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              Encryption here protects the records as they sit in this browser. It is the
              right tool against someone who gets at the machine or the browser profile.
            </p>
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              It does nothing about a device that is already unlocked and in front of
              someone, and it is not a substitute for your operating system's own
              protections. On Windows, turn on BitLocker and use a login password; those
              defend everything, not only PAGE.
            </p>
            <p className="small muted">
              Backups are separate: a backup file is only encrypted if you give it a
              passphrase when you download it.
            </p>
          </Panel>
        </div>
      </Section>

      <Section title="Reminders" note="kept deliberately quiet">
        <div className="panel-grid">
          <Panel title="Browser notifications">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              At most one a day, and only for deadlines due today or already past. Nothing
              else is worth interrupting you for — a tool that pings about next week trains
              you to ignore it.
            </p>
            <label className="checkbox" style={{ marginBottom: 'var(--gap)' }}>
              <input
                type="checkbox"
                checked={db.settings.notifications}
                disabled={notifyState === 'unsupported'}
                onChange={async (event) => {
                  if (event.target.checked) {
                    const result = await requestPermission();
                    setNotifyState(result);
                    if (result !== 'granted') {
                      toast.push('The browser refused notification permission.', 'behind');
                      return;
                    }
                  }
                  update({ notifications: event.target.checked });
                }}
              />
              <span className="small">Notify me about today and overdue</span>
            </label>
            <p className="field-hint">
              {notifyState === 'unsupported'
                ? 'This browser does not support notifications.'
                : notifyState === 'denied'
                  ? 'Permission is blocked. Allow notifications for this site in your browser settings first.'
                  : `Permission: ${notifyState}.`}
            </p>
          </Panel>

          <Panel title="Calendar export">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              The better route. Export your deadlines as an <code>.ics</code> file and your
              calendar app handles the reminding, on whichever device you carry.
            </p>
            <button className="btn" onClick={() => navigate('calendar')}>Open calendar</button>
          </Panel>

          <Panel title="Email digest">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              Optional, and off unless you turn it on. Because there is no server, this sends
              when you open PAGE, at most once per interval — not on a schedule. Keys are
              yours and stay in this browser. The README has a GitHub Actions workflow if you
              want a genuinely scheduled one.
            </p>

            <label className="checkbox" style={{ marginBottom: 'var(--gap)' }}>
              <input
                type="checkbox"
                checked={db.settings.emailDigest.enabled}
                onChange={(event) =>
                  update({ emailDigest: { ...db.settings.emailDigest, enabled: event.target.checked } })
                }
              />
              <span className="small">Send a digest when I open PAGE</span>
            </label>

            {db.settings.emailDigest.enabled && (
              <>
                <TextField
                  label="Send to"
                  value={db.settings.emailDigest.toEmail}
                  placeholder="you@example.com"
                  onChange={(toEmail) => update({ emailDigest: { ...db.settings.emailDigest, toEmail } })}
                />
                <div className="field-row">
                  <TextField
                    label="EmailJS service ID"
                    value={db.settings.emailDigest.serviceId}
                    onChange={(serviceId) => update({ emailDigest: { ...db.settings.emailDigest, serviceId } })}
                  />
                  <TextField
                    label="Template ID"
                    value={db.settings.emailDigest.templateId}
                    onChange={(templateId) => update({ emailDigest: { ...db.settings.emailDigest, templateId } })}
                  />
                  <TextField
                    label="Public key"
                    value={db.settings.emailDigest.publicKey}
                    onChange={(publicKey) => update({ emailDigest: { ...db.settings.emailDigest, publicKey } })}
                  />
                </div>
                <NumberField
                  label="Minimum hours between digests"
                  value={db.settings.emailDigest.minIntervalHours}
                  min={1}
                  onChange={(hours) =>
                    update({
                      emailDigest: { ...db.settings.emailDigest, minIntervalHours: hours ?? 20 },
                    })
                  }
                />
                <div className="btn-row">
                  <button className="btn" onClick={() => setShowDigest(true)}>Preview</button>
                  <button
                    className="btn"
                    disabled={!isConfigured(db.settings.emailDigest)}
                    onClick={async () => {
                      const result = await sendDigest(db);
                      toast.push(result.message, result.ok ? 'neutral' : 'behind');
                      if (result.ok) {
                        update({
                          emailDigest: {
                            ...db.settings.emailDigest,
                            lastSentAt: new Date().toISOString(),
                          },
                        });
                      }
                    }}
                  >
                    Send a test
                  </button>
                </div>
              </>
            )}
          </Panel>
        </div>
      </Section>

      <Section title="Appearance and behaviour">
        <div className="panel-grid">
          <Panel title="Display">
            <SelectField
              label="Theme"
              value={db.settings.theme}
              options={[
                { value: 'system', label: 'Follow the system' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onChange={(theme) => update({ theme })}
            />
            <SelectField
              label="Week starts on"
              value={String(db.settings.weekStart) as '0' | '1'}
              options={[
                { value: '1', label: 'Monday' },
                { value: '0', label: 'Sunday' },
              ]}
              onChange={(value) => update({ weekStart: Number(value) as 0 | 1 })}
            />
            <NumberField
              label="Treat deadlines as near within"
              value={db.settings.horizonDays}
              min={1}
              hint="Days. Used by Home and the digest."
              onChange={(horizonDays) => update({ horizonDays: horizonDays ?? 7 })}
            />
          </Panel>

          <Panel title="About the thought of the day">
            <p className="small muted" style={{ marginBottom: 'var(--gap)' }}>
              {corpusSize()} entries, each with a source specific enough to check. One is
              shown per day and does not repeat until the rest have been through.
            </p>
            <dl className="detail-grid">
              {Object.entries(countByMode()).map(([mode, count]) => (
                <span key={mode} style={{ display: 'contents' }}>
                  <dt className="detail-key" style={{ textTransform: 'capitalize' }}>{mode}</dt>
                  <dd className="num">{count}</dd>
                </span>
              ))}
            </dl>
            <p className="field-hint" style={{ marginTop: 'var(--gap)' }}>
              The entries marked "myth" are there on purpose: they name widely repeated lines
              that their supposed authors never wrote, so the feed corrects them instead of
              passing them on.
            </p>
            {db.settings.wisdomSeen.length > 0 && (
              <button
                className="btn"
                style={{ marginTop: 'var(--u)' }}
                onClick={() => update({ wisdomSeen: [], wisdomShownOn: null, wisdomShownId: null })}
              >
                Reset the rotation
              </button>
            )}
          </Panel>
        </div>
      </Section>

      {showDigest && (
        <Modal title="Digest preview" onClose={() => setShowDigest(false)} size="wide">
          <pre
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--t-small)',
              whiteSpace: 'pre-wrap',
              margin: 0,
              color: 'var(--ink-2)',
            }}
          >
            {buildDigest(db).body}
          </pre>
        </Modal>
      )}
    </div>
  );
}
