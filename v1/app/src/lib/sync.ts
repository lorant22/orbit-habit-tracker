import { liveQuery, type Table } from 'dexie'
import { useSyncExternalStore } from 'react'
import { db, mode, SYNC_TABLES, type SyncTable } from './db'
import { mergeTodo, sameTodo } from './todomerge'
import type { Todo } from './types'

// Drive sync (milestone 5). The app stays local-first: every change is written to IndexedDB with
// dirty = 1, and this engine pushes dirty records to the Apps Script backend (Google Sheet "Orbit DB")
// and pulls whatever other devices changed. Conflicts: last write wins per record (updatedAt); to-dos are
// merged field by field, because Notion changes them too (todomerge.ts).
// Connection details live per device in localStorage 'orbit.sync'; demo mode never syncs.

const STORE = 'orbit.sync'
const PUSH_BATCH = 500
const PULL_LIMIT = 2000
const DEBOUNCE_MS = 4000
const INTERVAL_MS = 5 * 60 * 1000
const MIN_GAP_MS = 20 * 1000
/** backend versions this build understands */
const BACKEND_VERSION = 5
/**
 * The first backend version that stores each table. An older backend ignores a table it does not know
 * without saying so, so such rows stay dirty on this device until the backend is updated.
 */
const TABLE_SINCE: Partial<Record<SyncTable, number>> = { goals: 2, journal: 3, screen: 4, todos: 5 }
const supported = (t: SyncTable, version: number) => version >= (TABLE_SINCE[t] ?? 1)

interface Stored {
  url: string
  key: string
  lastRev: number
  lastSyncAt: number | null
  sheetUrl?: string
  health?: HealthStatus
  screen?: ScreenStatus
  todos?: NotionStatus
  /** the backend version of the last answer (missing: an older build saved this, treat as 1) */
  version?: number
}

/**
 * Google Health import as the backend reports it (milestone 6): switches, times and short codes only.
 * The separate Orbit Health script reports in every 15 minutes; lastRun is its last report, lastOk its
 * last successful read.
 */
export interface HealthStatus {
  enabled: boolean
  lastRun: number | null
  lastOk: number | null
  error: string | null
  /** wake-up date of the newest imported night */
  latest: string | null
}

/** iPhone screen time as the backend reports it (milestone 12): times and counts only. */
export interface ScreenStatus {
  /** the shortcut's key exists */
  enabled: boolean
  /** when the shortcut last sent something */
  lastRun: number | null
  /** newest day received */
  latest: string | null
  /** days in the last report, and lines of it the backend could not read */
  days: number | null
  skipped: number | null
}

/** The Notion sync of the to-dos as the backend reports it (milestone 14): a switch, times and a short code. */
export interface NotionStatus {
  enabled: boolean
  lastRun: number | null
  lastOk: number | null
  error: string | null
}

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncStatus {
  phase: SyncPhase
  /** records changed on this device and not yet in the Drive database */
  pending: number
  lastSyncAt: number | null
  error?: string
  progress?: string
  sheetUrl?: string
  health?: HealthStatus
  screen?: ScreenStatus
  todos?: NotionStatus
  /** the backend version of the last answer */
  backendVersion?: number
  /** changes waiting for a backend update, per table (tables the connected backend does not store yet) */
  waitingForBackend?: Partial<Record<SyncTable, number>>
}

type Rec = Record<string, unknown> & { updatedAt: number; dirty?: 0 | 1 }

interface SyncResponse {
  ok: true
  version: number
  accepted: number
  rejected: Partial<Record<SyncTable, Rec[]>>
  changes: Partial<Record<SyncTable, Rec[]>>
  more: boolean
  rev: number
  health?: unknown
  screen?: unknown
  todos?: unknown
}

export interface PingResponse {
  ok: true
  version: number
  rev: number
  sheetUrl: string
  counts: Record<SyncTable, number>
  health?: unknown
  screen?: unknown
  todos?: unknown
}

export class SyncError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

// ---------------------------------------------------------------- input checks (defence in depth)

