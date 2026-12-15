// A small in-memory Google Health API (v4) for the tests and the local dev server, shaped after the
// public reference (developers.google.com/health): list with filters (snake_case, >= and < joined by AND),
// pageSize/pageToken paging (sleep max 25), newest first, steps dailyRollUp (max 90 days), identity, and
// Google-style error bodies. Only what the Orbit Health script calls is implemented, but strictly: an
// unexpected filter, path or host fails like the real API would, so a typo shows up in the tests.

export const HEALTH_HOST = 'https://health.googleapis.com/v4/users/me/'
const OFFSET_MIN = 60 // the fake user lives in CET (UTC+1, winter)

const pad = (n) => String(n).padStart(2, '0')
const civilOf = (ms) => {
  const d = new Date(ms + OFFSET_MIN * 60000)
  return {
    date: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() },
    time: { hours: d.getUTCHours(), minutes: d.getUTCMinutes() },
  }
}
const civilText = (c) => `${c.date.year}-${pad(c.date.month)}-${pad(c.date.day)}T${pad(c.time?.hours ?? 0)}:${pad(c.time?.minutes ?? 0)}:00`
const dateText = (d) => `${d.year}-${pad(d.month)}-${pad(d.day)}`
const dateObj = (s) => ({ year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) })
/** local 'YYYY-MM-DDTHH:MM' → epoch ms */
const localMs = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)) - OFFSET_MIN * 60000
const addDays = (s, n) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n)).toISOString().slice(0, 10)

let seq = 0

/**
 * A sleep session that starts at local time `start` ('YYYY-MM-DDTHH:MM'). Like Google Health's own examples
 * the interval has only UTC times and offsets; `civil: true` adds civilStartTime/civilEndTime as well.
 */
export function sleepPoint({ start, deep = 80, rem = 95, light = 240, awake = 35, nap = false, main = !nap, processed = true, classic = false, civil = false }) {
  const startMs = localMs(start)
  const inPeriod = deep + rem + light + awake
  const endMs = startMs + inPeriod * 60000
  const asleep = classic ? inPeriod - awake : deep + rem + light
  const stagesSummary = classic
    ? [{ type: 'ASLEEP', minutes: String(asleep), count: '1' }, { type: 'AWAKE', minutes: String(awake), count: '3' }]
    : [
        { type: 'DEEP', minutes: String(deep), count: '4' },
        { type: 'REM', minutes: String(rem), count: '5' },
        { type: 'LIGHT', minutes: String(light), count: '12' },
        { type: 'AWAKE', minutes: String(awake), count: '9' },
      ]
  return {
    name: `users/me/dataTypes/sleep/dataPoints/s${++seq}`,
    sleep: {
      interval: {
        startTime: new Date(startMs).toISOString(),
        endTime: new Date(endMs).toISOString(),
        startUtcOffset: `${OFFSET_MIN * 60}s`,
        endUtcOffset: `${OFFSET_MIN * 60}s`,
        ...(civil ? { civilStartTime: civilOf(startMs), civilEndTime: civilOf(endMs) } : {}),
      },
      type: classic ? 'CLASSIC' : 'STAGES',
      stages: [],
      metadata: { stagesStatus: nap ? 'REJECTED_NAP' : 'SUCCEEDED', processed, nap, mainSleep: main },
      summary: {
        minutesInSleepPeriod: String(inPeriod),
        minutesAfterWakeUp: '0',
        minutesToFallAsleep: '8',
        minutesAsleep: String(asleep),
        minutesAwake: String(awake),
        stagesSummary,
      },
    },
  }
}

const DAILY_WRAP = {
  'daily-resting-heart-rate': 'dailyRestingHeartRate',
  'daily-heart-rate-variability': 'dailyHeartRateVariability',
  'daily-oxygen-saturation': 'dailyOxygenSaturation',
  'daily-respiratory-rate': 'dailyRespiratoryRate',
  'daily-sleep-temperature-derivations': 'dailySleepTemperatureDerivations',
}

/** A daily data point, e.g. dailyPoint('daily-resting-heart-rate', '2026-12-01', { beatsPerMinute: '54' }) */
export function dailyPoint(type, date, fields) {
  return { name: `users/me/dataTypes/${type}/dataPoints/d${++seq}`, [DAILY_WRAP[type]]: { date: dateObj(date), ...fields } }
}

