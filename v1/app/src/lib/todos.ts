// To-dos (milestone 14): one-off things to do, on the Tasks tab and on Today. They work offline like
// everything else. When the Orbit Notion script is set up (docs/notion-setup.md) the same list lives in your
// Notion task database; the fields are the ones both sides know.

import { useLiveQuery } from 'dexie-react-hooks'
import { db, stamp } from './db'
import { addDays, diffDays, today, weekdayName, weekStart } from './dates'
import { fmtDay } from './goals'
import { uid } from './ids'
import { toast } from './toast'
import { TODO_GROUPS } from './todomerge'
import type { ParsedTodo } from './todoparse'
import type { ColorName, Effort, Todo, TodoGroup, TodoLists, TodoWho } from './types'

export const EFFORTS: { value: Effort; label: string }[] = [
  { value: 5, label: '5 min' },
  { value: 30, label: '30 min' },
  { value: 90, label: '1–2 h' },
  { value: 240, label: 'Half a day' },
]
export const effortLabel = (e: Effort | undefined) => EFFORTS.find((x) => x.value === e)?.label

export const WHO: { value: TodoWho; label: string }[] = [
  { value: 'me', label: 'Me' },
  { value: 'claude', label: 'Claude' },
  { value: 'review', label: 'Ready to check' },
  { value: 'waiting', label: 'Waiting for someone' },
]

/** the backend keeps longer titles out (and so does Notion) */
export const MAX_TITLE = 2000

// ---------------------------------------------------------------- reading

export function useTodos(): Todo[] | undefined {
  return useLiveQuery(async () => (await db.todos.toArray()).filter((t) => !t.deleted), [])
}

/** Areas and projects to choose from: from Notion once it is connected, until then the names of your Orbit areas. */
export function useTodoLists(): TodoLists {
  return (
    useLiveQuery(async () => {
      const row = await db.settings.get('todo-lists')
      const v = row && !row.deleted ? (row.value as Partial<TodoLists>) : null
      if (v && Array.isArray(v.areas)) return { areas: v.areas, projects: Array.isArray(v.projects) ? v.projects : [], notion: true }
      const areas = (await db.areas.toArray()).filter((a) => !a.deleted).sort((a, b) => a.order - b.order)
      return { areas: areas.map((a) => ({ name: a.name, color: a.color })), projects: [], notion: false }
    }, []) ?? { areas: [], projects: [], notion: false }
  )
}

const NOTION_COLORS: Record<string, ColorName> = { orange: 'coral', yellow: 'amber', purple: 'violet', brown: 'coral', blue: 'blue', green: 'green', pink: 'pink', red: 'red', teal: 'teal', amber: 'amber', coral: 'coral', violet: 'violet' }
/** colour of an area as an Orbit colour name (Notion's names are mapped), undefined for grey */
export const areaColor = (area: string | undefined, lists: TodoLists): ColorName | undefined => NOTION_COLORS[lists.areas.find((a) => a.name === area)?.color ?? '']

