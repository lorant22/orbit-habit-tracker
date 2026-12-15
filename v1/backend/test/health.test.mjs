// Runs the real Orbit Health script (health/) against the fake Google Health API, wired to the real
// Orbit backend (src/) on its fake Drive:  npm test  (in v1/backend)
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, test } from 'node:test'
import { addPoints, dailyPoint, HEALTH_HOST, seedDemoHealth, sleepPoint, weightPoint } from '../tools/fake-health.mjs'
import { FAKE_BACKEND_URL, loadBackend, loadHealthScript, post } from '../tools/fakes.mjs'

let b // the Orbit backend
let h // the Orbit Health script
let key // the app key
const rows = (name) => b.cells(name).slice(1).filter((l) => l && l.some((v) => v !== '' && v !== undefined))
const header = (name) => b.cells(name)[0]
const sync = (body) => post(b.ctx, { key, op: 'sync', ...body })

const addDays = (s, n) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n)).toISOString().slice(0, 10)
const today = new Date().toISOString().slice(0, 10) // the fake script time zone formats in UTC
const day = (n) => addDays(today, n)
const hcol = (date, col) => rows('Health').find((r) => r[0] === date)?.[header('Health').indexOf(col)]
const backendCalls = () => h.calls.fetches.filter((c) => !c.url.startsWith(HEALTH_HOST))
const apiCalls = () => h.calls.fetches.filter((c) => c.url.startsWith(HEALTH_HOST))
const pushes = () => backendCalls().filter((c) => c.method === 'post').map((c) => JSON.parse(c.payload))
const status = () => ({ ...b.ctx.healthStatus_() })

/** Three nights (woke up 3, 2 and 1 days ago) with daily values, steps and a weight. */
function seedNights() {
  const g = h.health
  addPoints(g, 'sleep',
    sleepPoint({ start: `${day(-4)}T23:00` }),
    sleepPoint({ start: `${day(-3)}T22:30`, deep: 60, rem: 70, light: 200, awake: 30 }),
    sleepPoint({ start: `${day(-2)}T23:40`, deep: 90, rem: 100, light: 230, awake: 20 }),
  )
  for (const [n, rhr, hrv] of [[-3, '55', 41.27], [-2, '57', 36.5], [-1, '53', 48.04]]) {
    addPoints(g, 'daily-resting-heart-rate', dailyPoint('daily-resting-heart-rate', day(n), { beatsPerMinute: rhr }))
    addPoints(g, 'daily-heart-rate-variability', dailyPoint('daily-heart-rate-variability', day(n), { averageHeartRateVariabilityMilliseconds: hrv }))
    g.steps[day(n)] = 8000 + n
  }
  addPoints(g, 'daily-oxygen-saturation', dailyPoint('daily-oxygen-saturation', day(-1), { averagePercentage: 96.44 }))
  addPoints(g, 'daily-respiratory-rate', dailyPoint('daily-respiratory-rate', day(-1), { breathsPerMinute: 14.26 }))
  addPoints(g, 'daily-sleep-temperature-derivations', dailyPoint('daily-sleep-temperature-derivations', day(-1), { nightlyTemperatureCelsius: 34.1, baselineTemperatureCelsius: 33.85 }))
  addPoints(g, 'weight', weightPoint(`${day(-1)}T07:10`, 72.36), weightPoint(`${day(-1)}T21:00`, 72.9))
}

beforeEach(() => {
  b = loadBackend()
  b.ctx.setup()
  key = b.props.get('ORBIT_KEY')
  h = loadHealthScript(b)
})

