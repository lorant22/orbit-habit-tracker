import { useState } from 'react'
import { UI } from '../components/Icon'
import { ago, SyncIcon, syncLabel, useNow } from '../components/SyncBadge'
import { prettyDate, weekdayName } from '../lib/dates'
import { mode } from '../lib/db'
import {
  canSync, connect, connectionCode, disconnect, getConnection, isBackendUrl, parseConnectionCode, screenKey, syncNow, SyncError, useSyncStatus,
  type HealthStatus, type NotionStatus, type SyncStatus,
} from '../lib/sync'
import { toast } from '../lib/toast'

const GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/sync-setup.md'
const HEALTH_GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/health-setup.md'

const SCREEN_GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/screen-setup.md'
/** the shortcut runs every night; after this long without a report something is off */
const SCREEN_STALE_MS = 48 * 60 * 60 * 1000

const NOTION_GUIDE = 'https://github.com/lorant22/orbit-habit-tracker/blob/main/v1/docs/notion-setup.md'
const NOTION_STALE_MS = 6 * 60 * 60 * 1000
const NOTION_ERRORS: Record<string, string> = {
  'notion-auth': 'Notion does not accept the token of Orbit Notion any more. Put a new one into the script (see the Notion guide).',
  'notion-denied': 'The Notion connection may not read, insert or update content. Allow all three in its settings.',
  'notion-not-found': 'The task list is no longer shared with the Notion connection. Share it again.',
  'notion-no-tasks': 'The task list is no longer shared with the Notion connection, or lost its checkbox or date. Check it in Notion.',
  'notion-many-tasks': 'Several shared Notion databases look like a task list. The Notion guide says how to pick one.',
  'notion-many-gone': 'More than half of the tasks seem to be gone from Notion, so nothing was changed here. Check the database in Notion.',
  'notion-partial': 'Some changes could not be written last time; the rest is in step. Orbit Notion tries them again on its own.',
}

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
      <ScreenSection s={s} />
      <NotionSection todos={s.todos} old={(s.backendVersion ?? 1) < 5} />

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

/** The to-dos in Notion, as the Orbit Notion script last reported to the backend. */
function NotionSection({ todos, old }: { todos?: NotionStatus; old: boolean }) {
  const now = useNow()
  const on = todos?.enabled === true
  const heard = todos?.lastOk ?? null
  const stale = on && (heard === null || now - heard > NOTION_STALE_MS)
  const guide = (
    <a href={NOTION_GUIDE} target="_blank" rel="noreferrer">
      Notion guide
    </a>
  )
  return (
    <div className="sync-sub">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>To-dos in Notion</div>
        <span className={`badge${on ? ' sync-on' : ''}`}>{on ? 'On' : 'Not set up'}</span>
      </div>
      <p className="faint" style={{ fontSize: 13, margin: '2px 0 0' }}>
        {on ? (
          <>
            {heard ? `In step ${ago(heard, now)}` : 'Not in step yet'} · compares both lists every 5 minutes · nothing is ever deleted in Notion
          </>
        ) : (
          <>
            Keeps your to-dos and your Notion task list the same, both ways. A small script in your own Google account (Orbit Notion)
            holds the Notion token; this app and the backend never see it. Steps: {guide}.
            {old && ' It needs a newer Orbit backend first.'}
          </>
        )}
      </p>
      {on && todos.error ? (
        <p className={todos.error === 'notion-partial' ? 'faint' : 'sync-error'} style={{ fontSize: 13, margin: '6px 0 0' }}>
          {NOTION_ERRORS[todos.error] ?? 'Notion did not answer last time. Orbit Notion tries again every 5 minutes.'}
        </p>
      ) : (
        stale && (
          <p className="sync-error" style={{ fontSize: 13, margin: '6px 0 0' }}>
            No news from Orbit Notion for more than 6 hours. Open the script in Apps Script and look at Executions; running setupNotion()
            again usually fixes it ({guide}).
          </p>
        )
      )}
    </div>
  )
}