/**
 * The only backend this app talks to is a Google Apps Script web app (plus a local dev backend in dev
 * builds). A connection code or URL pointing anywhere else is refused, so a forged code cannot make the
 * app send your data or key to a stranger's server.
 */
const PROD_URL = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/[A-Za-z0-9_-]{20,}\/exec$/
const DEV_URL = /^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}\/?$/
export const isBackendUrl = (url: string) => PROD_URL.test(url) || (import.meta.env.DEV && DEV_URL.test(url))
const KEY_RE = /^[A-Za-z0-9_-]{16,128}$/
export const isBackendKey = (key: string) => KEY_RE.test(key)
/** "Open Orbit DB" only ever links to a Google Sheets URL. */
const SHEET_URL = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_\-/?=&#.]*)?$/
const safeSheetUrl = (u: unknown) => (typeof u === 'string' && SHEET_URL.test(u) ? u : undefined)

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const HEALTH_NUM = [
  'sleepMin', 'deepMin', 'remMin', 'lightMin', 'awakeMin', 'sleepStart', 'sleepEnd', 'efficiency', 'napMin',
  'restingHr', 'hrv', 'steps', 'spo2', 'weightKg', 'breathRate', 'skinTempDelta',
]
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** The backend's health status, or undefined if it is missing or malformed. */
function cleanHealth(h: unknown): HealthStatus | undefined {
  if (!h || typeof h !== 'object') return undefined
  const o = h as Record<string, unknown>
  const time = (v: unknown) => (isNum(v) ? (v as number) : null)
  return {
    enabled: o.enabled === true,
    lastRun: time(o.lastRun),
    lastOk: time(o.lastOk),
    error: typeof o.error === 'string' && /^[a-z-]{1,40}$/.test(o.error) ? o.error : null,
    latest: typeof o.latest === 'string' && DATE_RE.test(o.latest) ? o.latest : null,
  }
}
/** The backend's screen time status, or undefined if it is missing (backend 3 or older) or malformed. */
function cleanScreen(h: unknown): ScreenStatus | undefined {
  if (!h || typeof h !== 'object') return undefined
  const o = h as Record<string, unknown>
  const num = (v: unknown) => (isNum(v) ? (v as number) : null)
  return {
    enabled: o.enabled === true,
    lastRun: num(o.lastRun),
    latest: typeof o.latest === 'string' && DATE_RE.test(o.latest) ? o.latest : null,
    days: num(o.days),
    skipped: num(o.skipped),
  }
}

/** The backend's status of the Notion sync, or undefined if it is missing (backend 4 or older) or malformed. */
function cleanNotion(h: unknown): NotionStatus | undefined {
  const c = cleanHealth(h)
  return c && { enabled: c.enabled, lastRun: c.lastRun, lastOk: c.lastOk, error: c.error }
}

function isTodo(o: Record<string, unknown>) {
  const text = (k: string) => o[k] === undefined || typeof o[k] === 'string'
  return (
    typeof o.title === 'string' && typeof o.done === 'boolean' && !!o.at && typeof o.at === 'object' && !Array.isArray(o.at) && isNum(o.createdAt) &&
    ['due', 'doneAt'].every((k) => o[k] === undefined || (typeof o[k] === 'string' && DATE_RE.test(o[k] as string))) &&
    (o.time === undefined || (typeof o.time === 'string' && /^\d{2}:\d{2}$/.test(o.time))) &&
    ['area', 'who', 'projectId', 'parentId', 'note', 'url', 'notionId'].every(text) &&
    (o.effort === undefined || isNum(o.effort)) && (o.syncedAt === undefined || isNum(o.syncedAt))
  )
}

const isAppUse = (a: unknown) => !!a && typeof a === 'object' && typeof (a as { name?: unknown }).name === 'string' && isNum((a as { min?: unknown }).min)