describe('security', () => {
  test('the manifest asks only for read-only Google Health data, outbound calls and triggers', () => {
    const m = JSON.parse(readFileSync(new URL('../health/appsscript.json', import.meta.url)))
    assert.deepEqual(m.oauthScopes, [
      'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
      'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
      'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
      'https://www.googleapis.com/auth/script.external_request',
      'https://www.googleapis.com/auth/script.scriptapp',
    ])
    assert.equal(m.webapp, undefined, 'no web app: nothing outside can call this script')
    assert.equal(m.dependencies, undefined, 'no advanced services (no Drive, no Sheets)')
  })

  test('the sources use no broad service; only two fetch call sites, Health API URLs only', () => {
    const DIR = new URL('../health/', import.meta.url)
    let fetchCalls = 0
    for (const f of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
      const src = readFileSync(new URL(f, DIR), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
      assert.doesNotMatch(src, /\b(SpreadsheetApp|DriveApp|Drive|Sheets|GmailApp|MailApp|CalendarApp|DocumentApp|eval|Function\()\b/, f)
      fetchCalls += (src.match(/UrlFetchApp\.fetch\(/g) ?? []).length
      for (const url of src.match(/https?:\/\/[^'"\s]*/g) ?? []) assert.ok(url.startsWith(HEALTH_HOST), `${f}: ${url}`)
    }
    assert.equal(fetchCalls, 2, 'healthFetch_ (Google Health) and fetchBackend_ (Orbit backend)')
  })

  test('Health API calls carry the script token; backend calls carry none; no redirect is followed blindly', () => {
    seedNights()
    h.ctx.setupHealth()
    assert.ok(apiCalls().length > 5)
    for (const c of apiCalls()) {
      assert.equal(c.headers.Authorization, 'Bearer fake-oauth-token')
      assert.equal(c.followRedirects, false)
      assert.equal(c.muteHttpExceptions, true)
    }
    assert.ok(backendCalls().length >= 2)
    for (const c of backendCalls()) {
      assert.ok(c.url === FAKE_BACKEND_URL || c.url.startsWith('https://script.googleusercontent.com/macros/echo?'), c.url)
      assert.equal(c.headers.Authorization, undefined)
      assert.equal(c.followRedirects, false)
    }
    assert.throws(() => h.ctx.healthFetch_('../../oauth2/v1/tokeninfo'), /health-bad-path/)
    assert.throws(() => h.ctx.healthFetch_('dataTypes/sleep/dataPoints?x=1'), /health-bad-path/)
  })

  test('a redirect anywhere but script.googleusercontent.com is not followed', () => {
    seedNights()
    h.net.redirect = 'https://attacker.example/steal?user_content_key=1'
    assert.throws(() => h.ctx.setupHealth(), /backend-bad-redirect/)
    assert.equal(h.calls.fetches.some((c) => c.url.includes('attacker')), false)
    assert.equal(h.triggers.length, 0)
  })

  test('without Script Properties nothing is fetched and the log says what to fill in', () => {
    h = loadHealthScript(b, { configure: false })
    assert.throws(() => h.ctx.setupHealth(), /not-configured/)
    assert.match(h.logs.join('\n'), /ORBIT_BACKEND_URL/)
    assert.equal(h.calls.fetches.length, 0)
    h.props.set('ORBIT_BACKEND_URL', 'https://attacker.example/macros/s/AKfycbFakeOrbitBackendDeployment0000/exec')
    h.props.set('ORBIT_HEALTH_KEY', b.props.get('ORBIT_HEALTH_KEY'))
    assert.throws(() => h.ctx.setupHealth(), /not-configured/, 'only an Apps Script web app URL is accepted')
    assert.equal(h.calls.fetches.length, 0)
  })

  test('a wrong health key stops setup without writing or scheduling anything', () => {
    seedNights()
    b.ctx.resetHealthKey()
    assert.throws(() => h.ctx.setupHealth(), /backend-unauthorized/)
    assert.match(h.logs.join('\n'), /showHealthKey/)
    assert.equal(rows('Health').length, 0)
    assert.equal(h.triggers.length, 0)
  })

  test('a lost permission reaches the app as a code only; no message, token or key leaks', () => {
    seedNights()
    h.ctx.setupHealth()
    const rev = b.props.get('ORBIT_REV')
    h.health.fail.sleep = 403
    h.ctx.healthPull()
    assert.equal(status().error, 'health-auth')
    assert.equal(b.props.get('ORBIT_REV'), rev)
    assert.deepEqual(pushes().at(-1), { op: 'healthPush', key: h.props.get('ORBIT_HEALTH_KEY'), error: 'health-auth' })
    const everything = h.logs.join('\n') + b.logs.join('\n') + JSON.stringify(status()) + JSON.stringify(post(b.ctx, { key, op: 'ping' }))
    assert.doesNotMatch(everything, /secret detail/)
    assert.doesNotMatch(everything, /fake-oauth-token/)
    assert.equal(h.logs.join('\n').includes(h.props.get('ORBIT_HEALTH_KEY')), false)
  })
})

describe('import', () => {
  test('setupHealth imports the recent nights with daily values and schedules the 15-minute check', () => {
    seedNights()
    const r = h.ctx.setupHealth()
    assert.equal(r.error, null)
    assert.equal(r.written, 3)
    assert.equal(r.latest, day(-1))
    assert.deepEqual(rows('Health').map((x) => x[0]).sort(), [day(-3), day(-2), day(-1)])
    assert.equal(hcol(day(-3), 'Sleep (h)'), 6.92) // 80 + 95 + 240 min asleep
    assert.equal(hcol(day(-3), 'Deep (min)'), 80)
    assert.equal(hcol(day(-3), 'Efficiency (%)'), 92)
    assert.equal(hcol(day(-3), 'Resting HR'), 55)
    assert.equal(hcol(day(-3), 'HRV'), 41.3)
    assert.equal(hcol(day(-1), 'Steps'), 7999)
    assert.equal(hcol(day(-1), 'SpO2'), 96.4)
    assert.equal(hcol(day(-1), 'Breathing (/min)'), 14.3)
    assert.equal(hcol(day(-1), 'Skin temp Δ (°C)'), 0.25)
    assert.equal(hcol(day(-1), 'Weight (kg)'), 72.9, 'the newest weighing of the day')
    assert.equal(hcol(day(-1), 'Source'), 'google-health')
    assert.equal(hcol(day(-2), 'SpO2'), '')
    assert.deepEqual(h.triggers.map((t) => [t.getHandlerFunction(), t.every]), [['healthPull', '15m']])
    assert.match(h.logs.join('\n'), /Google Health is connected to Orbit/)
    const st = status()
    assert.equal(st.enabled, true)
    assert.equal(st.latest, day(-1))
    assert.equal(typeof st.lastOk, 'number')
    // devices get the rows through the normal sync
    const got = sync({ since: 0 }).changes.health
    assert.equal(got.length, 3)
    assert.equal(got.find((x) => x.date === day(-1)).hrv, 48)
    assert.equal(typeof got[0].sleepStart, 'number')
    h.ctx.setupHealth()
    assert.equal(h.triggers.length, 1, 'running it again adds no second trigger')
  })

  test('120 days go in one push; the regular check then sends only the last 4 days', () => {
    seedDemoHealth(h.health, today, 120)
    const r = h.ctx.setupHealth()
    assert.equal(r.written, 120)
    assert.equal(rows('Health').length, 120)
    assert.equal(h.props.get('ORBIT_SENT'), undefined, 'too big to remember')
    h.health.steps[today] = 1234
    h.ctx.healthPull()
    const last = pushes().at(-1)
    assert.equal(last.from, day(-3))
    assert.equal(last.to, day(1))
    assert.ok(h.props.get('ORBIT_SENT'))
    assert.equal(hcol(today, 'Steps'), 1234)
  })

  test('an unchanged re-check sends only a status and writes nothing', () => {
    seedNights()
    h.ctx.setupHealth()
    h.ctx.healthPull() // first 4-day window: sent once
    const rev = b.props.get('ORBIT_REV')
    const writes = b.calls.valueWrites.length
    const before = status().lastRun
    h.ctx.healthPull()
    assert.deepEqual(Object.keys(pushes().at(-1)).sort(), ['error', 'key', 'op'])
    assert.equal(b.props.get('ORBIT_REV'), rev)
    assert.equal(b.calls.valueWrites.length, writes)
    assert.ok(status().lastRun >= before)

    // the watch synced late: the last night gets its final stages
    h.health.points.sleep.at(-1).sleep.summary.stagesSummary[0].minutes = '101'
    h.ctx.healthPull()
    assert.equal(Number(b.props.get('ORBIT_REV')), Number(rev) + 1)
    assert.equal(hcol(day(-1), 'Deep (min)'), 101)
    assert.deepEqual(sync({ since: Number(rev) }).changes.health.map((x) => x.date), [day(-1)])
  })

  test('one main sleep per wake-up day; duplicates are ignored and naps counted once', () => {
    addPoints(h.health, 'sleep',
      sleepPoint({ start: `${day(-2)}T23:00` }),
      // the same night reported by a second source, not marked as main
      sleepPoint({ start: `${day(-2)}T23:05`, deep: 10, rem: 10, light: 300, awake: 60, main: false }),
      sleepPoint({ start: `${day(-1)}T14:00`, deep: 0, rem: 0, light: 25, awake: 5, nap: true }),
      sleepPoint({ start: `${day(-1)}T14:02`, deep: 0, rem: 0, light: 20, awake: 5, nap: true }),
      // classic (no stages) night
      sleepPoint({ start: `${day(-3)}T01:00`, classic: true, awake: 40 }),
    )
    h.ctx.setupHealth()
    assert.equal(hcol(day(-1), 'Sleep (h)'), 6.92)
    assert.equal(hcol(day(-1), 'Naps (min)'), 25)
    assert.equal(hcol(day(-3), 'Sleep (h)'), 6.92)
    assert.equal(hcol(day(-3), 'Deep (min)'), '')
    assert.equal(hcol(day(-3), 'Awake (min)'), 40)
  })

  test('a failing data type keeps its stored values; temporary errors are retried', () => {
    seedNights()
    h.health.flaky['daily-resting-heart-rate'] = 2
    h.ctx.setupHealth()
    assert.equal(hcol(day(-1), 'Resting HR'), 53, 'two 503 answers, then success')

    h.health.fail['daily-oxygen-saturation'] = 500
    h.health.steps[day(-1)] = 12000
    h.ctx.healthPull()
    assert.equal(hcol(day(-1), 'SpO2'), 96.4, 'kept from the last good pull')
    assert.equal(hcol(day(-1), 'Steps'), 12000)
    assert.equal(status().error, 'health-partial')
    assert.equal(pushes().at(-1).ok.includes('spo2'), false)
  })

  test('a night deleted in Google Health is removed from Orbit', () => {
    seedNights()
    h.ctx.setupHealth()
    const g = h.health
    g.points.sleep.pop()
    g.points['daily-resting-heart-rate'] = g.points['daily-resting-heart-rate'].filter((p) => p.dailyRestingHeartRate.date.day !== Number(day(-1).slice(8)))
    for (const t of ['daily-heart-rate-variability', 'daily-oxygen-saturation', 'daily-respiratory-rate', 'daily-sleep-temperature-derivations', 'weight']) g.points[t] = []
    delete g.steps[day(-1)]
    h.ctx.healthPull()
    assert.equal(hcol(day(-1), 'deleted'), 1)
    assert.equal(hcol(day(-2), 'deleted'), 0)
  })
})

describe('trouble', () => {
  test('an account not linked to Google Health stops setup with a clear message', () => {
    h.health.linked = false
    assert.throws(() => h.ctx.setupHealth(), /health-not-linked/)
    assert.match(h.logs.join('\n'), /Google Health app/)
    assert.equal(status().enabled, false)
    assert.equal(h.triggers.length, 0)
  })

  test('a backend that is down is tried twice; nothing is remembered as sent', () => {
    seedNights()
    h.ctx.setupHealth()
    h.health.steps[day(-1)] = 15000
    h.net.down = true
    const n = backendCalls().length
    h.ctx.healthPull()
    assert.equal(backendCalls().length - n, 2)
    assert.match(h.logs.join('\n'), /Orbit backend: backend-unavailable/)
    h.net.down = false
    h.ctx.healthPull()
    assert.equal(hcol(day(-1), 'Steps'), 15000, 'sent again once the backend is back')
  })

  test('disableHealth stops the import, tells the backend and keeps the rows', () => {
    seedNights()
    h.ctx.setupHealth()
    h.ctx.disableHealth()
    assert.equal(h.triggers.length, 0)
    assert.equal(status().enabled, false)
    const n = h.calls.fetches.length
    h.ctx.healthPull()
    assert.equal(h.calls.fetches.length, n, 'a stray run does nothing')
    assert.equal(rows('Health').length, 3)
  })
})
