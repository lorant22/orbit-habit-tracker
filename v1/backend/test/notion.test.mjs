// Runs the real Orbit Notion script (notion/) against a fake Notion, wired to the real Orbit backend:
// npm test  (in v1/backend)
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, test } from 'node:test'
import { FAKE_NOTION_TOKEN, newNotion, NOTION_HOST } from '../tools/fake-notion.mjs'
import { FAKE_BACKEND_URL, loadBackend, loadNotionScript, post } from '../tools/fakes.mjs'

let b // the Orbit backend
let s // the Orbit Notion script
let n // the fake Notion
let key
const MIN = 60000
const sync = (body) => post(b.ctx, { key, op: 'sync', ...body })
/** every to-do in Orbit DB, by title */
const todos = () => Object.fromEntries(sync({ since: 0 }).changes.todos?.map((r) => [r.title, r]) ?? [])
const live = () => Object.values(todos()).filter((r) => !r.deleted)
const status = () => ({ ...b.ctx.todosStatus_() })
const lists = () => sync({ since: 0 }).changes.settings?.find((r) => r.id === 'todo-lists')?.value
const writes = () => n.calls.filter((c) => c.method === 'patch' || (c.method === 'post' && c.path === 'pages'))
const plain = (x) => JSON.parse(JSON.stringify(x))

/** What the app does: a new to-do, and an edit that stamps the time of its field group. */
let ids = 0
const mk = (title, extra = {}, at = Date.now()) => {
  const r = { id: `d${++ids}`, title, done: false, who: 'me', createdAt: at, updatedAt: at, deleted: 0, at: { title: at, done: at, who: at }, ...extra }
  for (const [f, g] of [['due', 'when'], ['area', 'area'], ['effort', 'effort'], ['projectId', 'project'], ['parentId', 'parent']]) if (r[f] !== undefined) r.at[g] = at
  sync({ push: { todos: [r] } })
  return r
}
const GROUP = { title: 'title', done: 'done', doneAt: 'done', due: 'when', time: 'when', area: 'area', effort: 'effort', who: 'who', projectId: 'project', parentId: 'parent' }
const edited = (r, patch, at = Date.now()) => {
  const x = plain({ ...r, ...patch, updatedAt: at, at: { ...r.at } })
  for (const f of Object.keys(patch)) x.at[GROUP[f]] = at
  return x
}
const edit = (r, patch, at) => sync({ push: { todos: [edited(r, patch, at)] } })
/** forces the hourly full check */
const full = () => {
  s.props.delete('ORBIT_NOTION_FULL')
  s.ctx.notionSync()
}

beforeEach(() => {
  b = loadBackend()
  b.ctx.setup()
  key = b.props.get('ORBIT_KEY')
  n = newNotion()
  s = loadNotionScript(b, { notion: n })
})

