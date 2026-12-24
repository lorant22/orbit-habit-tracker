// The Review view: periods, sums, events, notes and the year in pixels. Run: npm test
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }

let vite, R, A, D
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;[R, A, D] = await Promise.all(['review', 'analytics', 'dates'].map((f) => vite.ssrLoadModule(`/src/lib/${f}.ts`)))
})
after(() => vite.close())

const T0 = '2026-12-24' // a Thursday
const day = (n) => D.addDays(T0, n)
const area = { id: 'a', name: 'Study', icon: 'x', color: 'blue', order: 1 }
const habit = (id, o = {}) => ({ id, name: id, kind: 'check', polarity: 'good', icon: 'x', areaId: 'a', archived: false, showOnToday: true, createdAt: D.fromISO('2026-09-01').getTime(), ...o })
let n = 0
const log = (trackerId, date, value = 1, o = {}) => ({ id: `e${++n}`, trackerId, date, value, source: 'app', createdAt: ++n, deleted: 0, ...o })
const review = (per, date, { trackers = [], counters = [], entries = [], goals = [], sleep = {} } = {}) =>
  R.buildReview(
    { t0: T0, areas: [area], trackers, counters, entries, goals, dayMaps: A.dayMapsFor(trackers, entries), health: new Map(Object.entries(sleep).map(([date, sleepMin]) => [date, { date, sleepMin }])) },
    R.reviewRange(per, date, T0),
  )

test('periods and what they are compared with', () => {
  const r = (per, d) => { const x = R.reviewRange(per, d, T0); return [x.from, x.to, x.prevFrom, x.prevTo, x.running] }
  assert.deepEqual(r('week', '2026-12-16'), ['2026-12-14', '2026-12-20', '2026-12-07', '2026-12-13', false])
  assert.deepEqual(r('week', T0), ['2026-12-21', '2026-12-23', '2026-12-14', '2026-12-16', true])
  assert.deepEqual(r('month', '2026-11-05'), ['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', false])
  assert.deepEqual(r('month', T0), ['2026-12-01', '2026-12-23', '2026-11-01', '2026-11-23', true])
  assert.deepEqual(r('year', T0), ['2026-01-01', '2026-12-23', '2025-01-01', '2025-12-23', true])
  // 30 days of March run past the end of February
  const m = R.reviewRange('month', '2026-03-31', '2026-03-31')
  assert.deepEqual([m.to, m.prevTo], ['2026-03-30', '2026-02-28'])
  // the first day: nothing is finished yet
  const w = R.reviewRange('week', '2026-12-21', '2026-12-21')
  assert.ok(w.to < w.from)
  assert.equal(R.stepPeriod(R.reviewRange('month', '2026-01-15', T0), -1), '2025-12-01')
  assert.equal(R.stepPeriod(R.reviewRange('month', '2025-12-15', T0), 1), '2026-01-01')
})

test('labels, and what Today offers on a first day', () => {
  assert.equal(R.periodLabel('week', '2026-12-14', T0), 'Dec 14 – 20')
  assert.equal(R.periodLabel('week', '2026-11-30', T0), 'Nov 30 – Dec 6')
  assert.equal(R.periodLabel('week', '2025-12-15', T0), 'Dec 15 – 21, 2025')
  assert.equal(R.periodLabel('month', '2026-12-01', T0), 'December 2026')
  assert.equal(R.reviewDue(T0), null)
  assert.deepEqual(R.reviewDue('2026-12-21'), { per: 'week', from: '2026-12-14' })
  assert.deepEqual(R.reviewDue('2027-02-01'), { per: 'month', from: '2027-01-01' }) // also a Monday
  assert.deepEqual(R.reviewDue('2027-01-01'), { per: 'year', from: '2026-01-01' })
})

