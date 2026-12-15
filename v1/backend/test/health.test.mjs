// Runs the real Orbit Health script (health/) against the fake Google Health API and a fake Google sign-in,
// wired to the real Orbit backend (src/) on its fake Drive:  npm test  (in v1/backend)
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, test } from 'node:test'
import { addPoints, dailyPoint, HEALTH_HOST, seedDemoHealth, sleepPoint, weightPoint } from '../tools/fake-health.mjs'
import { FAKE_BACKEND_URL, FAKE_CLIENT, HEALTH_SCOPES, loadBackend, loadHealthScript, post } from '../tools/fakes.mjs'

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
const ECHO = 'https://script.googleusercontent.com/macros/echo?'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const backendCalls = () => h.calls.fetches.filter((c) => c.url === FAKE_BACKEND_URL || c.url.startsWith(ECHO))
const apiCalls = () => h.calls.fetches.filter((c) => c.url.startsWith(HEALTH_HOST))
const authCalls = () => h.calls.fetches.filter((c) => c.url === TOKEN_URL || c.url === REVOKE_URL)
const pushes = () => h.calls.fetches.filter((c) => c.url === FAKE_BACKEND_URL).map((c) => JSON.parse(c.payload))
/** every secret the Orbit Health script holds */
const secrets = () => [FAKE_CLIENT.secret, h.props.get('ORBIT_HEALTH_KEY'), h.userProps.get('ORBIT_HEALTH_REFRESH'), ...h.health.tokens].filter(Boolean)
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
  test('the manifest asks Apps Script only for outbound calls and triggers', () => {
    const m = JSON.parse(readFileSync(new URL('../health/appsscript.json', import.meta.url)))
    assert.deepEqual(m.oauthScopes, ['https://www.googleapis.com/auth/script.external_request', 'https://www.googleapis.com/auth/script.scriptapp'])
    assert.equal(m.webapp, undefined, 'no web app: nothing outside can call this script')
    assert.equal(m.dependencies, undefined, 'no advanced services (no Drive, no Sheets)')
  })

  test('the sources use no broad service; three fetch call sites; known Google URLs only', () => {
    const DIR = new URL('../health/', import.meta.url)
    const allowed = [HEALTH_HOST, 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN_URL, REVOKE_URL, 'https://script.google.com/macros/d/', ...HEALTH_SCOPES]
    let fetchCalls = 0
    for (const f of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
      const src = readFileSync(new URL(f, DIR), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
      assert.doesNotMatch(src, /\b(SpreadsheetApp|DriveApp|Drive|Sheets|GmailApp|MailApp|CalendarApp|DocumentApp|getOAuthToken|eval|Function\()\b/, f)
      fetchCalls += (src.match(/UrlFetchApp\.fetch\(/g) ?? []).length
      for (const url of src.match(/https?:\/\/[^'"\s]*/g) ?? []) assert.ok(allowed.some((a) => url.startsWith(a)), `${f}: ${url}`)
    }
    assert.equal(fetchCalls, 3, 'healthFetch_ (Google Health), fetchGoogleAuth_ (sign-in) and fetchBackend_ (Orbit backend)')
  })

  test('Health API calls carry the health-only token; nothing else carries a token; no redirect is followed blindly', () => {
    seedNights()
    h.ctx.setupHealth()
    assert.ok(apiCalls().length > 5)
    for (const c of apiCalls()) {
      assert.match(c.headers.Authorization, /^Bearer fake-health-token-\d+$/)
      assert.equal(c.followRedirects, false)
      assert.equal(c.muteHttpExceptions, true)
    }
    assert.ok(backendCalls().length >= 2)
    for (const c of [...backendCalls(), ...authCalls()]) {
      assert.equal(c.headers.Authorization, undefined, c.url)
      assert.equal(c.followRedirects, false, c.url)
    }
    for (const c of backendCalls()) assert.ok(!secrets().some((x) => x !== h.props.get('ORBIT_HEALTH_KEY') && String(c.payload).includes(x)), 'no Google secret goes to the backend')
    assert.throws(() => h.ctx.healthFetch_('../../oauth2/v1/tokeninfo'), /health-bad-path/)
    assert.throws(() => h.ctx.healthFetch_('dataTypes/sleep/dataPoints?x=1'), /health-bad-path/)
    assert.throws(() => h.ctx.fetchGoogleAuth_('https://attacker.example/token', {}), /health-bad-path/)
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
    h.props.set('ORBIT_GOOGLE_CLIENT_ID', FAKE_CLIENT.id)
    h.props.set('ORBIT_GOOGLE_CLIENT_SECRET', FAKE_CLIENT.secret)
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
    const app = JSON.stringify(status()) + JSON.stringify(post(b.ctx, { key, op: 'ping' }))
    assert.doesNotMatch(h.logs.join('\n') + b.logs.join('\n') + app, /secret detail/)
    // (the backend's own log shows the health key once, on purpose: showHealthKey())
    for (const x of secrets()) assert.equal(h.logs.join('\n').includes(x) || app.includes(x), false, 'a secret leaked')
    for (const x of secrets().filter((x) => x !== h.props.get('ORBIT_HEALTH_KEY'))) assert.equal(b.logs.join('\n').includes(x), false, 'a Google secret reached the backend')
  })
})

describe('Google Health sign-in', () => {
  const DRIVE = 'https://www.googleapis.com/auth/drive.file'

  test('asks only for the three Google Health scopes (PKCE, state token) and keeps the tokens in User Properties', () => {
    // loadHealthScript already signed in through signInWithGoogle(), which checks the link itself
    assert.ok(h.userProps.get('ORBIT_HEALTH_REFRESH'))
    assert.ok(JSON.parse(h.userProps.get('ORBIT_HEALTH_ACCESS')).exp > Date.now())
    assert.equal(h.userProps.has('ORBIT_PKCE'), false, 'the PKCE verifier is used once')
    assert.deepEqual([...h.props.keys()].sort(), ['ORBIT_BACKEND_URL', 'ORBIT_GOOGLE_CLIENT_ID', 'ORBIT_GOOGLE_CLIENT_SECRET', 'ORBIT_HEALTH_KEY'], 'no token in Script Properties')
    const exchange = authCalls()[0]
    assert.equal(exchange.payload.grant_type, 'authorization_code')
    assert.ok(exchange.payload.code_verifier.length >= 43)
    for (const x of secrets()) assert.equal(h.logs.join('\n').includes(x), false, 'a secret is in the log')
  })

  test('the Apps Script token itself is never sent to Google Health', () => {
    seedNights()
    h.ctx.setupHealth()
    assert.equal(apiCalls().some((c) => c.headers.Authorization === 'Bearer apps-script-token'), false)
  })

  test('without the sign-in, setup stops before any Health call', () => {
    h = loadHealthScript(b, { signIn: false })
    assert.throws(() => h.ctx.setupHealth(), /health-not-authorized/)
    assert.match(h.logs.join('\n'), /authorizeHealth\(\)/)
    assert.equal(apiCalls().length, 0)
    assert.equal(h.triggers.length, 0)
  })

  test('a refused, partial or too broad consent stores nothing', () => {
    h = loadHealthScript(b, { signIn: false })
    assert.match(h.signInWithGoogle({ deny: true }).html, /not connected/)
    h.google.granted = HEALTH_SCOPES.slice(0, 2) // the user unticked one permission
    assert.match(h.signInWithGoogle().html, /not all three/)
    h.google.granted = [...HEALTH_SCOPES, DRIVE]
    h.google.extraScope = DRIVE // Google added an earlier grant to the token
    assert.match(h.signInWithGoogle().html, /more than Google Health/)
    assert.equal(h.userProps.has('ORBIT_HEALTH_REFRESH'), false)
    assert.equal(h.userProps.has('ORBIT_HEALTH_ACCESS'), false)
  })

  test('a callback without a sign-in started here is refused without calling Google', () => {
    h = loadHealthScript(b, { signIn: false })
    const page = h.ctx.authCallback({ parameter: { code: 'stolen-code' } })
    assert.match(page.html, /not connected/)
    assert.equal(authCalls().length, 0)
    assert.equal(h.ctx.authCallback({ parameter: { error: '<script>alert(1)</script>' } }).html.includes('<script>'), false)
  })

  test('access tokens are refreshed when they run out, also in the middle of a run', () => {
    seedNights()
    h.ctx.setupHealth()
    const first = JSON.parse(h.userProps.get('ORBIT_HEALTH_ACCESS')).t
    h.userProps.set('ORBIT_HEALTH_ACCESS', JSON.stringify({ t: first, exp: Date.now() - 1 }))
    h.health.steps[day(-1)] = 9100
    h.ctx.healthPull()
    assert.equal(hcol(day(-1), 'Steps'), 9100)
    const second = JSON.parse(h.userProps.get('ORBIT_HEALTH_ACCESS')).t
    assert.notEqual(second, first)
    h.health.tokens.delete(second) // Google dropped it early: one 401, then a fresh token
    h.health.steps[day(-1)] = 9200
    h.ctx.healthPull()
    assert.equal(hcol(day(-1), 'Steps'), 9200)
    assert.equal(status().error, null)
  })

  test('a refreshed token with more than Google Health access is refused before any Health call', () => {
    seedNights()
    h.ctx.setupHealth()
    h.userProps.delete('ORBIT_HEALTH_ACCESS')
    h.google.extraScope = DRIVE
    const n = apiCalls().length
    h.ctx.healthPull()
    assert.equal(status().error, 'health-token-scope')
    assert.equal(apiCalls().length, n)
  })

  test('a revoked sign-in shows up as health-auth; authorizeHealth() fixes it', () => {
    seedNights()
    h.ctx.setupHealth()
    h.google.revoked = true
    h.userProps.delete('ORBIT_HEALTH_ACCESS')
    h.ctx.healthPull()
    assert.equal(status().error, 'health-auth')
    h.signInWithGoogle()
    h.ctx.healthPull()
    assert.equal(status().error, null)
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

  test('a night is dated by its local wake-up time, also without civil times in the answer', () => {
    // 20:00 + 4.5 h = 00:30 local (CET) = 23:30 UTC the day before: the local date counts
    addPoints(h.health, 'sleep', sleepPoint({ start: `${day(-3)}T20:00`, deep: 60, rem: 60, light: 120, awake: 30 }))
    // a source that also sends civilEndTime
    addPoints(h.health, 'sleep', sleepPoint({ start: `${day(-2)}T23:00`, civil: true }))
    h.ctx.setupHealth()
    assert.equal(hcol(day(-2), 'Deep (min)'), 60)
    assert.equal(hcol(day(-1), 'Deep (min)'), 80)
    assert.equal(hcol(day(-3), 'Deep (min)'), undefined)
    assert.match(h.logs.join('\n'), /Days with a value: sleepMin 2, deepMin 2,/)
  })

  test('checkHealth shows the answer structure and the day counts, never values, tokens or keys; sends nothing', () => {
    seedNights()
    h.ctx.setupHealth()
    const sent = h.props.get('ORBIT_SENT')
    const before = h.calls.fetches.length
    const out = h.ctx.checkHealth()
    const fresh = h.calls.fetches.slice(before)
    assert.equal(fresh.some((c) => !c.url.startsWith(HEALTH_HOST) && c.url !== TOKEN_URL), false, 'only Google Health (and a token refresh) is called')
    assert.equal(h.props.get('ORBIT_SENT'), sent)
    assert.match(out, /- sleep: 3; \{name:s sleep:\{interval:\{startTime:s endTime:s startUtcOffset:s endUtcOffset:s\} type:s stages:\[\] metadata:/)
    assert.match(out, /- daily-resting-heart-rate: 3; \{name:s dailyRestingHeartRate:\{date:\{year:n month:n day:n\} beatsPerMinute:s\}\}/)
    assert.match(out, /- daily-oxygen-saturation: 1;/)
    assert.match(out, /- steps \(daily totals\): 3;/)
    assert.match(out, /Orbit reads, days with a value: sleepMin 3, .*restingHr 3, hrv 3, spo2 1, .*steps 3, weightKg 1\./)
    for (const v of ['96.44', '41.27', '8001', '72.9', '34.1', '1234567890', 'dataPoints/s']) assert.equal(out.includes(v), false, v)
    for (const x of secrets()) assert.equal(h.logs.join('\n').includes(x), false, 'a secret is in the log')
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

  test('disableHealth stops the import, revokes the sign-in, tells the backend and keeps the rows', () => {
    seedNights()
    h.ctx.setupHealth()
    h.ctx.disableHealth()
    assert.equal(h.triggers.length, 0)
    assert.equal(status().enabled, false)
    assert.equal(h.google.revoked, true)
    assert.equal(h.userProps.size, 0, 'no token is kept')
    const n = h.calls.fetches.length
    h.ctx.healthPull()
    assert.equal(h.calls.fetches.length, n, 'a stray run does nothing')
    assert.equal(rows('Health').length, 3)
  })
})
