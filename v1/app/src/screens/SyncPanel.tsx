import { useState } from 'react'
import { UI } from '../components/Icon'
import { ago, SyncIcon, syncLabel, useNow } from '../components/SyncBadge'
import { prettyDate, weekdayName } from '../lib/dates'
import { mode } from '../lib/db'
import {
  canSync, connect, connectionCode, disconnect, isBackendUrl, parseConnectionCode, syncNow, SyncError, useSyncStatus, type SyncStatus,
  type HealthStatus,
} from '../lib/sync'
import { toast } from '../lib/toast'

const GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/sync-setup.md'
const HEALTH_GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/health-setup.md'

/** How often the Orbit Health script reports in, and when the app starts to worry. */
const HEALTH_EVERY_MIN = 15
const HEALTH_STALE_MS = 6 * 60 * 60 * 1000

const HEALTH_ERRORS: Record<string, string> = {
  'health-not-linked':
    'Your Google account is not linked to Google Health. Sign in to the Google Health app on your phone with the same account, then run setupHealth() in the Orbit Health script again.',
  'health-auth':
    'The Google Health sign-in of Orbit Health was revoked or has expired. Run authorizeHealth() in the Orbit Health script, open the link and allow access, then run setupHealth().',
  'health-not-authorized': 'Orbit Health is not signed in to Google Health. Run authorizeHealth() in the Orbit Health script, then setupHealth().',
  'health-token-scope':
    'Google Health refused the sign-in because it carries other permissions too. Run authorizeHealth() in the Orbit Health script again and allow only the Google Health permissions.',
  'health-api-disabled': 'The Google Health API is switched off in your Google Cloud project (see the health setup guide).',
  'health-denied': 'Google refused the request. Check which Google Cloud project the Orbit Health script uses (see the health setup guide).',
  'health-partial': 'Some values could not be read last time; the rest is up to date. Orbit Health retries on its own.',
  'health-bad-request': 'Google Health rejected a request. The execution log of the Orbit Health script has the details.',
}
const healthError = (code: string) =>
  HEALTH_ERRORS[code] ?? `Google Health did not answer last time. Orbit Health tries again every ${HEALTH_EVERY_MIN} minutes.`

/** "Google Drive sync" card on More → Data and sync. */
export function SyncPanel() {
  if (mode === 'demo')
    return (
      <section className="card">
        <div style={{ fontWeight: 650, marginBottom: 4 }}>Google Drive sync</div>
        <p className="faint" style={{ fontSize: 13, margin: 0 }}>
          The demo never syncs. Switch to your own data to connect this device to your Drive database.
        </p>
      </section>
    )
  return canSync() ? <Connected /> : <ConnectForm />
}

