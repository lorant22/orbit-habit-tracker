// To-dos: reading a typed line, grouping, merging. Run: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import vm from 'node:vm'
import { createServer } from 'vite'

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
let vite, P, T, M, S
before(async () => {
  vite = await createServer({ configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  P = await vite.ssrLoadModule('/src/lib/todoparse.ts')
  M = await vite.ssrLoadModule('/src/lib/todomerge.ts')
  T = await vite.ssrLoadModule('/src/lib/todos.ts')
})
after(() => vite.close())

const T0 = '2026-12-24' // a Thursday
const AREAS = ['Study', 'Job', 'Home', 'Side project']
const parse = (s, keep, t0 = T0) => {
  const { raw, ...p } = P.parseTodo(s, AREAS, t0, keep)
  return p
}

test('the example of the capture bar', () => {
  assert.deepEqual(parse('call landlord tomorrow 5m #home'), { title: 'call landlord', due: '2026-12-25', effort: 5, area: 'Home' })
})

test('a plain title stays as it is', () => {
  for (const s of ['Buy strings', 'Read chapter 12', 'Ask about the 3D print', 'Fix bug #42a', 'Email John@example.com', 'Version 2.5 notes', 'Order 2x4 planks', 'Look at 24/7 plan', 'Milyen matek kell?', 'march on'])
    assert.equal(parse(s).title, s, s)
  assert.equal(parse('Read chapter 12').due, undefined)
})

test('days in English and Hungarian', () => {
  const due = (s) => parse(`x ${s}`).due
  const cases = {
    today: '2026-12-24', ma: '2026-12-24', holnap: '2026-12-25', holnapra: '2026-12-25', 'day after tomorrow': '2026-12-26', holnapután: '2026-12-26',
    friday: '2026-12-25', fri: '2026-12-25', thursday: '2026-12-31', 'on monday': '2026-12-28', 'by sun': '2026-12-27', 'next monday': '2026-12-28', 'next sunday': '2027-01-03',
    'next week': '2026-12-28', 'jövő héten': '2026-12-28', hétfő: '2026-12-28', hétfőn: '2026-12-28', szerdán: '2026-12-30', péntekig: '2026-12-25', vasárnap: '2026-12-27',
    'in 3 days': '2026-12-27', 'in 2 weeks': '2027-01-07', '5 nap múlva': '2026-12-29',
    'Dec 27': '2026-12-27', '27 Dec': '2026-12-27', 'jan 5th': '2027-01-05', 'december 1': '2027-12-01', 'jan. 5.': '2027-01-05', 'május 3-án': '2027-05-03', 'márc 15': '2027-03-15', '2027-02-10': '2027-02-10', 'feb 29': undefined,
  }
  for (const [s, want] of Object.entries(cases)) {
    assert.equal(due(s), want, s)
    if (want) assert.equal(parse(`x ${s}`).title, 'x', s)
  }
})

test('times and lengths', () => {
  const p = (s) => [parse(`x ${s}`).title, parse(`x ${s}`).time, parse(`x ${s}`).effort]
  assert.deepEqual(p('at 14:00'), ['x', '14:00', undefined])
  assert.deepEqual(p('9:05'), ['x', '09:05', undefined])
  assert.deepEqual(p('at 9'), ['x', '09:00', undefined])
  assert.deepEqual(p('5pm'), ['x', '17:00', undefined])
  assert.deepEqual(p('12:30 am'), ['x', '00:30', undefined])
  assert.equal(parse('x at 9').due, T0, 'a time alone means today')
  assert.deepEqual(p('15 min'), ['x', undefined, 30])
  assert.deepEqual(p('1-2h'), ['x', undefined, 90])
  assert.deepEqual(p('1,5 óra'), ['x', undefined, 90])
  assert.deepEqual(p('3 hours'), ['x', undefined, 240])
  assert.deepEqual(p('half a day'), ['x', undefined, 240])
  assert.deepEqual(parse('dentist friday 14:30 1h #ho'), { title: 'dentist', due: '2026-12-25', time: '14:30', effort: 90, area: 'Home' })
})

test('areas, people, and words put back into the title', () => {
  assert.equal(parse('x #sideproject').area, 'Side project')
  assert.equal(parse('x #kitchen').unknownArea, 'kitchen')
  assert.equal(parse('x #kitchen').title, 'x #kitchen')
  assert.equal(parse('compare tickets @claude').who, 'claude')
  assert.equal(parse('answer from Ana @wait').who, 'waiting')
  const raw = P.parseTodo('watch Friday Night Lights', AREAS, T0).raw
  assert.equal(raw.due, 'Friday')
  assert.deepEqual(parse('watch Friday Night Lights', [raw.due]), { title: 'watch Friday Night Lights' })
  assert.equal(parse('tomorrow').title, '')
  // the day at the end counts, not the one in the title
  assert.deepEqual(parse('watch Friday Night Lights sunday 1h'), { title: 'watch Friday Night Lights', due: '2026-12-27', effort: 90 })
  assert.deepEqual(parse('read 30 min guide 5m'), { title: 'read 30 min guide', effort: 5 })
})

const mk = (o = {}) => ({ id: 'a', title: 'A', done: false, who: 'me', at: {}, createdAt: 1, updatedAt: 1, deleted: 0, ...o })

test('groups: late, today, next 7 days, later, no date, with others; steps stay with their task', () => {
  const g = T.groupTodos([
    mk({ id: '1', due: '2026-12-22' }), mk({ id: '2', due: T0, time: '14:00' }), mk({ id: '3', due: T0, time: '09:00' }), mk({ id: '4', due: '2026-12-31' }),
    mk({ id: '5', due: '2027-01-01' }), mk({ id: '6' }), mk({ id: '7', who: 'waiting', due: '2026-12-01' }), mk({ id: '8', who: 'claude' }), mk({ id: '9', who: 'review', due: T0 }),
    mk({ id: '10', parentId: '6' }), mk({ id: '11', parentId: '12' }), mk({ id: '12', done: true, doneAt: '2026-12-18' }), mk({ id: '13', done: true, doneAt: '2026-12-10' }), mk({ id: '14', parentId: '6', due: T0 }),
  ], T0)
  const ids = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((t) => t.id).join()]))
  assert.deepEqual(ids, { late: '1', today: '3,2,9,14', week: '4', later: '5', noDate: '6,11', waiting: '7', claude: '8', done: '12' })
})

