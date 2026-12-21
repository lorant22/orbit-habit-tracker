// Upkeep: chores that come back every N days / weeks / months (Tasks tab, milestone 10).
// A chore is a tracker with `every`; every entry is one time it was done. When it is due next is counted from
// the last time it was done, so a haircut that slips a week moves the next one too. Nothing derived is stored.

import { db, stamp } from './db'
import { addDays, diffDays, fromISO, toISO, today } from './dates'
import { fmtDay, inDays } from './goals'
import { uid } from './ids'
import { toast } from './toast'
import type { Entry, Every, Tracker } from './types'

export type UpkeepTone = 'overdue' | 'soon' | 'ok'

export interface UpkeepState {
  /** the days it was done, oldest first */
  done: string[]
  last: string | null
  /** when it is due next; a chore never done is due today */
  due: string
  /** due minus today: negative = late */
  daysLeft: number
  tone: UpkeepTone
  /** average days between the last (up to 10) times, when there are at least 2 */
  avgGap: number | null
}

/** The date `every` after `iso`. Months keep the day of the month where they can (Jan 31 → Feb 28). */
export function addEvery(iso: string, every: Every): string {
  if (every.unit === 'day') return addDays(iso, every.n)
  if (every.unit === 'week') return addDays(iso, every.n * 7)
  const d = fromISO(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + every.n)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, last))
  return toISO(d)
}

/** Roughly how many days `every` is. */
export function everyDays(every: Every): number {
  return every.unit === 'day' ? every.n : every.unit === 'week' ? every.n * 7 : every.n * 30.4
}

/** How early a chore turns amber: the day itself for short ones, up to a week ahead for twice-a-year ones. */
export function soonWindow(every: Every): number {
  const d = everyDays(every)
  return d <= 3 ? 0 : d <= 14 ? 1 : d <= 62 ? 3 : 7
}

export function upkeepState(t: Tracker, entries: Entry[], t0: string = today()): UpkeepState {
  const every = t.every ?? { n: 1, unit: 'week' }
  const done = [...new Set(entries.filter((e) => e.trackerId === t.id && !e.deleted && e.value > 0).map((e) => e.date))].sort()
  const last = done.length ? done[done.length - 1] : null
  const due = last ? addEvery(last, every) : t0
  const daysLeft = diffDays(due, t0)
  const tone: UpkeepTone = daysLeft < 0 ? 'overdue' : daysLeft <= soonWindow(every) ? 'soon' : 'ok'
  const recent = done.slice(-11)
  const avgGap = recent.length >= 2 ? diffDays(recent[recent.length - 1], recent[0]) / (recent.length - 1) : null
  return { done, last, due, daysLeft, tone, avgGap }
}

/** "Every day", "Every 3 days", "Every 2 weeks", "Every 6 months" */
export function everyText(every: Every): string {
  const unit = every.n === 1 ? every.unit : `${every.n} ${every.unit}s`
  return `Every ${unit}`
}

/** "3 days late", "Due today", "Due tomorrow", "In 12 days"; "Due now" when it was never done */
export function dueText(s: UpkeepState): string {
  if (!s.last) return 'Due now'
  if (s.daysLeft < 0) {
    const late = -s.daysLeft
    return late === 1 ? '1 day late' : late < 14 ? `${late} days late` : `${inDays(s.daysLeft).replace(' ago', '')} late`
  }
  if (s.daysLeft === 0) return 'Due today'
  if (s.daysLeft === 1) return 'Due tomorrow'
  const text = inDays(s.daysLeft)
  return text[0].toUpperCase() + text.slice(1)
}

/** "Last done 18 days ago", "Done today" */
export function lastText(s: UpkeepState, t0: string = today()): string {
  if (!s.last) return 'Not done yet'
  const ago = diffDays(t0, s.last)
  if (ago === 0) return 'Done today'
  if (ago === 1) return 'Done yesterday'
  return `Last done ${ago < 32 ? `${ago} days ago` : inDays(-ago)}`
}

/** "about every 5 weeks" from the average gap in days */
export function gapText(days: number): string {
  if (days < 1.5) return 'about every day'
  if (days < 13) return `about every ${Math.round(days)} days`
  if (days < 62) return `about every ${Math.round(days / 7)} weeks`
  return `about every ${Math.round(days / 30.4)} months`
}

/** Sorts chores by when they are due (latest first among late ones), then by name. */
export function byDue(a: { t: Tracker; s: UpkeepState }, b: { t: Tracker; s: UpkeepState }): number {
  return a.s.daysLeft - b.s.daysLeft || a.t.name.localeCompare(b.t.name)
}

// ---------------------------------------------------------------- actions

export function newUpkeep(areaId: string, order: number, patch: Partial<Tracker> = {}): Tracker {
  const now = Date.now()
  return {
    id: uid('t'),
    name: '',
    areaId,
    kind: 'check',
    icon: 'calendar-clock',
    polarity: 'good',
    showOnToday: false,
    archived: false,
    every: { n: 1, unit: 'week' },
    order,
    createdAt: now,
    updatedAt: now,
    deleted: 0,
    dirty: 1,
    ...patch,
  }
}

/** Marks a chore done on `date` (today by default). Once per day; undo removes it again. */
export async function markDone(t: Tracker, date: string = today(), opts: { silent?: boolean } = {}) {
  const same = (await db.entries.where('[trackerId+date]').equals([t.id, date]).toArray()).filter((e) => !e.deleted && e.value > 0)
  if (same.length) {
    if (!opts.silent) toast(`${t.name} is already marked done on that day`)
    return
  }
  const now = Date.now()
  const e: Entry = { id: uid('e'), trackerId: t.id, date, value: 1, source: 'app', createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
  await db.entries.put(e)
  if (!opts.silent) {
    toast(`${t.name} · done${date === today() ? '' : ` on ${fmtDay(date)}`}`, {
      undo: async () => {
        const cur = await db.entries.get(e.id)
        if (cur) await db.entries.put(stamp({ ...cur, deleted: 1 as const }))
      },
    })
  }
}

/** Removes one time it was done (from the history list), with undo. */
export async function removeDone(t: Tracker, date: string) {
  const rows = (await db.entries.where('[trackerId+date]').equals([t.id, date]).toArray()).filter((e) => !e.deleted)
  if (!rows.length) return
  await db.entries.bulkPut(rows.map((r) => stamp({ ...r, deleted: 1 as const })))
  toast(`Removed ${t.name} on ${fmtDay(date)}`, {
    undo: async () => {
      await db.entries.bulkPut(rows.map((r) => stamp({ ...r, deleted: 0 as const })))
    },
  })
}

/** Example chores for the empty Tasks tab. */
export const UPKEEP_EXAMPLES: { name: string; icon: string; every: Every }[] = [
  { name: 'Water the plants', icon: 'droplets', every: { n: 3, unit: 'day' } },
  { name: 'Change the bed sheets', icon: 'bed', every: { n: 2, unit: 'week' } },
  { name: 'Haircut', icon: 'scissors', every: { n: 5, unit: 'week' } },
  { name: 'Dentist check-up', icon: 'stethoscope', every: { n: 6, unit: 'month' } },
]
