// Merging two copies of one to-do (milestone 14). Three sides change a to-do: this device, your other
// devices and Notion, so the newest record must not simply win: ticking it on an offline phone would undo a
// new due date from Notion. Every group of fields has its own time in `at` and the later edit of each group
// is kept; what only the Notion script knows follows `syncedAt`.
// backend/src/TodosIn.js holds the same code for the server: change both together (todos.test.mjs compares them).

import type { Todo, TodoGroup } from './types'

export const TODO_GROUPS: Record<TodoGroup, (keyof Todo)[]> = {
  title: ['title'],
  done: ['done', 'doneAt'],
  when: ['due', 'time'],
  area: ['area'],
  effort: ['effort'],
  who: ['who'],
  project: ['projectId'],
  parent: ['parentId'],
  deleted: ['deleted'],
}
const SCRIPT_FIELDS: (keyof Todo)[] = ['notionId', 'url', 'note', 'base', 'syncedAt']

const atOf = (r: Todo, g: TodoGroup): number => {
  const v = r.at?.[g]
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

/** Same content? Key order, updatedAt and the dirty flag do not count. */
export function sameTodo(a: Todo, b: Todo): boolean {
  const norm = (v: unknown): unknown => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(o).sort()) if (o[k] !== undefined) out[k] = norm(o[k])
    return out
  }
  const strip = (r: Todo) => {
    const o = norm(r) as Record<string, unknown>
    delete o.updatedAt
    delete o.dirty
    return JSON.stringify(o)
  }
  return strip(a) === strip(b)
}

export function mergeTodo(a: Todo, b: Todo): Todo {
  const n = b.updatedAt > a.updatedAt ? b : a
  const o = n === a ? b : a
  const out = { ...n } as Todo
  const take = (from: Todo, fields: (keyof Todo)[]) => {
    for (const f of fields) {
      if (from[f] === undefined) delete out[f]
      else (out as unknown as Record<string, unknown>)[f] = from[f]
    }
  }
  out.at = {}
  for (const g of Object.keys(TODO_GROUPS) as TodoGroup[]) {
    const tn = atOf(n, g)
    const to = atOf(o, g)
    if (to > tn) take(o, TODO_GROUPS[g])
    if (tn || to) out.at[g] = Math.max(tn, to)
  }
  if ((o.syncedAt ?? 0) > (n.syncedAt ?? 0)) take(o, SCRIPT_FIELDS)
  out.updatedAt = sameTodo(out, n) ? n.updatedAt : n.updatedAt + 1
  return out
}
