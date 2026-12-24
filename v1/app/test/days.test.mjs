// Day counters and clean days. Run: npm test
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, C, S, D, A
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  C = await vite.ssrLoadModule('/src/lib/counters.ts')
  S = await vite.ssrLoadModule('/src/lib/stats.ts')
  D = await vite.ssrLoadModule('/src/lib/dates.ts')
  A = await vite.ssrLoadModule('/src/lib/analytics.ts')
})
after(() => vite.close())

const T0 = '2026-12-24'
const at = (iso) => D.fromISO(iso).getTime() + 12 * 3600000
const bad = (o = {}) => ({ id: 'b', name: 'Alcohol', kind: 'check', polarity: 'bad', icon: 'wine', archived: false, createdAt: at('2026-12-10'), ...o })
const slips = (...d) => new Map(d.map((x) => [x, 1]))
const state = (c, restarts = [], t0 = T0) => C.counterState('X', c, restarts, t0)

test('months keep the day where they can', () => {
  assert.equal(C.addMonths('2027-01-31', 1), '2027-02-28')
  assert.equal(C.addMonths('2024-02-29', 12), '2025-02-28')
  assert.equal(C.addMonths('2024-02-29', 48), '2028-02-29')
  assert.equal(C.addMonths('2026-11-30', 3), '2027-02-28')
  assert.equal(C.spanText('2025-09-01', T0), '1 year, 3 months, 23 days')
  assert.equal(C.spanText(T0, T0), '0 days')
  assert.equal(C.spanText('2026-11-24', T0), '1 month')
})

test('since: days, also across the clock changes', () => {
  assert.equal(state({ kind: 'since', date: '2025-09-01' }).n, 479)
  assert.equal(state({ kind: 'since', date: T0 }).n, 0)
  assert.equal(state({ kind: 'since', date: '2026-03-28' }, [], '2026-03-30').n, 2)
  assert.equal(state({ kind: 'since', date: '2026-10-24' }, [], '2026-10-26').n, 2)
})

test('since: a restart begins a new run and the old ones stay', () => {
  const s = state({ kind: 'since', date: '2026-11-01' }, ['2026-12-20', '2026-11-11', '2026-11-11', '2026-10-01', '2027-01-01'])
  assert.deepEqual(s.runs.map((r) => r.days), [10, 39, 4])
  assert.equal(s.n, 4)
  assert.equal(s.runs[2].to, undefined)
})

test('milestones: round days, years, and today', () => {
  const next = (start, clean, t0 = T0) => C.nextMilestone(start, t0, clean)
  assert.equal(next('2025-09-01').label, '500 days')
  assert.equal(next(D.addDays(T0, -100)).date, T0)
  assert.equal(next(D.addDays(T0, -101)).label, '200 days')
  assert.equal(next('2026-01-10').label, '1 year')
  assert.equal(next('2024-12-24').label, '2 years')
  assert.equal(next(T0).label, '100 days')
  assert.equal(next(T0, true).label, '7 days')
  assert.equal(next(D.addDays(T0, -40), true).label, '60 days')
  for (let i = 0; i < 3000; i += 7) assert.ok(next(D.addDays(T0, -i)).date >= T0, `${i}`)
  assert.equal(state({ kind: 'since', date: D.addDays(T0, -100) }).today, 'X: 100 days today')
  assert.equal(state({ kind: 'since', date: T0 }).today, undefined)
})

test('until: once, monthly and yearly', () => {
  assert.equal(state({ kind: 'until', date: '2027-06-12' }).n, 170)
  assert.equal(state({ kind: 'until', date: T0 }).today, 'X is today')
  assert.equal(state({ kind: 'until', date: '2028-06-12' }).sub, 'Jun 12, 2028')
  const over = state({ kind: 'until', date: '2026-12-20' })
  assert.deepEqual([over.phase, over.n], ['past', 4])
  const birthday = state({ kind: 'until', date: '1970-03-03', repeat: 'year' })
  assert.deepEqual([birthday.day, birthday.n, birthday.sub], ['2027-03-03', 69, 'Mar 3 · 57 years'])
  assert.equal(state({ kind: 'until', date: '2000-12-24', repeat: 'year' }).n, 0)
  assert.equal(state({ kind: 'until', date: '2026-01-31', repeat: 'month' }, [], '2027-02-10').day, '2027-02-28')
  assert.equal(state({ kind: 'until', date: '2027-05-01', repeat: 'year' }).sub, 'May 1 · every year')
})