/** iPhone screen time: the shortcut's address and key, and what the backend last received from it. */
function ScreenSection({ s }: { s: SyncStatus }) {
  const now = useNow()
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ask, setAsk] = useState<'new' | 'off' | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const st = s.screen
  const on = st?.enabled === true
  const old = (s.backendVersion ?? 1) < 4
  const heard = st?.lastRun ?? null
  const guide = (
    <a href={SCREEN_GUIDE} target="_blank" rel="noreferrer">
      screen time guide
    </a>
  )

  const run = async (action: 'get' | 'new' | 'off') => {
    setBusy(true)
    setError(null)
    setAsk(null)
    setShown(null)
    try {
      setKey(await screenKey(action))
      if (action === 'new') toast('New key made · put it into the shortcut')
      if (action === 'off') toast('Screen time is off · the days received so far stay')
    } catch (e) {
      setError(e instanceof SyncError ? e.message : String(e))
    }
    setBusy(false)
  }
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`${what} copied`)
    } catch {
      setShown(text)
    }
  }

  return (
    <div className="sync-sub">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>iPhone screen time</div>
        <span className={`badge${on && heard ? ' sync-on' : ''}`}>{!on ? 'Not set up' : heard ? 'On' : 'Waiting for the phone'}</span>
      </div>
      <p className="faint" style={{ fontSize: 13, margin: '2px 0 0' }}>
        {on && heard ? (
          <>
            {st.latest ? `Latest day: ${weekdayName(st.latest, true)} ${prettyDate(st.latest)}` : 'No day received yet'} · last report {ago(heard, now)} ·{' '}
            <a href="#/stats/health/screen">see it under Stats → Health</a>
          </>
        ) : on ? (
          <>The key is ready. Finish the shortcut on your iPhone ({guide}) and run it once.</>
        ) : (
          <>
            A shortcut on your iPhone sends the minutes per app every night. It gets a key of its own that can only add screen time and
            read nothing. Website names are never stored. Steps: {guide}.
          </>
        )}
      </p>
      {on && heard !== null && (st.skipped ?? 0) > 0 && (
        <p className="sync-error" style={{ fontSize: 13, margin: '6px 0 0' }}>
          {st.skipped} line{st.skipped === 1 ? '' : 's'} of the last report could not be read. Compare the shortcut with the {guide}.
        </p>
      )}
      {on && heard !== null && now - heard > SCREEN_STALE_MS && (
        <p className="sync-error" style={{ fontSize: 13, margin: '6px 0 0' }}>
          No report for more than two days. Run the shortcut by hand once and check its automation in the Shortcuts app; the missing days
          come along.
        </p>
      )}

      {old && !on ? (
        <p className="faint" style={{ fontSize: 13, margin: '6px 0 0' }}>
          This needs a newer Orbit backend. Update it first (sync setup guide, “Frissítés”).
        </p>
      ) : key ? (
        <div style={{ marginTop: 6 }}>
          <div className="key-row">
            <span className="grow">
              <b>Address</b> <span className="faint">for “Get Contents of URL”</span>
            </span>
            <button className="btn sm" onClick={() => void copy(getConnection()?.url ?? '', 'Address')}>
              Copy
            </button>
          </div>
          <div className="key-row">
            <span className="grow">
              <b>Screen time key</b> <span className="faint">for the “key” field</span>
            </span>
            <button className="btn sm" onClick={() => void copy(key, 'Screen time key')}>
              Copy
            </button>
          </div>
          {shown && <input className="input" readOnly value={shown} onFocus={(e) => e.target.select()} style={{ marginTop: 8 }} autoFocus aria-label="Copy this" />}
          <p className="faint" style={{ fontSize: 13, margin: '8px 0' }}>
            Both go into the shortcut, so do not share the shortcut with anyone.
          </p>
          <button className="btn ghost sm" onClick={() => setKey(null)}>
            Hide
          </button>
        </div>
      ) : (
        <div className="row wrap" style={{ marginTop: 10 }}>
          <button className="btn sm" disabled={busy} onClick={() => void run('get')}>
            {busy && <UI.RefreshCw size={14} className="spin" />} {on ? 'Show address and key' : 'Set up'}
          </button>
          {on && (
            <>
              <button className="btn ghost sm" disabled={busy} onClick={() => setAsk('new')}>
                New key
              </button>
              <button className="btn ghost sm danger" disabled={busy} onClick={() => setAsk('off')}>
                Turn off
              </button>
            </>
          )}
        </div>
      )}
      {ask && !key && (
        <div style={{ marginTop: 10 }}>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>
            {ask === 'new'
              ? 'The current key stops working at once. The shortcut needs the new one before it can send again.'
              : 'The shortcut’s key stops working. The days received so far stay in Orbit.'}
          </p>
          <div className="row">
            <button className={`btn sm${ask === 'off' ? ' danger' : ''}`} onClick={() => void run(ask)}>
              {ask === 'new' ? 'Make a new key' : 'Turn off'}
            </button>
            <button className="btn ghost sm" onClick={() => setAsk(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <p className="sync-error" style={{ fontSize: 13, margin: '8px 0 0' }}>{error}</p>}
    </div>
  )
}

/** "2 goal changes and 1 journal entry wait" for the tables waiting on a backend update, or '' */
function waitText(w: SyncStatus['waitingForBackend']): string {
  const parts: string[] = []
  if (w?.goals) parts.push(`${w.goals} goal change${w.goals === 1 ? '' : 's'}`)
  if (w?.journal) parts.push(`${w.journal} journal ${w.journal === 1 ? 'entry' : 'entries'}`)
  if (w?.todos) parts.push(`${w.todos} to-do${w.todos === 1 ? '' : 's'}`)
  if (!parts.length) return ''
  return `${parts.join(' and ')} ${waitOne(w) ? 'waits' : 'wait'}`
}

const waitOne = (w: SyncStatus['waitingForBackend']) => (w?.goals ?? 0) + (w?.journal ?? 0) + (w?.todos ?? 0) === 1