function isCounter(c: unknown) {
  if (!c || typeof c !== 'object') return false
  const o = c as Record<string, unknown>
  const day = (v: unknown) => typeof v === 'string' && DATE_RE.test(v)
  return day(o.date) && (o.kind === 'since' || o.kind === 'until' || (o.kind === 'between' && day(o.end))) && (o.repeat === undefined || o.repeat === 'month' || o.repeat === 'year')
}

/** Shape check for records coming from the server; anything odd is ignored instead of stored. */
function validRemote(t: SyncTable, r: unknown): r is Rec {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false
  const o = r as Record<string, unknown>
  if (typeof o.updatedAt !== 'number' || !Number.isFinite(o.updatedAt)) return false
  if (t === 'health')
    return typeof o.date === 'string' && DATE_RE.test(o.date) && HEALTH_NUM.every((k) => o[k] === undefined || isNum(o[k]))
  if (t === 'screen')
    return (
      typeof o.date === 'string' && DATE_RE.test(o.date) && isNum(o.totalMin) && (o.webMin === undefined || isNum(o.webMin)) &&
      Array.isArray(o.apps) && o.apps.every(isAppUse)
    )
  if (typeof o.id !== 'string' || !ID_RE.test(o.id)) return false
  if (t === 'entries') return typeof o.trackerId === 'string' && typeof o.date === 'string' && DATE_RE.test(o.date)
  if (t === 'areas') return typeof o.name === 'string'
  if (t === 'trackers') return typeof o.name === 'string' && (o.counter === undefined || isCounter(o.counter))
  if (t === 'goals') return typeof o.title === 'string'
  if (t === 'todos') return isTodo(o)
  if (t === 'journal')
    return (
      typeof o.date === 'string' && DATE_RE.test(o.date) && typeof o.text === 'string' &&
      ['thoughts', 'feelings', 'plans'].every((k) => o[k] === undefined || typeof o[k] === 'string')
    )
  return true
}

// ---------------------------------------------------------------- stored connection

function load(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Stored | null
    return s?.url && s.key ? s : null
  } catch {
    return null
  }
}

function save(s: Stored | null) {
  if (s) localStorage.setItem(STORE, JSON.stringify(s))
  else localStorage.removeItem(STORE)
}

export function getConnection(): { url: string; key: string } | null {
  const s = load()
  return s ? { url: s.url, key: s.key } : null
}

export const canSync = () => mode !== 'demo' && load() !== null

// ---------------------------------------------------------------- status store

let status: SyncStatus = {
  phase: canSync() ? 'idle' : 'off',
  pending: 0,
  lastSyncAt: load()?.lastSyncAt ?? null,
  sheetUrl: safeSheetUrl(load()?.sheetUrl),
  health: cleanHealth(load()?.health),
  screen: cleanScreen(load()?.screen),
  todos: cleanNotion(load()?.todos),
  backendVersion: load()?.version,
}
const listeners = new Set<() => void>()

function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p }
  listeners.forEach((l) => l())
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => status,
  )
}

// ---------------------------------------------------------------- transport

const FRIENDLY: Record<string, string> = {
  unauthorized: 'The backend rejected the key. Check it, or run showKey() in the Apps Script editor to see it again.',
  'not-set-up': 'The backend is deployed, but setup() has not been run yet. Run it once in the Apps Script editor.',
  busy: 'The backend is busy with another device. Trying again shortly.',
  'bad-request': 'The backend could not read the request.',
  'unknown-op': 'The Orbit backend is older than this app and does not know this yet. Update it first (sync setup guide, “Frissítés”).',
}

