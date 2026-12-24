// In-memory stand-ins for the Google services the two Apps Script projects use:
// - the Orbit backend (src/): Sheets v4 and Drive v3 advanced services, PropertiesService, LockService,
//   ContentService, ScriptApp, Utilities, Session;
// - Orbit Health (health/): PropertiesService, ScriptApp, Utilities, Session and UrlFetchApp, answered by
//   the fake Google Health API (fake-health.mjs) and by the fake backend's doPost behind the same
//   302 → script.googleusercontent.com redirect that a deployed web app sends;
// - Orbit Notion (notion/): the same services, with the fake Notion API (fake-notion.mjs).
// Only what the scripts call is implemented, but strictly: writes past a tab's grid fail like the real
// API, every value write records its valueInputOption, unknown hosts throw. Used by the tests and the
// local dev server.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { fakeUrlFetch, HEALTH_HOST, newHealthState } from './fake-health.mjs'
import { FAKE_NOTION_TOKEN, newNotion, NOTION_HOST } from './fake-notion.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet'
/** the web app URL the fake Orbit Health script is configured with */
export const FAKE_BACKEND_URL = 'https://script.google.com/macros/s/AKfycbFakeOrbitBackendDeployment0000/exec'
const ECHO = 'https://script.googleusercontent.com/macros/echo?user_content_key='
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
export const FAKE_CLIENT = { id: '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', secret: 'GOCSPX-fakeClientSecret0123' }
export const FAKE_SCRIPT_ID = '1FakeOrbitHealthScriptId0000000000000000000000000000000'
export const HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
]

const colNum = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

function parseA1(range) {
  const m = /^'(.+)'!([A-Z]+)(\d+):([A-Z]+)(\d*)$/.exec(range)
  if (!m) throw new Error(`Unable to parse range: ${range}`)
  return { title: m[1], c1: colNum(m[2]), r1: Number(m[3]), c2: colNum(m[4]), r2: m[5] ? Number(m[5]) : null }
}

const empty = (v) => v === undefined || v === null || v === ''

/** Services every Apps Script project gets, with their state (props, triggers, logs). */
function scriptWorld() {
  const props = new Map()
  const userProps = new Map()
  const stateTokens = []
  const triggers = []
  const logs = []
  const services = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        deleteProperty: (k) => props.delete(k),
      }),
      getUserProperties: () => ({
        getProperty: (k) => (userProps.has(k) ? userProps.get(k) : null),
        setProperty: (k, v) => userProps.set(k, String(v)),
        deleteProperty: (k) => userProps.delete(k),
      }),
    },
    HtmlService: { createHtmlOutput: (html) => ({ html, getContent: () => html }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this }, getContent() { return this.content } }),
    },
    ScriptApp: {
      WeekDay: { SUNDAY: 'SUNDAY' },
      getProjectTriggers: () => [...triggers],
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      // the Apps Script token carries the script's own scopes; the fake Health API refuses it like the real one
      getOAuthToken: () => 'apps-script-token',
      getScriptId: () => FAKE_SCRIPT_ID,
      newStateToken: () => {
        const t = { method: null, timeout: null }
        const b = {
          withMethod: (m) => ((t.method = m), b),
          withTimeout: (s) => ((t.timeout = s), b),
          withArgument: () => b,
          createToken: () => {
            t.value = `state-${randomUUID()}`
            stateTokens.push(t)
            return t.value
          },
        }
        return b
      },
      newTrigger: (fn) => {
        const t = { getHandlerFunction: () => fn, every: null }
        const b = {
          timeBased: () => b,
          everyWeeks: (n) => ((t.every = `${n}w`), b),
          everyHours: (n) => ((t.every = `${n}h`), b),
          everyMinutes: (n) => {
            if (![1, 5, 10, 15, 30].includes(n)) throw new Error('everyMinutes: 1, 5, 10, 15 or 30')
            t.every = `${n}m`
            return b
          },
          onWeekDay: () => b,
          atHour: () => b,
          create: () => (triggers.push(t), t),
        }
        return b
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { US_ASCII: 'ascii', UTF_8: 'utf8' },
      // Java bytes: signed, like the real Utilities
      computeDigest: (alg, text, charset) => [...createHash(alg).update(Buffer.from(text, charset)).digest()].map((b) => (b > 127 ? b - 256 : b)),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      sleep: () => {},
      getUuid: () => randomUUID(),
      newBlob: (data) => ({ getDataAsString: () => data }),
      formatDate: (d, _tz, fmt) => (fmt.includes('HH') ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10)),
    },
    Session: { getScriptTimeZone: () => 'Europe/Budapest' },
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push('ERROR ' + a.join(' ')) },
  }
  return { props, userProps, stateTokens, triggers, logs, services }
}