/** A weight sample at local time ('YYYY-MM-DDTHH:MM'). */
export function weightPoint(at, kg) {
  const ms = localMs(at)
  return {
    name: `users/me/dataTypes/weight/dataPoints/w${++seq}`,
    weight: { sampleTime: { physicalTime: new Date(ms).toISOString(), utcOffset: `${OFFSET_MIN * 60}s` }, weightGrams: kg * 1000 },
  }
}

export function newHealthState() {
  return {
    /** access tokens the API accepts (handed out by the fake Google sign-in in fakes.mjs) */
    tokens: new Set(),
    linked: true,
    /** type → [data points] (sleep, daily types, weight) */
    points: {},
    /** 'YYYY-MM-DD' → step count */
    steps: {},
    /** path → HTTP code to answer with every time, e.g. { 'daily-oxygen-saturation': 500 } */
    fail: {},
    /** type → number of 503 answers before it works */
    flaky: {},
  }
}

export function addPoints(state, type, ...pts) {
  ;(state.points[type] ||= []).push(...pts)
}

const err = (code, status, reason, message) => ({
  code,
  body: { error: { code, message, status, details: reason ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'health.googleapis.com' }] : [] } },
})

/** The one filter field the backend may use per type (snake_case; sleep must filter on its end time). */
function filterField(type) {
  if (type === 'sleep') return 'sleep.interval.civil_end_time'
  if (type === 'weight') return 'weight.sample_time.civil_time'
  return DAILY_WRAP[type] ? `${type.replace(/-/g, '_')}.date` : null
}

/** local time of a UTC time + offset ("3600s"), as civil text: what Google computes for the civil_* filters */
const localText = (time, offset) => civilText(civilOfOffset(Date.parse(time), parseInt(offset, 10)))
const civilOfOffset = (ms, sec) => {
  const d = new Date(ms + sec * 1000)
  return { date: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }, time: { hours: d.getUTCHours(), minutes: d.getUTCMinutes() } }
}

/** The value the filter field points at, as comparable text. */
function fieldText(type, pt) {
  if (type === 'sleep') return localText(pt.sleep.interval.endTime, pt.sleep.interval.endUtcOffset)
  if (type === 'weight') return localText(pt.weight.sampleTime.physicalTime, pt.weight.sampleTime.utcOffset)
  return dateText(pt[DAILY_WRAP[type]].date)
}

/** sort key: newest first by interval/sample/date start */
function startOf(type, pt) {
  if (type === 'sleep') return pt.sleep.interval.startTime
  if (type === 'weight') return pt.weight.sampleTime.physicalTime
  return dateText(pt[DAILY_WRAP[type]].date)
}

function list(state, type, q) {
  const filter = q.get('filter') ?? ''
  const conds = filter ? filter.split(' AND ') : []
  const parsed = conds.map((c) => /^([a-z_.]+) (>=|<) "([0-9T:-]+)"$/.exec(c))
  if (parsed.some((m) => !m)) return err(400, 'INVALID_ARGUMENT', 'INVALID_DATA_POINT_FILTER', 'Invalid filter')
  let pts = state.points[type] ?? []
  for (const [, field, op, lit] of parsed) {
    if (field !== filterField(type)) return err(400, 'INVALID_ARGUMENT', 'INVALID_DATA_POINT_FILTER_DATA_TYPE_MEMBER', 'Bad field')
    pts = pts.filter((p) => (op === '>=' ? fieldText(type, p) >= lit : fieldText(type, p) < lit))
  }
  pts = [...pts].sort((a, b) => (startOf(type, a) < startOf(type, b) ? 1 : -1))
  const max = type === 'sleep' ? 25 : 10000
  const size = Math.min(max, Number(q.get('pageSize') || (type === 'sleep' ? 25 : 1440)))
  const offset = Number(q.get('pageToken') || 0)
  const page = pts.slice(offset, offset + size)
  const next = offset + size < pts.length ? String(offset + size) : undefined
  return { code: 200, body: next ? { dataPoints: page, nextPageToken: next } : { dataPoints: page } }
}