async function call<T>(conn: { url: string; key: string }, body: Record<string, unknown>, timeoutMs = 60000): Promise<T> {
  if (!isBackendUrl(conn.url))
    throw new SyncError('bad-url', 'This is not an Orbit backend address. It must look like https://script.google.com/macros/s/…/exec.')
  if (!isBackendKey(conn.key)) throw new SyncError('bad-key', 'The key does not look right. Copy it again from the Apps Script log.')
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  let res: Response
  try {
    // text/plain keeps this a "simple" request: Apps Script web apps cannot answer a CORS preflight
    res = await fetch(conn.url, {
      method: 'POST',
      body: JSON.stringify({ ...body, key: conn.key }),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctl.signal,
    })
  } catch {
    if (!navigator.onLine) throw new SyncError('offline', 'You are offline. Changes are kept on this device and sync when you are back online.')
    throw new SyncError(
      'network',
      'Could not reach the backend. Check the web app URL (it ends with /exec) and that the deployment allows access for "Anyone".',
    )
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new SyncError('http', `The backend answered with HTTP ${res.status}.`)
  let data: { ok: boolean; error?: string; version?: number }
  try {
    data = JSON.parse(await res.text())
  } catch {
    throw new SyncError('bad-response', 'The URL did not answer like the Orbit backend. Check that it is the web app URL ending with /exec.')
  }
  if (!data.ok) throw new SyncError(data.error ?? 'error', FRIENDLY[data.error ?? ''] ?? `Backend error: ${data.error}`)
  if ((data.version ?? 0) > BACKEND_VERSION) throw new SyncError('version', 'The backend is newer than this app. Reload Orbit to update it.')
  return data as T
}

// ---------------------------------------------------------------- applying results

const keyOf = (t: SyncTable) => (t === 'health' || t === 'screen' ? 'date' : 'id')
const table = (t: SyncTable) => db.table(t) as Table<Rec, string>

/** Incoming copy wins unless this device has a newer unsent change. */
const takeRemote = (cur: Rec | undefined, r: Rec) => !cur || !cur.dirty || r.updatedAt >= cur.updatedAt

/** What to store for an incoming to-do: the server's copy, with the edits this device has not sent yet. */
export function takeTodo(cur: Rec | undefined, r: Rec): Rec {
  if (!cur?.dirty) return { ...r, dirty: 0 }
  const m = mergeTodo(cur as unknown as Todo, r as unknown as Todo)
  return sameTodo(m, r as unknown as Todo) ? { ...r, dirty: 0 } : ({ ...m, dirty: 1 } as unknown as Rec)
}

const listOf = (o: unknown, t: SyncTable): unknown[] => {
  const v = o && typeof o === 'object' ? (o as Record<string, unknown>)[t] : undefined
  return Array.isArray(v) ? v : []
}

async function apply(push: Partial<Record<SyncTable, Rec[]>>, res: SyncResponse) {
  await db.transaction('rw', SYNC_TABLES.map(table), async () => {
    for (const t of SYNC_TABLES) {
      const k = keyOf(t)
      const tb = table(t)
      const rejected = listOf(res.rejected, t).filter((r) => validRemote(t, r))
      const rejectedKeys = new Set(rejected.map((r) => r[k]))
      const sent = (push[t] ?? []).filter((r) => !rejectedKeys.has(r[k]))
      // accepted: clear the flag, unless the record changed again while we were talking to the server
      if (sent.length) {
        const curs = await tb.bulkGet(sent.map((r) => r[k] as string))
        const clean = curs.filter((c, i): c is Rec => !!c && c.dirty === 1 && c.updatedAt === sent[i].updatedAt)
        if (clean.length) await tb.bulkPut(clean.map((c) => ({ ...c, dirty: 0 })))
      }
      const incoming = [...rejected, ...listOf(res.changes, t).filter((r) => validRemote(t, r))]
      if (incoming.length) {
        const curs = await tb.bulkGet(incoming.map((r) => r[k] as string))
        if (t === 'todos') {
          await tb.bulkPut(incoming.map((r, i) => takeTodo(curs[i], r)))
          continue
        }
        const take = incoming.filter((r, i) => takeRemote(curs[i], r))
        if (take.length) await tb.bulkPut(take.map((r) => ({ ...r, dirty: 0 })))
      }
    }
  })
}

async function dirtyCount(): Promise<number> {
  const counts = await Promise.all(SYNC_TABLES.map((t) => table(t).where('dirty').equals(1).count()))
  return counts.reduce((a, b) => a + b, 0)
}

/** Dirty rows in tables the backend of this version does not store yet, per table (only tables that have some). */
async function waiting(version: number): Promise<Partial<Record<SyncTable, number>>> {
  const out: Partial<Record<SyncTable, number>> = {}
  for (const t of SYNC_TABLES.filter((x) => !supported(x, version))) {
    const n = await table(t).where('dirty').equals(1).count()
    if (n) out[t] = n
  }
  return out
}

const sumOf = (w: Partial<Record<SyncTable, number>>) => Object.values(w).reduce((a, b) => a + (b ?? 0), 0)

async function runSync(conn: Stored) {
  let since = conn.lastRev
  let version = conn.version ?? 1
  let pushed = 0
  let pulled = 0
  let health: HealthStatus | undefined
  let screen: ScreenStatus | undefined
  let todos: NotionStatus | undefined
  const total = await dirtyCount()
  for (let round = 0; round < 500; round++) {
    const push: Partial<Record<SyncTable, Rec[]>> = {}
    let budget = PUSH_BATCH
    for (const t of SYNC_TABLES) {
      if (budget <= 0) break
      if (!supported(t, version)) continue
      const rows = await table(t).where('dirty').equals(1).limit(budget).toArray()
      if (rows.length) {
        push[t] = rows.map(({ dirty: _dirty, ...r }) => r as Rec)
        budget -= rows.length
      }
    }
    const sending = PUSH_BATCH - budget
    const res = await call<SyncResponse>(conn, { op: 'sync', since, push, limit: PULL_LIMIT })
    if (typeof res.rev !== 'number' || !Number.isFinite(res.rev) || res.rev < 0)
      throw new SyncError('bad-response', 'The backend sent an unexpected answer.')
    await apply(push, res)
    health = cleanHealth(res.health) ?? health
    screen = cleanScreen(res.screen) ?? screen
    todos = cleanNotion(res.todos) ?? todos
    since = res.rev
    const before = version
    version = typeof res.version === 'number' && Number.isFinite(res.version) ? res.version : 1
    save({ ...conn, lastRev: since, version })
    // the backend was just updated: send the rows that had to wait for it in another round
    const unlocked = version > before && sumOf(await waiting(before)) > sumOf(await waiting(version))
    pushed += sending
    pulled += SYNC_TABLES.reduce((n, t) => n + listOf(res.changes, t).length, 0)
    if (total > PUSH_BATCH || pulled > PULL_LIMIT)
      setStatus({ progress: `Uploaded ${Math.min(pushed, total).toLocaleString()} of ${total.toLocaleString()} · downloaded ${pulled.toLocaleString()}` })
    // another round only while the server has more for us, this push was a full batch, or rows were unlocked
    if (!res.more && sending < PUSH_BATCH && !unlocked) break
  }
  return { pushed, pulled, health, screen, todos, version, waiting: await waiting(version) }
}

// ---------------------------------------------------------------- scheduling

let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

function schedule(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), ms)
}

