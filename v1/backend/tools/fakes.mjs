// In-memory stand-ins for the Google services the two Apps Script projects use:
// - the Orbit backend (src/): Sheets v4 and Drive v3 advanced services, PropertiesService, LockService,
//   ContentService, ScriptApp, Utilities, Session;
// - Orbit Health (health/): PropertiesService, ScriptApp, Utilities, Session and UrlFetchApp, answered by
//   the fake Google Health API (fake-health.mjs) and by the fake backend's doPost behind the same
//   302 → script.googleusercontent.com redirect that a deployed web app sends.
// Only what the scripts call is implemented, but strictly: writes past a tab's grid fail like the real
// API, every value write records its valueInputOption, unknown hosts throw. Used by the tests and the
// local dev server.
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { fakeUrlFetch, HEALTH_HOST, newHealthState } from './fake-health.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet'
/** the web app URL the fake Orbit Health script is configured with */
export const FAKE_BACKEND_URL = 'https://script.google.com/macros/s/AKfycbFakeOrbitBackendDeployment0000/exec'
const ECHO = 'https://script.googleusercontent.com/macros/echo?user_content_key='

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
  const triggers = []
  const logs = []
  const services = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        deleteProperty: (k) => props.delete(k),
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ content: s, setMimeType() { return this }, getContent() { return this.content } }),
    },
    ScriptApp: {
      WeekDay: { SUNDAY: 'SUNDAY' },
      getProjectTriggers: () => [...triggers],
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      getOAuthToken: () => 'fake-oauth-token',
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
      sleep: () => {},
      getUuid: () => randomUUID(),
      newBlob: (data) => ({ getDataAsString: () => data }),
      formatDate: (d, _tz, fmt) => (fmt.includes('HH') ? d.toISOString().slice(0, 16).replace('T', ' ') : d.toISOString().slice(0, 10)),
    },
    Session: { getScriptTimeZone: () => 'Europe/Budapest' },
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push('ERROR ' + a.join(' ')) },
  }
  return { props, triggers, logs, services }
}

/** Runs every .js file of `dir` (src or health) in one context, like Apps Script does. */
function runSources(dir, services) {
  const ctx = vm.createContext({ ...services, JSON, Math, Date, Number, String, Object, Array, Error, isFinite })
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
 * The Orbit Health script (health/), configured with FAKE_BACKEND_URL and the backend's health key
 * (pass configure: false to leave the Script Properties empty). `net` changes how the "internet" behaves:
 * { down: true } → the backend answers 500, { redirect: url } → the backend redirects there.
 */
export function loadHealthScript(backend, { configure = true } = {}) {
  const { props, triggers, logs, services } = scriptWorld()
  const health = newHealthState()
  const calls = { fetches: [] }
  const net = { down: false, redirect: null }
  const api = fakeUrlFetch(health, calls.fetches)
  const echoes = new Map()
  let n = 0
  const reply = (code, text, headers = {}) => ({ getResponseCode: () => code, getContentText: () => text, getHeaders: () => headers })

  const UrlFetchApp = {
    fetch(url, opts = {}) {
      if (url.startsWith(HEALTH_HOST)) return api.fetch(url, opts)
      const method = opts.method ?? 'get'
      calls.fetches.push({ url, method, headers: opts.headers ?? {}, followRedirects: opts.followRedirects, muteHttpExceptions: opts.muteHttpExceptions, payload: opts.payload })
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
  if (configure) {
    if (!backend.props.get('ORBIT_HEALTH_KEY')) backend.ctx.showHealthKey()
    props.set('ORBIT_BACKEND_URL', FAKE_BACKEND_URL)
    props.set('ORBIT_HEALTH_KEY', backend.props.get('ORBIT_HEALTH_KEY'))
  }
  return { ctx, props, triggers, logs, calls, health, net }
}

/** Calls doPost like the Apps Script runtime does and parses the JSON answer. */
export function post(ctx, body) {
  return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent())
}