function rollUp(state, body) {
  const civ = (c) => dateText(c.date)
  const start = civ(body.range.start)
  const end = civ(body.range.end)
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000)
  if (!(days > 0 && days <= 90) || body.windowSizeDays !== 1) return err(400, 'INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'Bad range')
  const out = []
  for (let d = start; d < end; d = addDays(d, 1)) {
    if (state.steps[d] === undefined) continue
    out.push({ civilStartTime: { date: dateObj(d), time: {} }, civilEndTime: { date: dateObj(addDays(d, 1)), time: {} }, steps: { countSum: String(state.steps[d]) } })
  }
  return { code: 200, body: { rollupDataPoints: out.reverse() } }
}

/** UrlFetchApp stand-in for the Health API host. `calls` collects every request for the security tests. */
export function fakeUrlFetch(state, calls) {
  return {
    fetch(url, opts = {}) {
      calls.push({ url, method: opts.method ?? 'get', headers: opts.headers ?? {}, followRedirects: opts.followRedirects, muteHttpExceptions: opts.muteHttpExceptions, payload: opts.payload })
      if (!url.startsWith(HEALTH_HOST)) throw new Error('Unexpected host in test: ' + url)
      const u = new URL(url)
      const path = u.pathname.replace('/v4/users/me/', '')
      const answer = (() => {
        const token = /^Bearer (.+)$/.exec(opts.headers?.Authorization ?? '')?.[1]
        // like the real API: a token that also carries non-health scopes (e.g. the Apps Script token) is refused
        if (token === 'apps-script-token') return err(403, 'PERMISSION_DENIED', 'DISALLOWED_OAUTH_SCOPES', 'Request contains disallowed OAuth scope(s)')
        if (!state.tokens.has(token)) return err(401, 'UNAUTHENTICATED', 'UNAUTHENTICATED', 'No token')
        if (!state.linked) return err(400, 'FAILED_PRECONDITION', 'ACCOUNT_NOT_LINKED', 'The account is not linked to Google Health.')
        const type = /^dataTypes\/([a-z-]+)\//.exec(path)?.[1] ?? path
        if (state.fail[type]) return err(state.fail[type], 'UNAVAILABLE', state.fail[type] === 403 ? 'MISSING_OAUTH_SCOPE' : '', 'Simulated failure <secret detail>')
        if (state.flaky[type] > 0) {
          state.flaky[type]--
          return err(503, 'UNAVAILABLE', '', 'Try again')
        }
        if (path === 'identity') return { code: 200, body: { name: 'users/me/identity', healthUserId: '1234567890' } }
        if (/^dataTypes\/[a-z-]+\/dataPoints$/.test(path) && (opts.method ?? 'get') === 'get') return list(state, type, u.searchParams)
        if (path === 'dataTypes/steps/dataPoints:dailyRollUp' && opts.method === 'post') return rollUp(state, JSON.parse(opts.payload))
        return err(404, 'NOT_FOUND', 'RESOURCE_NOT_FOUND', 'Unknown path')
      })()
      const text = JSON.stringify(answer.body)
      return { getResponseCode: () => answer.code, getContentText: () => text, getHeaders: () => ({ 'Content-Type': 'application/json' }) }
    },
  }
}

/** Plausible data for the dev server: `days` nights ending today (deterministic). */
export function seedDemoHealth(state, today, days) {
  let x = 7
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647)
  for (let i = days - 1; i >= 0; i--) {
    const wake = addDays(today, -i)
    const bed = addDays(wake, -1)
    const h = 22 + Math.floor(rnd() * 3)
    const m = Math.floor(rnd() * 60)
    const startText = h >= 24 ? `${wake}T${pad(h - 24)}:${pad(m)}` : `${bed}T${pad(h)}:${pad(m)}`
    addPoints(state, 'sleep', sleepPoint({ start: startText, deep: 55 + Math.round(rnd() * 50), rem: 70 + Math.round(rnd() * 50), light: 200 + Math.round(rnd() * 80), awake: 20 + Math.round(rnd() * 30) }))
    addPoints(state, 'daily-resting-heart-rate', dailyPoint('daily-resting-heart-rate', wake, { beatsPerMinute: String(52 + Math.round(rnd() * 6)) }))
    addPoints(state, 'daily-heart-rate-variability', dailyPoint('daily-heart-rate-variability', wake, { averageHeartRateVariabilityMilliseconds: 38 + rnd() * 25 }))
    addPoints(state, 'daily-respiratory-rate', dailyPoint('daily-respiratory-rate', wake, { breathsPerMinute: 13 + rnd() * 3 }))
    state.steps[wake] = 4000 + Math.round(rnd() * 9000)
  }
}