test('Today shows what is yours and due, and what was ticked off today', () => {
  const r = T.todayTodos([mk({ id: '1', due: '2026-12-20' }), mk({ id: '2', due: '2026-12-25' }), mk({ id: '3', due: T0, who: 'claude' }), mk({ id: '4', done: true, doneAt: T0 }), mk({ id: '5', done: true, doneAt: '2026-12-23' })], T0)
  assert.deepEqual([r.open.map((t) => t.id), r.done.map((t) => t.id)], [['1'], ['4']])
  assert.deepEqual(['2026-12-23', '2026-12-20', T0, '2026-12-25', '2026-12-26', '2027-01-08', '2026-11-01'].map((d) => T.dueLabel(d, T0)), ['1 day late', '4 days late', 'Today', 'Tomorrow', 'Sat', 'Jan 8, 2027', '8 weeks late'])
})

test('an edit stamps its field group; clearing the day clears the time', () => {
  const t = T.newTodo({ title: 'A', due: T0, time: '10:00' }, {}, 100)
  assert.deepEqual(t.at, { title: 100, done: 100, who: 100, when: 100 })
  const u = T.withEdit(t, { due: undefined }, 50)
  assert.equal('due' in u || 'time' in u, false)
  assert.equal(u.at.when, 101, 'never earlier than the edit before, whatever the clock says')
  assert.ok(u.updatedAt > t.updatedAt)
  assert.equal(T.withEdit(t, { done: true }).doneAt.length, 10)
})

test('merging keeps the later edit of every field group, in either order', () => {
  const base = mk({ due: '2026-12-24', at: { title: 1, when: 1, done: 1 }, syncedAt: 5, base: { title: 'A' } })
  const phone = { ...base, done: true, doneAt: '2026-12-24', at: { ...base.at, done: 20 }, updatedAt: 20 }
  const notion = { ...base, due: '2026-12-30', note: 'n', at: { ...base.at, when: 30 }, updatedAt: 31, syncedAt: 32, base: { title: 'A', due: '2026-12-30' } }
  for (const m of [M.mergeTodo(phone, notion), M.mergeTodo(notion, phone)]) {
    assert.deepEqual([m.done, m.doneAt, m.due, m.note, m.base.due, m.updatedAt], [true, '2026-12-24', '2026-12-30', 'n', '2026-12-30', 32])
  }
})

test('the app and the backend merge alike (2000 random pairs)', () => {
  const ctx = vm.createContext({ JSON, Math, Object, Number, Array, String, isFinite })
  vm.runInContext(readFileSync(new URL('../../backend/src/TodosIn.js', import.meta.url), 'utf8'), ctx)
  let seed = 7
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n
  const any = () => {
    const r = mk({ title: 'T' + rnd(3), done: rnd(2) === 1, updatedAt: rnd(9), deleted: rnd(4) === 0 ? 1 : 0 })
    if (r.done) r.doneAt = `2026-12-0${1 + rnd(3)}`
    if (rnd(2)) r.due = `2026-12-1${rnd(3)}`
    if (rnd(3) === 0) r.area = 'A' + rnd(2)
    if (rnd(3) === 0) r.effort = [5, 30][rnd(2)]
    if (rnd(2)) Object.assign(r, { syncedAt: rnd(5), base: { title: 'T' + rnd(3) }, notionId: 'n' })
    for (const g of ['title', 'done', 'when', 'area', 'effort', 'who', 'deleted']) if (rnd(3)) r.at[g] = rnd(6)
    return r
  }
  for (let i = 0; i < 2000; i++) {
    const a = any()
    const b = any()
    const x = M.mergeTodo(a, b)
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.mergeTodo_(a, b))), JSON.parse(JSON.stringify(x)))
    assert.equal(ctx.sameTodo_(a, b), M.sameTodo(a, b))
    // merging again changes nothing: devices settle on one copy
    assert.ok(M.sameTodo(M.mergeTodo(x, a), x) && M.sameTodo(M.mergeTodo(b, x), x))
  }
})
