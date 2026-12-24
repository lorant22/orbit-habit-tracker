// Days off and excused habits in streaks, shares, goals and the lab. Run: npm test
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

// goals.ts and dayoff.ts reach the database module, which looks at the stored mode; nothing is opened here
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }

let vite, S, A, D, O, G, L
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  ;[S, A, D, O, G, L] = await Promise.all(['stats', 'analytics', 'dates', 'dayoff', 'goals', 'lab'].map((f) => vite.ssrLoadModule(`/src/lib/${f}.ts`)))
})
after(() => vite.close())

const T0 = '2026-12-24' // a Thursday
const day = (n) => D.addDays(T0, n)
const habit = (o = {}) => ({ id: 'h', name: 'Read', kind: 'check', polarity: 'good', icon: 'x', areaId: 'a', archived: false, showOnToday: true, createdAt: D.fromISO('2026-11-01').getTime(), ...o })
let n = 0
const log = (date, value = 1, o = {}) => ({ id: `e${++n}`, trackerId: 'h', date, value, createdAt: ++n, deleted: 0, ...o })
const off = (date, note = 'rest', o = {}) => log(date, 1, { trackerId: 't-dayoff', note, ...o })
const map = (t, ...entries) => S.aggregate(t, entries.flat(), T0)
const days = (...ns) => ns.map((x) => log(day(x)))

test('a day off neither breaks nor grows a daily streak', () => {
  const t = habit()
  assert.equal(S.streak(t, map(t, days(-1, -2, -5, -6)), T0).count, 2)
  assert.equal(S.streak(t, map(t, days(-1, -2, -5, -6), off(day(-3)), off(day(-4))), T0).count, 4)
  assert.equal(S.streak(t, map(t, days(-1, -2, -5, -6), off(day(-3))), T0).count, 2, 'one missing day still breaks it')
  assert.equal(S.streak(t, map(t, days(-2, -3), off(day(-1)), off(T0)), T0).count, 2)
  assert.equal(S.streak(t, map(t, days(-2, -3), off(T0), off(day(-1))), T0).safe, true)
  assert.equal(A.longestStreak(t, map(t, days(-20, -19, -16, -15, -14, -10), off(day(-18)), off(day(-17))), T0).count, 5)
  assert.equal(A.longestStreak(t, map(t, days(-20, -19, -16), off(day(-18))), T0).count, 2)
})

test('done on a day off counts as done; a deleted day off is no day off', () => {
  const t = habit()
  const m = map(t, days(-1, -2, -3), off(day(-2)))
  assert.equal(m.off, undefined)
  assert.equal(S.streak(t, m, T0).count, 3)
  assert.equal(map(t, off(day(-2), 'rest', { deleted: 1 })).off, undefined)
  const min = habit({ kind: 'duration', goal: { per: 'day', measure: 'total', target: 30 } })
  assert.deepEqual([...map(min, log(day(-1), 10), log(day(-2), 30), off(day(-1)), off(day(-2))).off], [day(-1)], 'below the daily goal it stays off')
})

test('one habit excused: only that habit, and never a log', () => {
  const t = habit()
  const m = map(t, days(-1, -3), log(day(-2), 0, { excused: true }))
  assert.deepEqual([S.streak(t, m, T0).count, m.has(day(-2)), m.off.has(day(-2))], [2, false, true])
  const other = habit({ id: 'o' })
  assert.equal(map(other, log(day(-2), 0, { excused: true })).off, undefined)
})

test('done by default: off days are not done, skipped days still are skips', () => {
  const t = habit({ defaultDoneFrom: day(-9) })
  const m = map(t, off(day(-3)), log(day(-6), 0))
  assert.deepEqual([m.get(day(-3)), m.get(day(-2)), m.get(day(-6))], [undefined, 1, 0])
  assert.equal(S.streak(t, m, T0).count, 5)
})

test('shares leave days off out', () => {
  const t = habit()
  const m = map(t, days(-1, -2, -3, -4, -5), off(day(-6)), off(day(-7)))
  assert.deepEqual(A.consistency(t, m, day(-9), T0), { done: 5, days: 8, pct: 5 / 8 })
  const [a, b] = A.habitDays([t], new Map([['h', m]]), day(-6), day(-5))
  assert.deepEqual([a.total, b.total, b.done], [0, 1, 1])
})