/** Only ever a link to Notion. */
const NOTION_URL = /^https:\/\/(?:www\.|app\.)?notion\.(?:so|com)\/[A-Za-z0-9_\-/?=&%.#]+$/
export const notionLink = (t: Todo) => (t.url && NOTION_URL.test(t.url) ? t.url : null)

/** what you have to do yourself (what Claude prepared needs your check) */
export const isMine = (t: Todo) => t.who !== 'claude' && t.who !== 'waiting'

/** by day, then by time (without a time last), then as they were written down */
export function byWhen(a: Todo, b: Todo): number {
  const x = a.due ?? '9999'
  const y = b.due ?? '9999'
  if (x !== y) return x < y ? -1 : 1
  const s = a.time ?? '99'
  const u = b.time ?? '99'
  return s !== u ? (s < u ? -1 : 1) : a.createdAt - b.createdAt
}

export interface TodoGroups {
  late: Todo[]
  today: Todo[]
  week: Todo[]
  later: Todo[]
  noDate: Todo[]
  waiting: Todo[]
  claude: Todo[]
  /** done in the last 7 days, newest first */
  done: Todo[]
}

export function groupTodos(todos: Todo[], t0: string = today()): TodoGroups {
  const g: TodoGroups = { late: [], today: [], week: [], later: [], noDate: [], waiting: [], claude: [], done: [] }
  const open = new Set(todos.filter((t) => !t.done).map((t) => t.id))
  const from = addDays(t0, -6)
  for (const t of [...todos].sort(byWhen)) {
    if (t.done) {
      if ((t.doneAt ?? '') >= from) g.done.push(t)
    } else if (t.who === 'waiting') g.waiting.push(t)
    else if (t.who === 'claude') g.claude.push(t)
    else if (!t.due) {
      // a step without a day of its own is listed inside its task
      if (!t.parentId || !open.has(t.parentId)) g.noDate.push(t)
    } else if (t.due < t0) g.late.push(t)
    else if (t.due === t0) g.today.push(t)
    else if (t.due <= addDays(t0, 7)) g.week.push(t)
    else g.later.push(t)
  }
  g.done.sort((a, b) => (a.doneAt !== b.doneAt ? ((a.doneAt ?? '') < (b.doneAt ?? '') ? 1 : -1) : (b.at.done ?? 0) - (a.at.done ?? 0)))
  return g
}

/** The to-dos of Today: late or due today and yours, then the ones ticked off today. */
export function todayTodos(todos: Todo[], t0: string): { open: Todo[]; done: Todo[] } {
  const mine = todos.filter(isMine)
  return {
    open: mine.filter((t) => !t.done && t.due && t.due <= t0).sort(byWhen),
    done: mine.filter((t) => t.done && t.doneAt === t0).sort((a, b) => (a.at.done ?? 0) - (b.at.done ?? 0)),
  }
}

/** "2 days late", "Today", "Tomorrow", "Sat", "Jan 8" */
export function dueLabel(due: string, t0: string = today()): string {
  const n = diffDays(due, t0)
  if (n < 0) return n === -1 ? '1 day late' : n > -14 ? `${-n} days late` : `${Math.round(-n / 7)} weeks late`
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  return n <= 7 ? weekdayName(due, true) : fmtDay(due, t0)
}

export const nextMonday = (t0: string) => addDays(weekStart(t0), 7)

// ---------------------------------------------------------------- writing

const groupOf = (f: string) => (Object.keys(TODO_GROUPS) as TodoGroup[]).find((g) => (TODO_GROUPS[g] as string[]).includes(f))

/** The fields of a to-do you can change; undefined clears one. */
export type TodoPatch = Partial<Pick<Todo, 'title' | 'done' | 'due' | 'time' | 'area' | 'effort' | 'who' | 'projectId' | 'parentId' | 'deleted'>>

/** A changed copy, with the time of every field group it touches (see todomerge.ts). */
export function withEdit(t: Todo, patch: TodoPatch, now = Date.now()): Todo {
  const next: Todo = { ...t, ...patch, at: { ...t.at } }
  if (patch.done !== undefined) next.doneAt = patch.done ? today() : undefined
  if ('due' in patch && !patch.due) next.time = undefined
  for (const f of Object.keys(patch)) {
    const g = groupOf(f)
    if (g) next.at[g] = Math.max(now, (t.at?.[g] ?? 0) + 1)
  }
  for (const k of Object.keys(next) as (keyof Todo)[]) if (next[k] === undefined) delete next[k]
  return { ...stamp(next), updatedAt: Math.max(now, t.updatedAt + 1) }
}

/** Read-modify-write in one transaction, so a sync in between is not overwritten. */
export async function editTodo(id: string, patch: TodoPatch): Promise<Todo | null> {
  return db.transaction('rw', db.todos, async () => {
    const cur = await db.todos.get(id)
    if (!cur) return null
    const next = withEdit(cur, patch)
    await db.todos.put(next)
    return next
  })
}

export function newTodo(p: Partial<ParsedTodo> & { title: string }, extra: TodoPatch = {}, now = Date.now()): Todo {
  const t: Todo = { id: uid('d'), title: p.title.slice(0, MAX_TITLE), done: false, at: {}, createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
  return withEdit(t, { title: t.title, done: false, who: p.who ?? 'me', ...pick(p), ...extra }, now)
}

function pick(p: Partial<ParsedTodo>): TodoPatch {
  const out: TodoPatch = {}
  if (p.due) out.due = p.due
  if (p.time) out.time = p.time
  if (p.effort) out.effort = p.effort
  if (p.area) out.area = p.area
  return out
}

export async function addTodo(p: Partial<ParsedTodo> & { title: string }, extra: TodoPatch = {}, opts: { silent?: boolean } = {}): Promise<Todo> {
  const t = newTodo(p, extra)
  await db.todos.put(t)
  if (!opts.silent) toast(`Added · ${short(t.title)}${t.due ? ` · ${dueLabel(t.due)}` : ''}`, { undo: () => editTodo(t.id, { deleted: 1 }).then(() => undefined) })
  return t
}

const short = (s: string) => (s.length > 40 ? `${s.slice(0, 39).trimEnd()}…` : s)

export async function setDone(t: Todo, done: boolean) {
  await editTodo(t.id, { done })
  toast(`${short(t.title)} · ${done ? 'done' : 'open again'}`, { undo: () => editTodo(t.id, { done: !done }).then(() => undefined) })
}

export async function moveTodo(t: Todo, due: string | undefined) {
  await editTodo(t.id, { due, ...(due && t.time ? { time: t.time } : {}) })
  toast(`${short(t.title)} · ${due ? dueLabel(due) : 'no date'}`, {
    undo: () => editTodo(t.id, { due: t.due, time: t.time }).then(() => undefined),
  })
}

/** Only for a to-do that is not in Notion: Orbit never deletes anything there. */
export async function deleteTodo(t: Todo) {
  await editTodo(t.id, { deleted: 1 })
  toast(`${short(t.title)} deleted`, { undo: () => editTodo(t.id, { deleted: 0 }).then(() => undefined) })
}