test('between: before, during, last day and after', () => {
  const c = { kind: 'between', date: '2026-09-07', end: '2027-01-29' }
  const s = state(c)
  assert.deepEqual([s.phase, s.n, s.pct], ['down', 36, 0.75])
  assert.match(s.sub, /^108 of 144 days over/)
  assert.equal(state(c, [], '2026-09-01').phase, 'ahead')
  assert.equal(state(c, [], '2026-09-01').n, 6)
  assert.equal(state(c, [], '2027-01-29').today, 'X: last day today')
  assert.deepEqual([state(c, [], '2027-02-01').phase, state(c, [], '2027-02-01').n], ['past', 3])
})

test('clean days: from the day it was added, or since the last time before Orbit', () => {
  const none = C.cleanState(bad(), new Map(), T0)
  assert.deepEqual([none.now, none.best, none.lastSlip], [15, 15, null])
  const c = C.cleanState(bad({ lastSlip: '2024-12-24' }), new Map(), T0)
  assert.deepEqual([c.now, c.lastSlip], [730, '2024-12-24'])
  assert.equal(C.cleanState(bad({ lastSlip: T0 }), new Map(), T0).now, 0)
})

test('clean days: slips, best run and total', () => {
  const c = C.cleanState(bad({ lastSlip: '2026-10-01' }), slips('2026-12-05', '2026-12-06', '2026-12-20'), T0)
  assert.deepEqual(c.runs.map((r) => [r.from, r.to, r.days, r.open]), [
    ['2026-10-02', '2026-12-04', 64, false],
    ['2026-12-07', '2026-12-19', 13, false],
    ['2026-12-21', T0, 4, true],
  ])
  assert.deepEqual([c.now, c.best], [4, 64])
  const today = C.cleanState(bad(), slips(T0), T0)
  assert.deepEqual([today.now, today.best, today.lastSlip], [0, 14, T0])
  assert.equal(C.cleanState(bad(), new Map([['2026-12-20', 0]]), T0).now, 15, 'a zero is not a slip')
  assert.equal(C.cleanState(bad(), slips('2026-12-01'), T0).now, 23, 'a slip logged for a day before the habit was added counts')
  assert.equal(C.cleanState(bad(), slips('2026-12-22'), '2026-12-21').now, 12, 'looking at a past day')
})

test('the streak and the consistency follow the same clean days', () => {
  assert.equal(S.streak(bad({ lastSlip: '2010-01-01' }), new Map(), T0).count, D.diffDays(T0, '2010-01-01'))
  assert.equal(S.streak(bad(), slips('2026-12-20'), T0).count, 4)
  assert.equal(S.streak(bad(), new Map(), T0).count, 15)
  assert.deepEqual(A.consistency(bad(), slips('2026-12-20'), '2026-12-01', T0), { done: 14, days: 15, pct: 14 / 15 })
  assert.equal(A.consistency(bad({ lastSlip: '2026-11-01' }), new Map(), '2026-12-01', T0).days, 24)
})

test('saved so far', () => {
  assert.equal(C.savedText(bad({ saves: { perWeek: 7000, unit: 'Ft' } }), 45), '≈ 45,000 Ft')
  assert.equal(C.savedText(bad({ saves: { perWeek: 3, unit: 'hours' } }), 10), '≈ 4.3 hours')
  assert.equal(C.savedText(bad(), 45), null)
})

test('the list: what is ahead, what is going on, what is over', () => {
  const ctr = (id, counter) => ({ id, name: id, icon: 'x', kind: 'check', polarity: 'good', counter })
  const goal = (id, o) => ({ id, title: id, kind: 'milestone', linked: [], ...o })
  const list = C.dayItems({
    t0: T0,
    counters: [ctr('trip', { kind: 'until', date: '2027-06-12' }), ctr('moved', { kind: 'since', date: '2025-09-01' }), ctr('over', { kind: 'until', date: '2026-12-01' })],
    entries: [],
    habits: [bad(), bad({ id: 'gone', archived: true }), bad({ id: 'good', polarity: 'good' })],
    dayMaps: new Map([['b', slips('2026-12-20')]]),
    goals: [goal('exam', { deadline: '2027-01-10' }), goal('late', { deadline: '2026-12-01' }), goal('won', { deadline: '2027-01-10', doneAt: T0 }), goal('open', {})],
  })
  assert.deepEqual(list.map((i) => i.id), ['exam', 'trip', 'moved', 'b', 'over'])
  assert.deepEqual(list.map(C.caption), ['days to exam', 'days to trip', 'days since moved', 'days without Alcohol', 'days since over'])
  assert.equal(list[3].state.n, 4)
})