test('weekly goals shrink with the days off, a week off is passed over', () => {
  const t = habit({ goal: { per: 'week', measure: 'days', target: 3 } })
  const target = (...o) => S.goalProgress(t, map(t, o), T0)?.target
  assert.equal(target(), 3)
  assert.equal(target(off(day(-1)), off(day(-2))), 3) // 3 × 5/7 = 2.1
  assert.equal(target(...[-3, -2, -1].map((x) => off(day(x)))), 2)
  assert.equal(target(...[-3, -2, -1, 0, 1, 2].map((x) => off(day(x)))), 1)
  assert.equal(target(...[-3, -2, -1, 0, 1, 2, 3].map((x) => off(day(x)))), undefined)
  const h = habit({ kind: 'duration', goal: { per: 'week', measure: 'total', target: 420 } })
  assert.equal(S.goalProgress(h, map(h, off(day(-1)), off(day(-2))), T0).target, 300)
  for (let k = 1; k < 7; k++) {
    const every = habit({ goal: { per: 'week', measure: 'days', target: 7 } })
    assert.equal(S.goalTarget(every, map(every, Array.from({ length: k }, (_, i) => off(day(i - 3)))), T0), 7 - k)
  }
  // this week 3, last week all off, the week before 3, then nothing
  const wk = map(t, days(-1, -2, -3, -15, -16, -17), Array.from({ length: 7 }, (_, i) => off(day(-10 + i))))
  assert.deepEqual(S.streak(t, wk, T0), { count: 2, unit: 'week', safe: true })
  assert.equal(A.longestStreak(t, wk, T0).count, 2)
  const broken = map(t, days(-1, -2, -3, -15, -16, -17), Array.from({ length: 6 }, (_, i) => off(day(-10 + i))))
  assert.equal(S.streak(t, broken, T0).count, 1, 'one free day was left and nothing done')
})

test('bad habits and ratings have no days off', () => {
  const t = habit({ polarity: 'bad' })
  const m = map(t, log(day(-2)), off(day(-2)), off(day(-1)))
  assert.deepEqual([m.off, S.streak(t, m, T0).count], [undefined, 2])
  assert.equal(map(habit({ kind: 'scale' }), off(T0)).off, undefined)
})

test('a goal on a done-by-default habit does not count days off', () => {
  const t = habit({ defaultDoneFrom: day(-9) })
  const g = { id: 'g', kind: 'amount', trackerId: 'h', target: 30, startDate: day(-9), linked: [] }
  assert.equal(G.goalState(g, t, [], T0).current, 10)
  assert.equal(G.goalState(g, t, [off(day(-3)), off(day(-4))], T0).current, 8)
})

test('stretches of days off', () => {
  const m = O.daysOffIn([off(day(-4), 'travel'), off(day(-2), 'sick'), off(day(-1), 'sick'), off(T0, 'sick'), off(day(2), 'nonsense'), off(day(3), 'sick', { deleted: 1 })])
  assert.deepEqual(O.offBlock(m, day(-1)), { reason: 'sick', from: day(-2), to: T0, day: 2, days: 3 })
  assert.equal(O.offBlock(m, day(-3)), null)
  assert.equal(m.get(day(2)), 'rest')
  assert.equal(m.has(day(3)), false)
})

test('the lab leaves sick days out, other days off stay', () => {
  const t = habit()
  const entries = Array.from({ length: 40 }, (_, i) => (i % 2 ? log(day(-1 - i)) : log(day(-1 - i), 1, { trackerId: 'x' })))
  const health = new Map(Array.from({ length: 41 }, (_, i) => [day(-i), { date: day(-i), sleepMin: 400 + i }]))
  const lab = (...extra) => {
    const all = [...entries, ...extra]
    return L.buildLab({ today: T0, areas: [], trackers: [t], entries: all, dayMaps: A.dayMapsFor([t], all), health, screen: [] }).night.factors.find((f) => f.id === 'h').days
  }
  assert.equal(lab().size, 40)
  const sick = lab(off(day(-2), 'sick'), off(day(-5), 'travel'))
  assert.deepEqual([sick.size, sick.has(day(-2)), sick.has(day(-5))], [39, false, true])
})