/** Runs every .js file of `dir` (src, health or notion) in one context, like Apps Script does. */
function runSources(dir, services) {
  const ctx = vm.createContext({ ...services, JSON, Math, Date, Number, String, Object, Array, Error, isFinite, encodeURIComponent })
  const folder = join(ROOT, dir)
  for (const f of readdirSync(folder).filter((f) => f.endsWith('.js')).sort()) {
    vm.runInContext(readFileSync(join(folder, f), 'utf8'), ctx, { filename: `${dir}/${f}` })
  }
  return ctx
}

/** The Orbit backend (src/) on a fake Drive. */
export function loadBackend() {
  const { props, triggers, logs, services } = scriptWorld()
  const books = new Map() // spreadsheetId -> { id, sheets: [{ properties, cells }] }
  const files = new Map() // Drive files by id
  const calls = { valueWrites: [], batchGets: 0, structural: [] }
  let sheetIds = 100
  let clock = Date.parse('2026-12-01T00:00:00Z')

  const book = (id) => {
    const b = books.get(id)
    if (!b || files.get(id)?.trashed) throw new Error(`Requested entity was not found: ${id}`)
    return b
  }
  const tab = (b, title) => {
    const s = b.sheets.find((x) => x.properties.title === title)
    if (!s) throw new Error(`Unable to parse range: '${title}'`)
    return s
  }
  const addTab = (b, title, rowCount = 1000, columnCount = 26) => {
    const s = { properties: { sheetId: sheetIds++, title, gridProperties: { rowCount, columnCount } }, cells: [] }
    b.sheets.push(s)
    return s
  }

  const Sheets = {
    Spreadsheets: {
      get: (id) => {
        const b = book(id)
        return {
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
          sheets: b.sheets.map((s) => ({ properties: structuredClone(s.properties) })),
        }
      },
      batchUpdate: (req, id) => {
        const b = book(id)
        calls.structural.push(...req.requests.map((r) => Object.keys(r)[0]))
        return {
          replies: req.requests.map((r) => {
            if (r.addSheet) {
              const p = r.addSheet.properties
              const s = addTab(b, p.title, p.gridProperties?.rowCount, p.gridProperties?.columnCount)
              return { addSheet: { properties: structuredClone(s.properties) } }
            }
            if (r.appendDimension) {
              const s = b.sheets.find((x) => x.properties.sheetId === r.appendDimension.sheetId)
              s.properties.gridProperties.rowCount += r.appendDimension.length
              return {}
            }
            if (r.insertDimension) {
              const { sheetId, dimension, startIndex, endIndex } = r.insertDimension.range
              const s = b.sheets.find((x) => x.properties.sheetId === sheetId)
              if (dimension !== 'COLUMNS') throw new Error('only COLUMNS in the fake')
              const n = endIndex - startIndex
              s.cells.forEach((line) => {
                if (line && line.length > startIndex) line.splice(startIndex, 0, ...Array(n).fill(''))
              })
              s.properties.gridProperties.columnCount += n
              return {}
            }
            if (r.deleteSheet) {
              b.sheets = b.sheets.filter((x) => x.properties.sheetId !== r.deleteSheet.sheetId)
              return {}
            }
            return {}
          }),
        }
      },
      Values: {
        batchGet: (id, opts) => {
          calls.batchGets++
          const b = book(id)
          return {
            valueRanges: opts.ranges.map((range) => {
              const { title, r1, c1, r2, c2 } = parseA1(range)
              const s = tab(b, title)
              const last = Math.min(r2 ?? s.properties.gridProperties.rowCount, s.properties.gridProperties.rowCount)
              const rows = []
              for (let r = r1; r <= last; r++) {
                const src = s.cells[r - 1] || []
                const line = []
                for (let c = c1; c <= c2; c++) line.push(empty(src[c - 1]) ? '' : src[c - 1])
                while (line.length && empty(line[line.length - 1])) line.pop()
                rows.push(line)
              }
              while (rows.length && !rows[rows.length - 1].length) rows.pop()
              return rows.length ? { range, values: rows } : { range }
            }),
          }
        },
        batchUpdate: (req, id) => {
          const b = book(id)
          calls.valueWrites.push(req.valueInputOption)
          for (const { range, values } of req.data) {
            const { title, r1, c1, r2, c2 } = parseA1(range)
            const s = tab(b, title)
            const g = s.properties.gridProperties
            const endRow = r1 + values.length - 1
            if ((r2 !== null && endRow > r2) || values.some((l) => c1 + l.length - 1 > c2)) throw new Error(`Data larger than range ${range}`)
            if (endRow > g.rowCount || c2 > g.columnCount) throw new Error(`Range ${range} exceeds grid limits`)
            values.forEach((line, i) => {
              const target = (s.cells[r1 - 1 + i] ||= [])
              line.forEach((v, j) => {
                if (typeof v === 'object' && v !== null) throw new Error('Invalid value at ' + range)
                target[c1 - 1 + j] = v
              })
            })
          }
          return {}
        },
      },
    },
  }

  const Drive = {
    Files: {
      create: (res, blob) => {
        const id = randomUUID().replace(/-/g, '')
        clock += 1000
        const f = { id, name: res.name, mimeType: res.mimeType, parents: res.parents ?? ['root'], trashed: false, createdTime: new Date(clock).toISOString(), content: blob?.getDataAsString() }
        files.set(id, f)
        if (res.mimeType === SHEET_MIME) {
          const b = { id, sheets: [] }
          addTab(b, 'Sheet1')
          books.set(id, b)
        }
        return { id, name: f.name, mimeType: f.mimeType }
      },
      get: (id) => {
        const f = files.get(id)
        if (!f) throw new Error('File not found: ' + id)
        return { id: f.id, trashed: f.trashed }
      },
      list: (opts) => {
        const parent = /'([^']+)' in parents/.exec(opts.q)?.[1]
        const list = [...files.values()].filter((f) => f.parents.includes(parent) && !f.trashed)
        list.sort((a, b) => (a.createdTime < b.createdTime ? 1 : -1))
        return { files: list.map((f) => ({ id: f.id, name: f.name, createdTime: f.createdTime })) }
      },
      update: (res, id) => {
        Object.assign(files.get(id), res)
        return {}
      },
    },
  }

  const ctx = runSources('src', { ...services, Sheets, Drive })

  /** cells of a tab of Orbit DB (row 0 = header) */
  const cells = (title) => {
    const b = books.get(props.get('ORBIT_SHEET_ID'))
    return b?.sheets.find((s) => s.properties.title === title)?.cells ?? null
  }
  const tabs = () => books.get(props.get('ORBIT_SHEET_ID'))?.sheets.map((s) => s.properties) ?? []
  return { ctx, props, books, files, triggers, logs, calls, cells, tabs }
}