describe('security', () => {
  test('the manifest asks only for outbound calls and triggers; there is no web app', () => {
    const m = JSON.parse(readFileSync(new URL('../notion/appsscript.json', import.meta.url)))
    assert.deepEqual(m.oauthScopes, ['https://www.googleapis.com/auth/script.external_request', 'https://www.googleapis.com/auth/script.scriptapp'])
    assert.equal(m.webapp, undefined)
    assert.equal(m.dependencies, undefined)
  })

  test('the sources use no broad service, call two hosts and hold no way to delete anything in Notion', () => {
    const DIR = new URL('../notion/', import.meta.url)
    let fetchCalls = 0
    for (const f of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
      const src = readFileSync(new URL(f, DIR), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      assert.doesNotMatch(src, /\b(SpreadsheetApp|DriveApp|Drive|Sheets|GmailApp|MailApp|CalendarApp|DocumentApp|getOAuthToken|eval|Function\(|doGet|doPost)\b/, f)
      assert.doesNotMatch(src, /in_trash:|is_archived:|archived:|erase_content|'delete'|blocks\//, f)
      fetchCalls += (src.match(/UrlFetchApp\.fetch\(/g) ?? []).length
      for (const url of src.match(/https?:\/\/[^'"\s]*/g) ?? []) assert.ok(url.startsWith(NOTION_HOST), `${f}: ${url}`)
    }
    assert.equal(fetchCalls, 2, 'notion_ and fetchBackend_')
  })

  test('the Notion token goes to Notion only, the to-do key to the backend only, and neither into a log', () => {
    n.add({ title: 'A' })
    s.ctx.setupNotion()
    mk('B')
    s.ctx.notionSync()
    const todoKey = b.props.get('ORBIT_TODOS_KEY')
    for (const c of s.calls.fetches) {
      assert.equal(c.followRedirects, false)
      const all = JSON.stringify(c)
      if (c.url.startsWith(NOTION_HOST)) assert.ok(!all.includes(todoKey))
      else assert.ok(!all.includes(FAKE_NOTION_TOKEN))
    }
    const logs = [...s.logs, JSON.stringify([...b.props])].join('\n')
    assert.ok(!logs.includes(FAKE_NOTION_TOKEN))
    assert.ok(!s.logs.join('\n').includes(todoKey))
  })

  test('the to-do key opens to-dos only, the app key does not open todosSync', () => {
    b.ctx.showTodosKey()
    const tk = b.props.get('ORBIT_TODOS_KEY')
    for (const op of ['sync', 'ping', 'healthPush', 'screenPush', 'screenKey']) assert.equal(post(b.ctx, { key: tk, op, action: 'get' }).error, 'unauthorized', op)
    assert.equal(post(b.ctx, { key, op: 'todosSync', since: 0 }).error, 'unauthorized')
    sync({ push: { journal: [{ id: 'j1', date: '2026-12-24', text: 'private', updatedAt: 5, deleted: 0 }] } })
    const r = post(b.ctx, { key: tk, op: 'todosSync', since: 0, all: true, push: [], journal: [{ id: 'x' }] })
    assert.deepEqual(Object.keys(r).sort(), ['ok', 'rev', 'todos', 'written'])
    assert.ok(!JSON.stringify(r).includes('private'))
  })

  test('without a to-do key every call is refused', () => {
    assert.equal(b.props.get('ORBIT_TODOS_KEY')?.length, 64)
    b.ctx.removeTodosKey()
    assert.equal(post(b.ctx, { key: '', op: 'todosSync' }).error, 'unauthorized')
    assert.equal(post(b.ctx, { key: 'null', op: 'todosSync' }).error, 'unauthorized')
  })

  test('the backend drops odd values from the script', () => {
    const tk = b.props.get('ORBIT_TODOS_KEY')
    const push = [
      { id: 'ok1', title: 'Fine', done: false, updatedAt: 9, url: 'https://evil.example/x', due: 'soon', who: 'boss', effort: 7, extra: 'x', at: { title: 'x', done: 4 } },
      { id: '../x', title: 'Bad id', done: false, updatedAt: 9 },
      { id: 'ok2', title: '', done: false, updatedAt: 9 },
    ]
    const r = post(b.ctx, { key: tk, op: 'todosSync', push, since: 0, all: true, error: '<b>nope</b>' })
    assert.deepEqual(plain(r.todos), [{ id: 'ok1', updatedAt: 9, deleted: 0, at: { done: 4 }, title: 'Fine', done: false }])
    assert.equal(status().error, null)
  })
})

describe('setup', () => {
  test('finds the databases and properties, imports the open tasks, starts the 5-minute timer', () => {
    const p = n.addProject('Thesis')
    n.addProject('Old one', 'Done')
    const parent = n.add({ title: 'Chapter 2', due: '2026-12-27', area: 'Study', effort: '1-2 h', who: 'Drafted by Claude', project: p, note: 'Outline is ready' })
    n.add({ title: 'First draft', parent })
    n.add({ title: 'Finished long ago', done: true })
    n.add({ title: '' })
    const r = s.ctx.setupNotion()
    assert.equal(r.error, null)
    assert.equal(s.triggers.length, 1)
    assert.equal(s.triggers[0].every, '5m')
    const t = todos()
    assert.deepEqual(Object.keys(t).sort(), ['Chapter 2', 'First draft'])
    const c = t['Chapter 2']
    assert.equal(c.due, '2026-12-27')
    assert.equal(c.area, 'Study')
    assert.equal(c.effort, 90)
    assert.equal(c.who, 'review')
    assert.equal(c.note, 'Outline is ready')
    assert.equal(c.projectId, p.id.replace(/-/g, ''))
    assert.match(c.url, /^https:\/\/www\.notion\.so\//)
    assert.equal(t['First draft'].parentId, c.id)
    assert.deepEqual(plain(lists().projects.map((x) => [x.name, x.active])).sort(), [['Old one', false], ['Thesis', true]])
    assert.deepEqual(plain(lists().areas.map((a) => a.name)), ['Study', 'Job', 'Home'])
    assert.equal(writes().length, 0, 'an import writes nothing to Notion')
    assert.equal(status().enabled, true)
  })

  test('says what is missing: no token, wrong token, nothing shared, two task lists', () => {
    const empty = loadNotionScript(b, { configure: false, notion: n })
    assert.throws(() => empty.ctx.setupNotion(), /not-configured/)
    assert.equal(empty.calls.fetches.length, 0)
    s.props.set('ORBIT_NOTION_TOKEN', 'wrong_token_0123456789')
    assert.throws(() => s.ctx.setupNotion(), /notion-auth/)
    s.props.set('ORBIT_NOTION_TOKEN', FAKE_NOTION_TOKEN)
    n.shared.clear()
    assert.throws(() => s.ctx.setupNotion(), /notion-no-tasks/)
    assert.equal(s.triggers.length, 0)
  })

  test('without the projects database everything else works and the project is left alone', () => {
    n.shared.delete(n.PROJECTS)
    const p = n.addProject('Hidden')
    const page = n.add({ title: 'A', project: p })
    s.ctx.setupNotion()
    assert.equal(todos().A.projectId, undefined)
    edit(todos().A, { done: true })
    s.ctx.notionSync()
    assert.equal(n.read(page).done, true)
    assert.equal(n.read(page).project, p.id)
  })

  test('recognises Hungarian option names too', () => {
    const f = s.ctx
    assert.deepEqual(['5 perc', '30 perc', '1-2 óra', 'Fél nap+', '15m', '3 hours', 'High'].map((x) => f.effortOf_(x)), [5, 30, 90, 240, 30, 240, null])
    assert.deepEqual(['Nekem', 'Claude', 'Claude vázlata', 'Várakozik'].map((x) => f.whoOf_(x)), ['me', 'claude', 'review', 'waiting'])
  })
})

describe('sync', () => {
  test('a new to-do reaches Notion once, with its fields, steps after their task', () => {
    const p = n.addProject('Thesis')
    s.ctx.setupNotion()
    const a = mk('Call landlord', { due: '2026-12-25', time: '14:00', effort: 5, area: 'Home', projectId: p.id.replace(/-/g, '') }, Date.now() + 5)
    mk('Find the contract', { parentId: a.id }, Date.now())
    s.ctx.notionSync()
    const page = n.find('Call landlord')
    const v = n.read(page)
    assert.equal(v.due.start, '2026-12-25T14:00:00.000+00:00')
    assert.deepEqual([v.effort, v.area, v.who, v.project, v.done], ['5 min', 'Home', 'Me', p.id, false])
    assert.equal(n.read(n.find('Find the contract')).parent, page.id)
    assert.equal(todos()['Call landlord'].notionId, page.id.replace(/-/g, ''))
    for (let i = 0; i < 3; i++) s.ctx.notionSync()
    full()
    assert.equal(n.tasks().length, 2)
    assert.equal(writes().length, 2)
    assert.equal(live().length, 2)
  })

  test('a quiet run is one question to each side and writes nothing', () => {
    n.add({ title: 'A' }, Date.now() - 10 * MIN)
    s.ctx.setupNotion()
    s.ctx.notionSync() // sees its own import
    const c = n.calls.length
    const f = s.calls.fetches.length
    s.ctx.notionSync()
    assert.equal(n.calls.length - c, 1)
    assert.equal(s.calls.fetches.length - f, 3, 'the Notion query, the backend call and its redirect')
  })

  test('only the changed property is written', () => {
    const page = n.add({ title: 'A', area: 'Job', due: '2026-12-24' })
    s.ctx.setupNotion()
    edit(todos().A, { done: true, doneAt: '2026-12-24' })
    s.ctx.notionSync()
    assert.deepEqual(writes().map((c) => plain(c.body)), [{ properties: { Done: { checkbox: true } } }])
    assert.equal(n.read(page).done, true)
    assert.equal(todos().A.doneAt, '2026-12-24')
  })

  test('edits on both sides of different fields are both kept', () => {
    const page = n.add({ title: 'A', due: '2026-12-24' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    const t = todos().A
    n.edit(page, { due: '2026-12-30', note: 'moved' })
    edit(t, { done: true }, Date.now() - 5 * MIN)
    s.ctx.notionSync()
    assert.equal(n.read(page).done, true)
    assert.equal(n.read(page).due.start, '2026-12-30')
    assert.equal(todos().A.due, '2026-12-30')
    assert.equal(todos().A.done, true)
    assert.equal(todos().A.note, 'moved')
  })

  test('the same field on both sides: the later edit stays', () => {
    const page = n.add({ title: 'A', due: '2026-12-24' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    n.edit(page, { due: '2026-12-30' }, Date.now() - 10 * MIN)
    edit(todos().A, { due: '2027-01-02' }, Date.now() - 5 * MIN)
    full()
    assert.equal(n.read(page).due.start, '2027-01-02')
    n.edit(page, { due: '2027-01-05' }, Date.now() + MIN)
    edit(todos().A, { due: '2027-01-03' }, Date.now())
    s.ctx.notionSync()
    assert.equal(todos().A.due, '2027-01-05')
    assert.equal(n.read(page).due.start, '2027-01-05')
  })

  test('a phone that was offline neither loses its tick nor brings an old date back', () => {
    const page = n.add({ title: 'A', due: '2026-12-24' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    const onPhone = todos().A
    n.edit(page, { due: '2026-12-30' })
    s.ctx.notionSync()
    const r = edit(onPhone, { done: true }, Date.now() - 20 * MIN) // ticked before the change in Notion
    const back = [...(r.changes.todos ?? []), ...(r.rejected.todos ?? [])].find((x) => x.title === 'A')
    assert.equal(back.done, true, 'the phone gets the merged copy')
    assert.equal(back.due, '2026-12-30')
    s.ctx.notionSync()
    assert.equal(n.read(page).done, true)
    assert.equal(n.read(page).due.start, '2026-12-30')
  })

  test('a tick taken back before the phone heard of the sync is taken back in Notion too', () => {
    const page = n.add({ title: 'A' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    const t = todos().A
    const ticked = edited(t, { done: true }, Date.now() + 10)
    sync({ push: { todos: [ticked] } })
    s.ctx.notionSync()
    assert.equal(n.read(page).done, true)
    sync({ push: { todos: [edited(ticked, { done: false }, Date.now() + MIN)] } }) // still without the new base
    s.ctx.notionSync()
    assert.equal(n.read(page).done, false)
    assert.equal(todos().A.done, false)
  })

  test('done and reopened in Notion follows in Orbit', () => {
    const page = n.add({ title: 'A' })
    s.ctx.setupNotion()
    n.edit(page, { done: true })
    s.ctx.notionSync()
    assert.equal(todos().A.done, true)
    assert.match(todos().A.doneAt, /^\d{4}-/)
    n.edit(page, { done: false })
    s.ctx.notionSync()
    assert.equal(todos().A.done, false)
    assert.equal(todos().A.doneAt, undefined)
  })

  test('clearing a date or an area clears it in Notion; a range keeps its length', () => {
    const page = n.add({ title: 'A', area: 'Job', due: { start: '2026-12-24', end: '2026-12-26', time_zone: null } }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    edit(todos().A, { due: '2026-12-31', area: undefined })
    s.ctx.notionSync()
    assert.deepEqual(n.read(page).due, { start: '2026-12-31', end: '2027-01-02', time_zone: null })
    assert.equal(n.read(page).area, null)
    edit(todos().A, { due: undefined })
    s.ctx.notionSync()
    assert.equal(n.read(page).due, null)
    assert.equal(todos().A.due, undefined)
  })

  test('an area Notion does not have never becomes a new option', () => {
    n.add({ title: 'A', area: 'Job' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    edit(todos().A, { area: 'Kitchen' })
    mk('B', { area: 'Kitchen' })
    s.ctx.notionSync()
    assert.equal(todos().A.area, 'Job')
    assert.equal(todos().B.area, undefined)
    assert.equal(n.read(n.find('B')).area, null)
  })

  test('a task in the trash of Notion leaves Orbit with the next full check, and comes back with it', () => {
    const page = n.add({ title: 'A' })
    n.add({ title: 'B' })
    s.ctx.setupNotion()
    page.trashed = true
    s.ctx.notionSync()
    assert.equal(live().length, 2)
    full()
    assert.deepEqual(live().map((r) => r.title), ['B'])
    page.trashed = false
    full()
    assert.equal(live().length, 2)
  })

  test('nothing is removed when most tasks disappear at once', () => {
    for (let i = 0; i < 30; i++) n.add({ title: `T${i}` })
    s.ctx.setupNotion()
    n.tasks().slice(0, 25).forEach((p) => (p.trashed = true))
    full()
    assert.equal(live().length, 30)
    assert.equal(status().error, 'notion-many-gone')
  })

  test('more than one page of tasks, and only 40 writes per run', () => {
    for (let i = 0; i < 230; i++) n.add({ title: `T${i}` }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    assert.equal(live().length, 230)
    sync({ push: { todos: live().slice(0, 50).map((t) => edited(t, { done: true })) } })
    s.ctx.notionSync()
    assert.equal(n.tasks().filter((p) => n.read(p).done).length, 40)
    s.ctx.notionSync()
    assert.equal(n.tasks().filter((p) => n.read(p).done).length, 50)
  })
})

describe('trouble', () => {
  test('Notion down: a short code in the app, everything sent once it is back', () => {
    s.ctx.setupNotion()
    mk('A')
    n.net.down = true
    s.ctx.notionSync()
    assert.equal(status().error, 'notion-unavailable')
    n.net.down = false
    s.ctx.notionSync()
    assert.equal(status().error, null)
    assert.ok(n.find('A'))
  })

  test('a busy answer is waited out', () => {
    s.ctx.setupNotion()
    mk('A')
    n.net.failNext = [429]
    s.ctx.notionSync()
    assert.ok(n.find('A'))
    assert.equal(status().error, null)
  })

  test('a page that was created although Notion answered with an error is not created twice', () => {
    s.ctx.setupNotion()
    mk('A')
    n.net.swallow = true
    s.ctx.notionSync()
    n.net.swallow = false
    s.ctx.notionSync()
    s.ctx.notionSync()
    assert.equal(n.tasks().length, 1)
    assert.equal(live().length, 1)
    assert.equal(todos().A.notionId, n.find('A').id.replace(/-/g, ''))
  })

  test('nor when the backend was down after the page was made', () => {
    s.ctx.setupNotion()
    mk('A')
    const real = b.ctx.doPost
    b.ctx.doPost = (e) => (JSON.parse(e.postData.contents).push ? { getContent: () => 'broken' } : real(e))
    s.ctx.notionSync()
    b.ctx.doPost = real
    assert.equal(todos().A.notionId, undefined)
    s.ctx.notionSync()
    assert.equal(n.tasks().length, 1)
    assert.ok(todos().A.notionId)
  })

  test('one task Notion refuses does not stop the others', () => {
    n.add({ title: 'A' }, Date.now() - 60 * MIN)
    n.add({ title: 'B' }, Date.now() - 60 * MIN)
    s.ctx.setupNotion()
    const t = todos()
    sync({ push: { todos: [edited(t.A, { done: true }), edited(t.B, { done: true })] } })
    n.net.failNext = [0, 0, 400]
    s.ctx.notionSync()
    assert.equal(status().error, 'notion-partial')
    assert.equal(n.tasks().filter((p) => n.read(p).done).length, 1)
    assert.ok(live().every((r) => r.done), 'the tick is not lost in Orbit')
    s.ctx.notionSync()
    assert.equal(n.tasks().filter((p) => n.read(p).done).length, 2)
    assert.equal(status().error, null)
  })

  test('disableNotion stops the timer and tells the app; the to-dos stay', () => {
    n.add({ title: 'A' })
    s.ctx.setupNotion()
    s.ctx.disableNotion()
    assert.equal(s.triggers.length, 0)
    assert.equal(status().enabled, false)
    const c = s.calls.fetches.length
    s.ctx.notionSync()
    assert.equal(s.calls.fetches.length, c)
    assert.equal(live().length, 1)
    assert.equal(n.tasks().length, 1)
  })
})
