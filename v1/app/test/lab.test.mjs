// The sleep lab's statistics and pairing. Run: npm test
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { createServer } from 'vite'

let vite, M, L, D
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  M = await vite.ssrLoadModule('/src/lib/labmath.ts')
  L = await vite.ssrLoadModule('/src/lib/lab.ts')
  D = await vite.ssrLoadModule('/src/lib/dates.ts')
})
after(() => vite.close())

/** small seeded generator: next() in [0,1), normal(mean, sd) */
function rng(seed) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, normal: (m, sd) => m + sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) }
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} is not ${b} ± ${tol}`)
const obs = (on, off, weekend = false) => [...on.map((y) => ({ date: '', y, on: true, weekend })), ...off.map((y) => ({ date: '', y, on: false, weekend }))]

describe('labmath', () => {
  test("Student's t matches the printed tables", () => {
    for (const [df, q] of [[1, 12.706], [5, 2.571], [10, 2.228], [30, 2.042], [120, 1.98]]) near(M.tQuantile(0.05, df), q, 0.001, `df ${df}`)
    near(M.tQuantile(0.01, 20), 2.845, 0.001)
    near(M.tTwoSided(2.086, 20), 0.05, 0.0002)
    near(M.tTwoSided(0, 7), 1, 1e-9)
    assert.ok(M.tTwoSided(50, 40) >= 0 && M.tTwoSided(50, 40) < 1e-20)
  })

  test("without weekends in play it is Welch's test", () => {
    const a = [27.5, 21.0, 19.0, 23.6, 17.0, 17.9, 16.9, 20.1, 21.9, 22.6, 23.1, 19.6, 19.0, 21.7, 21.4]
    const b = [27.1, 22.0, 20.8, 23.4, 23.4, 23.5, 25.8, 22.0, 24.8, 20.2, 21.9, 22.1, 22.9, 30.5, 24.4]
    const e = M.effectOf(obs(a, b))
    const avg = (n) => n.reduce((x, y) => x + y, 0) / n.length
    near(e.diff, avg(a) - avg(b), 1e-9)
    // the same test written out from its definition, the p value from summing the t density
    const v = (n) => n.reduce((x, y) => x + (y - avg(n)) ** 2, 0) / (n.length - 1) / n.length
    const t = Math.abs(e.diff) / Math.sqrt(v(a) + v(b))
    const df = (v(a) + v(b)) ** 2 / (v(a) ** 2 / 14 + v(b) ** 2 / 14)
    const density = (x) => (1 + (x * x) / df) ** (-(df + 1) / 2)
    let inside = 0
    let all = 0
    for (let x = 0.0005; x < 200; x += 0.001) {
      all += density(x)
      if (x < t) inside += density(x)
    }
    near(e.p, 1 - inside / all, 1e-4)
    assert.ok(e.p < 0.05 && e.hi < 0)
    near((e.lo + e.hi) / 2, e.diff, 1e-9)
    assert.deepEqual([e.nWith, e.nWithout], [15, 15])
  })

  test('weekends do not pass for a habit: longer weekend sleep alone gives no difference', () => {
    // done mostly on weekends, sleep 60 minutes longer on weekends, the habit itself does nothing
    const r = rng(5)
    const y = (weekend) => (weekend ? 480 : 420) + r.normal(0, 15)
    const list = [
      ...obs(Array.from({ length: 6 }, () => y(false)), Array.from({ length: 50 }, () => y(false))),
      ...obs(Array.from({ length: 18 }, () => y(true)), Array.from({ length: 5 }, () => y(true)), true),
    ]
    const naive = M.effectOf(list.map((o) => ({ ...o, weekend: false })))
    assert.ok(naive.diff > 30 && naive.p < 0.001, 'a plain comparison is fooled')
    const e = M.effectOf(list)
    assert.ok(Math.abs(e.diff) < 15 && e.p > 0.05, `diff ${e.diff}, p ${e.p}`)
    near(e.withAvg - e.withoutAvg, e.diff, 1e-9, 'the shown averages differ by the shown difference')
  })

  test('too few, equal and empty data give no false certainty', () => {
    assert.equal(M.effectOf([]), null)
    assert.equal(M.effectOf(obs([1, 2], [1, 2, 3, 4, 5])), null)
    assert.equal(M.effectOf(obs([4, 4, 4, 4], [3, 3, 3, 3])).p, 1)
    const one = M.effectOf([...obs([1, 2, 3], [4, 5, 7]), ...obs([9, 9], [1, 1, 1], true)])
    assert.deepEqual([one.nWith, one.nWithout], [3, 3], 'a weekend part with two days is left out')
  })

  test('Benjamini–Hochberg', () => {
    // limits for five values: 0.01, 0.02, 0.03, 0.04, 0.05
    assert.deepEqual(M.passes([0.015, 0.5, 0.002, 0.8, 0.035]), [true, false, true, false, false])
    assert.deepEqual(M.passes([0.019, 0.039, 0.028, 0.012, 0.8]), [true, true, true, true, false], 'a later one that passes takes the smaller ones along')
    assert.deepEqual(M.passes([0.04, 0.2, 0.5, 0.9]), [false, false, false, false])
    assert.deepEqual(M.passes([]), [])
  })

  test('the 95% range holds what it promises, also when nights resemble the one before', () => {
    for (const phi of [0, 0.3]) {
      const r = rng(11)
      let hit = 0
      const runs = 1500
      for (let k = 0; k < runs; k++) {
        let e = 0
        const list = []
        for (let i = 0; i < 90; i++) {
          e = phi * e + r.normal(0, 30)
          const weekend = i % 7 > 4
          const on = r.next() < (weekend ? 0.5 : 0.25)
          list.push({ date: '', y: 420 + (weekend ? 30 : 0) + (on ? 10 : 0) + e, on, weekend })
        }
        const x = M.effectOf(list)
        if (x.lo <= 10 && x.hi >= 10) hit++
      }
      near(hit / runs, 0.95, 0.02, `phi ${phi}`)
    }
  })
})

// ---------------------------------------------------------------- the whole lab on made-up days

const TODAY = '2026-12-20'
const area = (id, name) => ({ id, name, color: 'blue', icon: 'x', order: 0, updatedAt: 1, deleted: 0, dirty: 0 })
const tracker = (id, kind, o = {}) => ({ id, name: id, areaId: 'a-health', kind, icon: 'x', polarity: 'good', showOnToday: true, archived: false, order: 0, createdAt: D.fromISO('2026-01-01').getTime(), updatedAt: 1, deleted: 0, dirty: 0, ...o })
const entry = (trackerId, date, value, o = {}) => ({ id: trackerId + date + (o.start ?? ''), trackerId, date, value, source: 'app', createdAt: 0, updatedAt: 1, deleted: 0, dirty: 0, ...o })

async function build(input) {
  const { dayMapsFor } = await vite.ssrLoadModule('/src/lib/analytics.ts')
  return L.buildLab({ today: TODAY, areas: [area('a-work', 'Work'), area('a-study', 'Study')], screen: [], ...input, dayMaps: dayMapsFor(input.trackers, input.entries) })
}

/** half a year with known causes; `effects: false` keeps the habits but cuts their link to the nights */
function life(seed, { days = 180, effects = true } = {}) {
  const r = rng(seed)
  const trackers = [
    tracker('gym', 'duration'), tracker('coffee', 'check', { polarity: 'bad' }), tracker('reading', 'duration'), tracker('stretch', 'check'),
    tracker('music', 'duration'), tracker('study', 'duration', { areaId: 'a-study' }), tracker('t-mood', 'scale', { scaleMax: 5 }), tracker('t-stress', 'scale', { scaleMax: 5 }),
  ]
  const entries = []
  const health = new Map()
  const screen = []
  let slept = 420
  for (let i = days; i >= 1; i--) {
    const d = D.addDays(TODAY, -i)
    const wd = D.fromISO(d).getDay()
    const free = wd === 5 || wd === 6
    const did = (p) => r.next() < p
    const gym = did(0.4), coffee = did(0.3), late = did(0.3)
    if (gym) entries.push(entry('gym', d, 60))
    if (coffee) entries.push(entry('coffee', d, 1))
    if (did(0.5)) entries.push(entry('reading', d, 30))
    if (did(0.5)) entries.push(entry('stretch', d, 1))
    if (did(0.3)) entries.push(entry('music', d, 20))
    const start = D.tsFor(d, late ? 22 : 15)
    entries.push(entry('study', d, 60, { start, end: start + 3600000 }))
    entries.push(entry('t-mood', d, Math.max(1, Math.min(5, Math.round(3 + (effects ? (slept - 420) / 30 : 0) + r.normal(0, 0.7))))))
    entries.push(entry('t-stress', d, Math.max(1, Math.min(5, Math.round(r.normal(3, 0.9))))))
    const phone = 160 + r.normal(0, 40)
    screen.push({ date: d, totalMin: phone, apps: [], source: 'iphone', updatedAt: 1, deleted: 0, dirty: 0 })
    const k = effects ? 1 : 0
    slept = 420 + (free ? 40 : 0) - k * (late ? 35 : 0) - k * (phone - 160) * 0.3 + r.normal(0, 28)
    health.set(D.addDays(d, 1), {
      date: D.addDays(d, 1), sleepMin: slept, deepMin: slept * 0.16 + k * (gym ? 13 : 0) - k * (coffee ? 11 : 0) + r.normal(0, 8), remMin: slept * 0.22 + r.normal(0, 9),
      hrv: 50 + r.normal(0, 7), restingHr: 58 + r.normal(0, 1.6), steps: 8000 + r.normal(0, 2000), sleepStart: D.fromISO(d).getTime() + (1400 + k * (late ? 50 : 0) + r.normal(0, 25)) * 60000,
    })
  }
  return { trackers, entries, health, screen }
}

describe('lab', () => {
  test('finds what was built in, with the right size and direction', async () => {
    const lab = await build(life(1))
    const at = (f, o) => lab.night.get(f, o)
    for (const [f, o, low, high, good] of [['gym', 'deep', 8, 18, true], ['coffee', 'deep', -17, -6, false], ['late', 'sleep', -50, -20, false], ['late', 'bed', 35, 65, false], ['screen', 'sleep', -35, -10, false]]) {
      const x = at(f, o)
      assert.equal(x.verdict, 'clear', `${f} → ${o}: ${x.verdict}, p ${x.effect?.p}`)
      assert.ok(x.effect.diff > low && x.effect.diff < high, `${f} → ${o}: ${x.effect.diff}`)
      assert.equal(L.isGood(x), good)
    }
    assert.equal(at('late', 'sleep').factor.name, 'Work or study after 21:00')
    assert.match(at('late', 'bed').outcome.fmtDiff(at('late', 'bed').effect.diff), /^\d+m later$/)
    assert.equal(lab.day.get('n-sleep', 't-mood').verdict, 'clear')
    assert.equal(L.isGood(lab.day.get('n-sleep', 't-mood')), true)
    assert.equal(L.ranked(lab.night, 'deep')[0].verdict, 'clear')
  })

  test('stays quiet when nothing is there', async () => {
    let clear = 0
    let judged = 0
    let labs = 0
    const runs = 60
    for (let s = 0; s < runs; s++) {
      const lab = await build(life(1000 + s, { effects: false }))
      let any = 0
      for (const f of lab.night.factors)
        for (const o of lab.night.outcomes) {
          const v = lab.night.get(f.id, o.id).verdict
          if (v !== 'few') judged++
          if (v === 'clear') any++
        }
      clear += any
      if (any) labs++
    }
    console.log(`      quiet lives: ${clear} false "clear" in ${judged} comparisons, in ${labs} of ${runs} labs`)
    assert.ok(judged > runs * 40)
    assert.ok(clear / judged < 0.005, `${clear} of ${judged} false alarms`)
    assert.ok(labs / runs <= 0.15, `${labs} of ${runs} quiet lives had a false "clear"`)
  })

  test('says how many nights are missing instead of guessing', async () => {
    const lab = await build(life(3, { days: 14 }))
    const x = lab.night.get('gym', 'deep')
    assert.equal(x.verdict, 'few')
    assert.equal(x.effect, null)
    assert.ok(x.have < L.MIN_NIGHTS)
    const dots = (list) => [...Array(list[0]).fill([true, false]), ...Array(list[1]).fill([false, false]), ...Array(list[2]).fill([true, true]), ...Array(list[3]).fill([false, true])].map(([on, weekend], i) => ({ date: '', y: i, on, weekend }))
    const far = (list) => L.progress(dots(list), M.effectOf(dots(list)))
    assert.deepEqual(far([5, 6, 2, 2]), { have: 7, short: 'with' }, 'the number equals the dots on the chart')
    assert.deepEqual(far([12, 4, 3, 0]), { have: 4, short: 'without' })
    assert.deepEqual(far([7, 20, 2, 4]), { have: 7, short: 'with' }, 'never "9 of 8"')
  })

  test('a day without any log is unknown, not a "no"', async () => {
    const base = life(4)
    const gap = (d) => d < '2026-09-01' // the app was not opened before September
    const lab = await build({ ...base, entries: base.entries.filter((e) => !gap(e.date)) })
    assert.ok([...lab.night.factors.find((f) => f.id === 'coffee').days.keys()].every((d) => !gap(d)))
    assert.ok(lab.night.factors.find((f) => f.id === 'screen').days.has('2026-08-01'), 'the phone reports on its own')
  })

  test('time logged without a start leaves the day out of the late check', async () => {
    const base = life(6)
    const d = '2026-12-01'
    const others = base.entries.filter((e) => !(e.trackerId === 'study' && e.date === d))
    const days = async (entries) => (await build({ ...base, entries })).night.factors.find((f) => f.id === 'late').days
    assert.equal((await days([...others, entry('study', d, 60)])).has(d), false)
    const start = D.tsFor(d, 23)
    assert.equal((await days([...others, entry('study', d, 60), entry('study', d, 60, { start, end: start + 3600000 })])).get(d), true, 'one late session settles it')
    const night = D.tsFor(d, 1)
    assert.equal((await days([...others, entry('study', d, 60, { start: night, end: night + 3600000 })])).get(d), true, 'after midnight is still that evening')
  })

  test('reading in the evening is not late study', async () => {
    const base = life(6)
    const d = '2026-12-01'
    const start = D.tsFor(d, 22)
    const lab = await build({
      ...base,
      trackers: [...base.trackers, tracker('t-reading', 'duration', { name: 'Reading', areaId: 'a-study' })],
      entries: [...base.entries.filter((e) => !(e.trackerId === 'study' && e.date === d)), entry('t-reading', d, 60, { start, end: start + 3600000 })],
    })
    const f = lab.night.factors.find((x) => x.id === 'late')
    assert.equal(f.days.get(d), false)
    assert.match(f.how, /Reading does not count as late/)
  })

  test('a habit done almost every day is split at its usual amount', async () => {
    const base = life(7)
    const r = rng(9)
    const water = [...new Set(base.entries.map((e) => e.date))].map((d) => entry('water', d, 3 + Math.floor(r.next() * 6)))
    const lab = await build({ ...base, trackers: [...base.trackers, tracker('water', 'count', { name: 'Water', unit: 'glasses' })], entries: [...base.entries, ...water] })
    const f = lab.night.factors.find((x) => x.id === 'water')
    assert.equal(f.name, 'More Water than usual')
    const on = [...f.days.values()].filter(Boolean).length
    assert.ok(on > 20 && on < f.days.size - 20)
  })

  test('archived habits, records, ratings and things that never happened are no factors', async () => {
    const base = life(8)
    const extra = [tracker('old', 'check', { archived: true }), tracker('pullups', 'metric'), tracker('never', 'check')]
    const lab = await build({ ...base, trackers: [...base.trackers, ...extra], entries: [...base.entries, entry('old', '2026-11-01', 1), entry('pullups', '2026-11-01', 9)] })
    const ids = lab.night.factors.map((f) => f.id)
    for (const id of ['old', 'pullups', 'never', 't-mood']) assert.equal(ids.includes(id), false, id)
  })

  test('works with no data at all', async () => {
    const lab = await build({ trackers: [], entries: [], health: new Map() })
    assert.deepEqual([lab.night.factors, lab.day.factors, lab.day.outcomes], [[], [], []])
  })
})