function ConnectForm() {
  const [code, setCode] = useState('')
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const s = useSyncStatus()

  const parsed = code.trim() ? parseConnectionCode(code) : null
  const foreign = parsed !== null && !isBackendUrl(parsed.url)
  const fromCode = foreign ? null : parsed
  const codeInvalid = code.trim() !== '' && !fromCode
  const target = fromCode ?? (url.trim() && key.trim() ? { url, key } : null)
  const urlHint =
    !fromCode && url.trim() && !isBackendUrl(url.trim())
      ? 'This does not look like a web app URL. It should start with https://script.google.com/macros/s/ and end with /exec.'
      : null

  const go = async () => {
    if (!target) return
    setBusy(true)
    setError(null)
    try {
      const ping = await connect(target.url, target.key)
      const cloud = Object.values(ping.counts).reduce((a, b) => a + b, 0)
      toast(cloud ? 'Connected and merged with your Drive database' : 'Connected · your data is now in Drive')
      setTimeout(() => location.reload(), 900)
    } catch (e) {
      setError(e instanceof SyncError ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <div style={{ fontWeight: 650 }}>Google Drive sync</div>
        <span className="badge">Not connected</span>
      </div>
      <p className="faint" style={{ fontSize: 13, marginTop: 0 }}>
        Keeps every record in a Google Sheet (“Orbit DB”) in your Drive and shares it between your devices. Set up the backend once (
        <a href={GUIDE} target="_blank" rel="noreferrer">
          setup guide
        </a>
        ), then connect each device. Nothing is deleted on either side: the first sync merges this device with the Drive database.
      </p>

      <label className="field">
        <span>Connection code from your other device</span>
        <input
          className="input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="orbit1:…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        {codeInvalid && (
          <small className="sync-error">
            {foreign
              ? 'This code points to a server that is not Google Apps Script. Orbit will not send your data there.'
              : 'That is not a valid Orbit connection code.'}
          </small>
        )}
      </label>

      {!fromCode && (
        <>
          <div className="faint" style={{ fontSize: 12.5, margin: '-4px 0 10px' }}>
            or, on your first device, enter the backend details:
          </div>
          <label className="field">
            <span>Web app URL</span>
            <input
              className="input"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/…/exec"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            {urlHint && <small className="faint">{urlHint}</small>}
          </label>
          <label className="field">
            <span>Key (from setup() in the Apps Script editor)</span>
            <div className="row" style={{ gap: 6 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                type={showKey ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <button type="button" className="btn ghost sm" onClick={() => setShowKey((v) => !v)}>
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>
        </>
      )}

      {error && <p className="sync-error">{error}</p>}
      {busy && s.progress && <p className="faint" style={{ fontSize: 13 }}>{s.progress}</p>}
      <button className="btn primary" disabled={!target || busy} onClick={go}>
        {busy ? <UI.RefreshCw size={16} className="spin" /> : <UI.Cloud size={16} />} {busy ? 'Connecting…' : 'Connect this device'}
      </button>
    </section>
  )
}

function Connected() {
  const s = useSyncStatus()
  const now = useNow()
  const [confirm, setConfirm] = useState(false)
  const [shownCode, setShownCode] = useState<string | null>(null)

  const copyCode = async () => {
    const c = connectionCode()
    if (!c) return
    try {
      await navigator.clipboard.writeText(c)
      toast('Connection code copied')
    } catch {
      setShownCode(c)
    }
  }

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontWeight: 650 }}>Google Drive sync</div>
        <span className="badge sync-on">Connected</span>
      </div>
      <div className={`sync-status ${s.phase}`}>
        <SyncIcon s={s} size={18} />
        <div>
          <div style={{ fontWeight: 600 }}>{syncLabel(s, now)}</div>
          <div className="faint" style={{ fontSize: 12.5 }}>
            {s.phase === 'error' || s.phase === 'offline' ? s.error : `Last full sync ${ago(s.lastSyncAt, now)} · syncs on open, after changes and every 5 minutes`}
          </div>
        </div>
      </div>

      <div className="row wrap" style={{ marginTop: 12 }}>
        <button className="btn primary" disabled={s.phase === 'syncing'} onClick={() => void syncNow()}>
          <UI.RefreshCw size={16} className={s.phase === 'syncing' ? 'spin' : ''} /> Sync now
        </button>
        {s.sheetUrl && (
          <a className="btn" href={s.sheetUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            Open Orbit DB
          </a>
        )}
      </div>
      {waitText(s.waitingForBackend) && (
        <p className="sync-error" style={{ color: 'var(--text-2)' }}>
          {waitText(s.waitingForBackend)} on this device: the Orbit backend is older than this app and cannot store {waitOne(s.waitingForBackend) ? 'it' : 'them'} yet.
          Update the backend (sync setup guide, “Frissítés”); {waitOne(s.waitingForBackend) ? 'it uploads' : 'they upload'} on the next sync.
        </p>
      )}

      <HealthSection health={s.health} />

      <div className="sync-sub">
        <div style={{ fontWeight: 600, fontSize: 14 }}>Add another device</div>
        <p className="faint" style={{ fontSize: 13, margin: '2px 0 8px' }}>
          Copy the code and get it to your other device privately (for example through your password manager). It opens your Orbit
          data, though not your Google account, so never share it. Paste it under More → Data and sync; on iPhone, inside the
          installed Orbit app, not in the browser. If a code ever leaks, run rotateKey() in the Apps Script editor.
        </p>
        <button className="btn" onClick={copyCode}>
          Copy connection code
        </button>
        {shownCode && (
          <input className="input" readOnly value={shownCode} onFocus={(e) => e.target.select()} style={{ marginTop: 8 }} autoFocus />
        )}
      </div>

      <div className="sync-sub">
        {!confirm ? (
          <button className="btn ghost danger" onClick={() => setConfirm(true)}>
            Disconnect this device
          </button>
        ) : (
          <>
            <p style={{ fontSize: 13, margin: '0 0 8px' }}>
              This device stops syncing. Its data stays here and the Drive database is not touched.
              {s.pending > 0 && ` ${s.pending} change${s.pending === 1 ? ' is' : 's are'} not uploaded yet and would stay only on this device.`}
            </p>
            <div className="row">
              <button className="btn danger" onClick={disconnect}>
                Disconnect
              </button>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

/** Google Health (Fitbit Air) import status, as the Orbit Health script last reported it to the backend. */
function HealthSection({ health }: { health?: HealthStatus }) {
  const now = useNow()
  const on = health?.enabled === true
  const heard = health?.lastOk ?? null
  const stale = on && (heard === null || now - heard > HEALTH_STALE_MS)
  return (
    <div className="sync-sub">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>Sleep and health (Google Health)</div>
        <span className={`badge${on ? ' sync-on' : ''}`}>{on ? 'On' : 'Not set up'}</span>
      </div>
      {!on ? (
        <p className="faint" style={{ fontSize: 13, margin: '2px 0 0' }}>
          Sleep, heart rate and steps from your Fitbit Air. A small script in your own Google account (Orbit Health) reads them from
          Google Health with read-only access and hands them to your backend; this app never sees a Google password or token.
          One-time setup:{' '}
          <a href={HEALTH_GUIDE} target="_blank" rel="noreferrer">
            health setup guide
          </a>
          .
        </p>
      ) : (
        <>
          <p className="faint" style={{ fontSize: 13, margin: '2px 0 0' }}>
            {health.latest ? `Latest night: ${weekdayName(health.latest, true)} ${prettyDate(health.latest)}` : 'No nights imported yet'}
            {heard ? ` · updated ${ago(heard, now)}` : ''} · checks every {HEALTH_EVERY_MIN} minutes
          </p>
          {health.error ? (
            <p className={health.error === 'health-partial' ? 'faint' : 'sync-error'} style={{ fontSize: 13, margin: '6px 0 0' }}>
              {healthError(health.error)}
            </p>
          ) : (
            stale && (
              <p className="sync-error" style={{ fontSize: 13, margin: '6px 0 0' }}>
                No news from Orbit Health for more than 6 hours. Open the Orbit Health script in Apps Script and look at Executions;
                running setupHealth() again usually fixes it (
                <a href={HEALTH_GUIDE} target="_blank" rel="noreferrer">
                  guide
                </a>
                ).
              </p>
            )
          )}
        </>
      )}
    </div>
  )
}

/** "2 goal changes and 1 journal entry wait" for the tables waiting on a backend update, or '' */
function waitText(w: SyncStatus['waitingForBackend']): string {
  const parts: string[] = []
  if (w?.goals) parts.push(`${w.goals} goal change${w.goals === 1 ? '' : 's'}`)
  if (w?.journal) parts.push(`${w.journal} journal ${w.journal === 1 ? 'entry' : 'entries'}`)
  if (!parts.length) return ''
  return `${parts.join(' and ')} ${waitOne(w) ? 'waits' : 'wait'}`
}

const waitOne = (w: SyncStatus['waitingForBackend']) => (w?.goals ?? 0) + (w?.journal ?? 0) === 1