test('habits, time, sleep, ratings and days off of a week against the one before', () => {
  const trackers = [habit('read'), habit('study', { kind: 'duration' }), habit('mood', { kind: 'scale', checkin: true })]
  const entries = [
    ...['14', '15', '16', '17'].map((d) => log('read', `2026-12-${d}`)),
    ...['07', '08'].map((d) => log('read', `2026-12-${d}`)),
    log('study', '2026-12-15', 90), log('study', '2026-12-08', 60), log('study', T0, 500),
    log('mood', '2026-12-14', 4), log('mood', '2026-12-15', 3), log('mood', '2026-12-09', 2),
    log('t-dayoff', '2026-12-19', 1, { note: 'sick' }), log('t-dayoff', '2026-12-20', 1, { note: 'sick' }),
  ]
  const r = review('week', '2026-12-14', { trackers, entries, sleep: { '2026-12-14': 420, '2026-12-15': 440, '2026-12-08': 400 } })
  // 5 days that counted × 2 habits; 4 + 1 done
  assert.deepEqual([r.habits.done, r.habits.total, r.habits.pct.now], [5, 10, 0.5])
  assert.equal(r.habits.pct.before, 3 / 14)
  assert.deepEqual([r.areas[0].now, r.areas[0].before], [90, 60])
  assert.deepEqual([r.sleep.now, r.sleep.before, r.sleep.nights], [430, 400, 2])
  assert.deepEqual([r.ratings[0].now, r.ratings[0].before, r.ratings[0].days], [3.5, 2, 2])
  assert.deepEqual(r.daysOff, [{ reason: 'sick', n: 2 }])
})

test('nothing before: no comparison; nothing at all: empty', () => {
  const trackers = [habit('read')]
  const r = review('week', '2026-12-14', { trackers, entries: [log('read', '2026-12-14')] })
  // logging that began in the middle of the week before is no fair comparison, nor is an old record or a counter's restart
  const late = [log('read', '2026-12-10'), log('read', '2026-12-15'), log('max', '2026-10-01', 5), log('phone', '2026-09-01')]
  assert.equal(review('week', '2026-12-14', { trackers: [...trackers, habit('max', { kind: 'metric' })], entries: late }).habits.pct.before, null)
  assert.deepEqual([r.any, r.habits.pct.before, r.notes], [true, null, [{ text: 'Nothing at all was logged on 6 of 7 days, so the numbers may be low.' }]])
  assert.equal(review('week', '2026-12-14', { trackers }).any, false)
  assert.equal(review('week', '2026-12-14', { trackers, entries: [log('t-dayoff', '2026-12-15', 1, { note: 'rest' })] }).any, false)
})

test('events: goals, records, streaks and milestones of that period only', () => {
  const trackers = [
    habit('pull', { name: 'Pull-ups', kind: 'metric', better: 'higher' }), habit('run5', { name: '5 km', kind: 'metric', better: 'lower' }), habit('new', { kind: 'metric', better: 'higher' }),
    habit('read', { name: 'Reading' }), habit('wine', { name: 'Wine', polarity: 'bad', lastSlip: '2026-12-11' }),
  ]
  const entries = [
    log('pull', '2026-11-01', 10), log('pull', '2026-12-15', 12), log('pull', '2026-12-17', 14), log('pull', '2026-12-22', 20),
    log('run5', '2026-11-01', 25), log('run5', '2026-12-15', 26), log('new', '2026-12-15', 5),
    ...Array.from({ length: 8 }, (_, i) => log('read', `2026-12-${String(9 + i).padStart(2, '0')}`)),
  ]
  const counters = [habit('c', { name: 'Moving in', counter: { kind: 'since', date: D.addDays('2026-12-18', -100) } })]
  const goals = [{ id: 'g', title: 'Exam', doneAt: '2026-12-16', linked: [] }, { id: 'h', title: 'Later', doneAt: '2026-12-22', linked: [] }]
  const texts = (d) => review('week', d, { trackers, counters, entries, goals }).events.map((e) => e.text)
  assert.deepEqual(texts('2026-12-14'), [
    'Goal reached: Exam',
    'New record: Pull-ups 14, before 10',
    'Reading: longest streak so far, 8 days',
    'Wine: longest clean run so far, 9 days',
    'Wine: 7 days clean',
    'Moving in: 100 days',
  ])
  assert.ok(!review('year', T0, { trackers, counters, entries, goals }).events.some((e) => e.text === 'Wine: 7 days clean'))
})