/** Push and pull now. Safe to call any time; overlapping calls are merged. */
export function syncNow(): Promise<void> {
  const conn = load()
  if (!conn || mode === 'demo') return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  clearTimeout(timer)
  running = (async () => {
    setStatus({ phase: 'syncing', progress: undefined })
    try {
      const { health, screen, todos, version, waiting: wait } = await runSync(conn)
      const at = Date.now()
      save({ ...(load() ?? conn), lastSyncAt: at, health, screen, todos })
      setStatus({ phase: 'idle', error: undefined, progress: undefined, lastSyncAt: at, health, screen, todos, backendVersion: version, waitingForBackend: wait })
    } catch (e) {
      const err = e instanceof SyncError ? e : new SyncError('error', String(e))
      const offline = err.code === 'offline' || err.code === 'network'
      setStatus({ phase: offline ? 'offline' : 'error', error: err.message, progress: undefined })
      if (err.code === 'busy') schedule(15000)
      else if (offline) schedule(60000)
    } finally {
      running = null
      if (again) {
        again = false
        schedule(1000)
      }
    }
  })()
  return running
}

let started = false

/** Starts background sync (app start). No-op in demo mode or when this device is not connected. */
export function startSync() {
  if (started || !canSync()) return
  started = true
  liveQuery(dirtyCount).subscribe({
    next: (n) => {
      setStatus({ pending: n })
      if (n > 0 && !running) schedule(DEBOUNCE_MS)
    },
  })
  const kick = () => {
    if (document.visibilityState !== 'visible') return
    if (status.lastSyncAt && Date.now() - status.lastSyncAt < MIN_GAP_MS && status.phase === 'idle') return
    void syncNow()
  }
  document.addEventListener('visibilitychange', kick)
  window.addEventListener('online', () => void syncNow())
  setInterval(kick, INTERVAL_MS)
  setTimeout(() => void syncNow(), 1500)
}