/**
 * The Orbit Health script (health/), configured with FAKE_BACKEND_URL, the backend's health key and the
 * fake OAuth client, and signed in to Google Health (configure: false leaves the Script Properties empty,
 * signIn: false skips authorizeHealth()). `net` changes how the "internet" behaves: { down: true } → the
 * backend answers 500, { redirect: url } → the backend redirects there. `google` is the fake Google
 * sign-in: { granted } = the scopes the user allows, { extraScope } = a scope Google adds on refresh,
 * { revoked } = the sign-in was revoked.
 */
export function loadHealthScript(backend, { configure = true, signIn = true } = {}) {
  const { props, userProps, stateTokens, triggers, logs, services } = scriptWorld()
  const health = newHealthState()
  const calls = { fetches: [] }
  const net = { down: false, redirect: null }
  const google = { granted: [...HEALTH_SCOPES], extraScope: null, revoked: false, codes: new Map(), refresh: null, issued: 0, revokes: 0 }
  const api = fakeUrlFetch(health, calls.fetches)
  const echoes = new Map()
  let n = 0
  const reply = (code, text, headers = {}) => ({ getResponseCode: () => code, getContentText: () => text, getHeaders: () => headers })
  const json = (code, body) => reply(code, JSON.stringify(body), { 'Content-Type': 'application/json' })
  const accessToken = () => {
    const t = `fake-health-token-${++google.issued}`
    health.tokens.add(t)
    return t
  }

  /** The fake token endpoint: checks the client, the code, PKCE and the redirect URI like Google does. */
  const tokenEndpoint = (form) => {
    if (form.client_id !== FAKE_CLIENT.id || form.client_secret !== FAKE_CLIENT.secret) return json(401, { error: 'invalid_client' })
    if (form.grant_type === 'authorization_code') {
      const c = google.codes.get(form.code)
      google.codes.delete(form.code)
      const challenge = createHash('sha256').update(String(form.code_verifier)).digest('base64url')
      if (!c || c.challenge !== challenge || c.redirect !== form.redirect_uri) return json(400, { error: 'invalid_grant' })
      google.refresh = `fake-refresh-${randomUUID()}`
      google.revoked = false
      return json(200, { access_token: accessToken(), expires_in: 3599, refresh_token: google.refresh, scope: c.scopes.join(' '), token_type: 'Bearer' })
    }
    if (form.grant_type === 'refresh_token') {
      if (google.revoked || !google.refresh || form.refresh_token !== google.refresh) return json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' })
      const scopes = [...google.granted, ...(google.extraScope ? [google.extraScope] : [])]
      return json(200, { access_token: accessToken(), expires_in: 3599, scope: scopes.join(' '), token_type: 'Bearer' })
    }
    return json(400, { error: 'unsupported_grant_type' })
  }

  const UrlFetchApp = {
    fetch(url, opts = {}) {
      if (url.startsWith(HEALTH_HOST)) return api.fetch(url, opts)
      const method = opts.method ?? 'get'
      calls.fetches.push({ url, method, headers: opts.headers ?? {}, followRedirects: opts.followRedirects, muteHttpExceptions: opts.muteHttpExceptions, payload: opts.payload })
      if (url === TOKEN_URL && method === 'post') return tokenEndpoint(opts.payload)
      if (url === REVOKE_URL && method === 'post') {
        google.revokes++
        if (opts.payload?.token === google.refresh) google.revoked = true
        return reply(200, '')
      }
      if (url === FAKE_BACKEND_URL && method === 'post') {
        if (net.down) return reply(500, '<html>Error</html>')
        const out = backend.ctx.doPost({ postData: { contents: opts.payload } }).getContent()
        const id = `k${++n}`
        echoes.set(id, out)
        return reply(302, '<HTML><BODY>Moved Temporarily</BODY></HTML>', { Location: net.redirect ?? `${ECHO}${id}&lib=MFakeLib` })
      }
      if (url.startsWith(ECHO) && method === 'get') {
        const id = /user_content_key=([^&]+)/.exec(url)?.[1]
        const out = echoes.get(id)
        echoes.delete(id)
        return out ? reply(200, out, { 'Content-Type': 'application/json' }) : reply(404, 'Not found')
      }
      throw new Error('Unexpected host in test: ' + url)
    },
  }

  const ctx = runSources('health', { ...services, UrlFetchApp })

  /**
   * What the owner does with the link authorizeHealth() prints: Google checks it, shows the consent, the
   * owner allows google.granted, and Google calls the script's usercallback with a code. Returns the page.
   */
  const signInWithGoogle = ({ deny = false, state: forged } = {}) => {
    const url = new URL(ctx.authorizeHealth())
    const q = url.searchParams
    assert(url.origin + url.pathname === 'https://accounts.google.com/o/oauth2/v2/auth', 'sign-in host')
    assert(q.get('client_id') === FAKE_CLIENT.id, 'client_id')
    assert(q.get('redirect_uri') === `https://script.google.com/macros/d/${FAKE_SCRIPT_ID}/usercallback`, 'redirect_uri')
    assert(q.get('code_challenge_method') === 'S256' && /^[A-Za-z0-9_-]{43}$/.test(q.get('code_challenge')), 'PKCE')
    assert(!q.has('include_granted_scopes'), 'include_granted_scopes must not be sent')
    const asked = q.get('scope').split(' ')
    assert(asked.length === HEALTH_SCOPES.length && asked.every((x) => HEALTH_SCOPES.includes(x)), 'only the Google Health scopes')
    // Apps Script runs the callback only for a valid, unexpired state token of this script
    const t = stateTokens.find((x) => x.value === (forged ?? q.get('state')))
    if (!t) return null
    if (deny) return ctx[t.method]({ parameter: { error: 'access_denied', state: t.value } })
    const code = `code-${randomUUID()}`
    google.codes.set(code, { challenge: q.get('code_challenge'), redirect: q.get('redirect_uri'), scopes: google.granted.filter((x) => asked.includes(x) || google.extraScope === x) })
    return ctx[t.method]({ parameter: { code, state: t.value } })
  }

  if (configure) {
    if (!backend.props.get('ORBIT_HEALTH_KEY')) backend.ctx.showHealthKey()
    props.set('ORBIT_BACKEND_URL', FAKE_BACKEND_URL)
    props.set('ORBIT_HEALTH_KEY', backend.props.get('ORBIT_HEALTH_KEY'))
    props.set('ORBIT_GOOGLE_CLIENT_ID', FAKE_CLIENT.id)
    props.set('ORBIT_GOOGLE_CLIENT_SECRET', FAKE_CLIENT.secret)
    if (signIn) signInWithGoogle()
  }
  return { ctx, props, userProps, triggers, logs, calls, health, net, google, signInWithGoogle }
}