test('notes: a habit gone quiet, a big change, less sleep; never more than three', () => {
  const trackers = [habit('med', { name: 'Meditation' }), habit('gym', { name: 'Gym' }), habit('x')]
  const entries = [
    ...Array.from({ length: 30 }, (_, i) => log('med', D.addDays('2026-12-11', -i))),
    ...['14', '15', '16', '17', '18', '07'].map((d) => log('gym', `2026-12-${d}`)),
    ...Array.from({ length: 14 }, (_, i) => log('x', D.addDays('2026-12-20', -i))),
  ]
  const sleep = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [D.addDays('2026-12-20', -i), i < 7 ? 380 : 430]))
  const notes = review('week', '2026-12-14', { trackers, entries, sleep }).notes
  assert.deepEqual(notes.map((x) => x.text), ['Nothing logged for Meditation in 9 days.', 'Gym on 5 of 7 days, 1 of 7 the week before.', 'You slept 50m less a night than the week before.'])
  // the same gap spent on days off is no silence
  const off = Array.from({ length: 9 }, (_, i) => log('t-dayoff', D.addDays('2026-12-12', i), 1, { note: 'travel' }))
  assert.ok(!review('week', '2026-12-14', { trackers, entries: [...entries, ...off], sleep }).notes.some((x) => x.text.includes('Meditation')))
})

test('year in pixels: levels, and only what has data', () => {
  const trackers = [habit('mood', { name: 'Mood', kind: 'scale', checkin: true, scaleMax: 5 }), habit('energy', { kind: 'scale', checkin: true }), habit('read')]
  const entries = [log('mood', '2026-12-01', 1), log('mood', '2026-12-02', 5), log('mood', '2025-12-02', 5), log('read', '2026-12-01')]
  const input = { trackers, dayMaps: A.dayMapsFor(trackers, entries), health: new Map([['2026-12-01', { date: '2026-12-01', sleepMin: 450 }]]) }
  const ms = R.pixelMetrics(input, '2026', T0)
  assert.deepEqual(ms.map((m) => m.id), ['mood', 'sleep', 'habits'])
  assert.deepEqual([...ms[0].values.keys()], ['2026-12-01', '2026-12-02'])
  assert.deepEqual([1, 2, 3, 4, 5].map(ms[0].level), [0, 1, 2, 3, 4])
  assert.deepEqual([240, 300, 420, 479, 480, 700].map(ms[1].level), [0, 1, 3, 3, 4, 4])
  assert.deepEqual([0, 19, 20, 80, 100].map(ms[2].level), [0, 0, 1, 4, 4])
  assert.ok(!ms[2].values.has(T0))
  assert.equal(ms[2].values.get('2026-12-01'), 100)
})

test('milestones of a counter follow its restarts, dates that come round each year show up once', () => {
  const c = (id, counter) => habit(id, { name: id, counter })
  const counters = [
    c('Phone', { kind: 'since', date: '2026-01-01' }), // 100 days on Apr 11, but restarted on Mar 1: Jun 9
    c('Birthday', { kind: 'until', date: '1970-03-05', repeat: 'year' }),
    c('Term', { kind: 'between', date: '2026-02-01', end: '2026-02-20' }),
  ]
  const events = review('year', T0, { trackers: [habit('read')], counters, entries: [log('Phone', '2026-03-01')] }).events
  assert.deepEqual(events.map((e) => `${e.date} ${e.text}`), ['2026-02-01 Term starts', '2026-02-20 Term: last day', '2026-03-05 Birthday', '2026-06-09 Phone: 100 days', '2026-09-17 Phone: 200 days'])
})

test('a habit logged below its daily goal is not a quiet one', () => {
  const t = habit('water', { name: 'Water', kind: 'count', goal: { per: 'day', measure: 'total', target: 8 } })
  const logs = (v) => Array.from({ length: 40 }, (_, i) => log('water', D.addDays('2026-12-20', -i), i < 14 ? v : 8))
  assert.deepEqual(review('week', '2026-12-14', { trackers: [t], entries: logs(3) }).notes, [])
  const week = Array.from({ length: 14 }, (_, i) => log('water', D.addDays('2026-12-20', -i), i < 7 ? 3 : 8))
  assert.equal(review('week', '2026-12-14', { trackers: [t], entries: week }).notes[0].text, 'Water goal reached on 0 of 7 days, 7 of 7 the week before.')
})