// ---------------------------------------------------------------- connect / disconnect

export async function testConnection(url: string, key: string): Promise<PingResponse> {
  return call<PingResponse>({ url: url.trim(), key: key.trim() }, { op: 'ping' }, 30000)
}

/**
 * Connects this device: checks the backend, marks every local record for upload and runs the first
 * sync (both sides merge; nothing is deleted). The page reloads afterwards in Drive mode.
 */
export async function connect(url: string, key: string): Promise<PingResponse> {
  const conn = { url: url.trim(), key: key.trim() }
  const ping = await testConnection(conn.url, conn.key)
  const sheetUrl = safeSheetUrl(ping.sheetUrl)
  save({ ...conn, lastRev: 0, lastSyncAt: null, sheetUrl, health: cleanHealth(ping.health), screen: cleanScreen(ping.screen), todos: cleanNotion(ping.todos), version: ping.version })
  await db.transaction('rw', SYNC_TABLES.map(table), async () => {
    for (const t of SYNC_TABLES) await table(t).toCollection().modify({ dirty: 1 })
  })
  setStatus({ sheetUrl })
  await syncNow()
  if (status.phase !== 'idle') {
    const msg = status.error ?? 'The first sync did not finish.'
    save(null)
    throw new SyncError('first-sync', msg)
  }
  localStorage.setItem('orbit.mode', 'drive')
  return ping
}

/** Stops syncing on this device. Local data stays; the Drive database is not touched. */
export function disconnect() {
  save(null)
  localStorage.setItem('orbit.mode', 'local')
  location.reload()
}

// ---------------------------------------------------------------- iPhone screen time (milestone 12)

const SCREEN_KEY_RE = /^[0-9a-f]{64}$/

/**
 * The shortcut's own key: 'get' (made the first time), 'new' (the old one stops working) or 'off'. It can
 * only add screen time. It is shown for copying and never stored on this device.
 */
export async function screenKey(action: 'get' | 'new' | 'off'): Promise<string | null> {
  const conn = getConnection()
  if (!conn) throw new SyncError('off', 'Connect Drive sync first.')
  const res = await call<{ ok: true; key?: unknown; screen?: unknown }>(conn, { op: 'screenKey', action }, 30000)
  const screen = cleanScreen(res.screen)
  const s = load()
  if (s && screen) save({ ...s, screen })
  setStatus({ screen })
  if (action === 'off') return null
  if (typeof res.key !== 'string' || !SCREEN_KEY_RE.test(res.key)) throw new SyncError('bad-response', 'The backend sent an unexpected answer.')
  return res.key
}

// ---------------------------------------------------------------- connection code (for the next device)

const CODE_PREFIX = 'orbit1:'

export function connectionCode(): string | null {
  const c = getConnection()
  if (!c) return null
  const b64 = btoa(JSON.stringify({ u: c.url, k: c.key })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return CODE_PREFIX + b64
}

export function parseConnectionCode(code: string): { url: string; key: string } | null {
  const s = code.trim()
  if (!s.startsWith(CODE_PREFIX)) return null
  try {
    const b64 = s.slice(CODE_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')
    const o = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as { u?: unknown; k?: unknown }
    return typeof o.u === 'string' && typeof o.k === 'string' && o.u && o.k ? { url: o.u, key: o.k } : null
  } catch {
    return null
  }
}