/**
 * The Orbit Notion script (notion/) with a fake Notion, wired to the backend like loadHealthScript.
 * `net`: { down } the backend answers 500, { lose } the backend does the work but its answer is lost.
 */
export function loadNotionScript(backend, { configure = true, notion = newNotion() } = {}) {
  const { props, triggers, logs, services } = scriptWorld()
  const calls = { fetches: [] }
  const net = { down: false, lose: false }
  const echoes = new Map()
  let n = 0
  const reply = (code, text, headers = {}) => ({ getResponseCode: () => code, getContentText: () => text, getHeaders: () => headers })
  const UrlFetchApp = {
    fetch(url, opts = {}) {
      const method = opts.method ?? 'get'
      calls.fetches.push({ url, method, headers: opts.headers ?? {}, followRedirects: opts.followRedirects, muteHttpExceptions: opts.muteHttpExceptions, payload: opts.payload })
      if (url.startsWith(NOTION_HOST)) {
        const r = notion.request(method, url, opts.headers ?? {}, opts.payload)
        return reply(r.status, JSON.stringify(r.body), r.headers)
      }
      if (url === FAKE_BACKEND_URL && method === 'post') {
        if (net.down) return reply(500, '<html>Error</html>')
        const out = backend.ctx.doPost({ postData: { contents: opts.payload } }).getContent()
        if (net.lose && JSON.parse(opts.payload).push) return reply(500, '<html>Error</html>')
        const id = `k${++n}`
        echoes.set(id, out)
        return reply(302, '<HTML><BODY>Moved Temporarily</BODY></HTML>', { Location: `${ECHO}${id}&lib=MFakeLib` })
      }
      if (url.startsWith(ECHO) && method === 'get') {
        const id = /user_content_key=([^&]+)/.exec(url)?.[1]
        const out = echoes.get(id)
        echoes.delete(id)
        return out ? reply(200, out) : reply(404, 'Not found')
      }
      throw new Error('Unexpected host in test: ' + url)
    },
  }
  const ctx = runSources('notion', { ...services, UrlFetchApp })
  if (configure) {
    if (!backend.props.get('ORBIT_TODOS_KEY')) backend.ctx.showTodosKey()
    props.set('ORBIT_BACKEND_URL', FAKE_BACKEND_URL)
    props.set('ORBIT_TODOS_KEY', backend.props.get('ORBIT_TODOS_KEY'))
    props.set('ORBIT_NOTION_TOKEN', FAKE_NOTION_TOKEN)
  }
  return { ctx, props, triggers, logs, calls, net, notion }
}

function assert(ok, what) {
  if (!ok) throw new Error('Fake Google sign-in refused: ' + what)
}

/** Calls doPost like the Apps Script runtime does and parses the JSON answer. */
export function post(ctx, body) {
  return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent())
}
